import { useCallback, useEffect, useRef, useState } from 'react';

const DEFAULT_WS_URL =
  import.meta.env.VITE_WS_URL?.trim() || 'ws://127.0.0.1:8765';
const MIN_BACKOFF_MS = 800;
const MAX_BACKOFF_MS = 8000;
const PING_INTERVAL_MS = 2000;
const STALE_FRAME_MS = 1200;

/**
 * Manages a resilient real-time WebSocket connection to the GestureVerse Python camera app.
 * Provides live hand telemetry in both React state (throttled for HUD) and a mutable ref
 * (zero-overhead for 60fps Three.js useFrame loops).
 */
export function useGestureSocket(initialUrl = DEFAULT_WS_URL) {
  const [wsUrl, setWsUrl] = useState(initialUrl);
  const [status, setStatus] = useState('connecting'); // 'connecting' | 'connected' | 'reconnecting' | 'disconnected'
  const [errorMessage, setErrorMessage] = useState('');
  const [latencyMs, setLatencyMs] = useState(null);
  const [hudData, setHudData] = useState({
    fps: 0,
    cameraStatus: 'waiting',
    hands: [],
    twoHand: null,
    serverInfo: null,
    lastFrameAt: 0,
  });

  // High-frequency ref consumed directly inside R3F useFrame without triggering React re-renders
  const latestFrameRef = useRef({
    hands: [],
    twoHand: null,
    fps: 0,
    cameraStatus: 'waiting',
    lastFrameAt: 0,
    seq: 0,
  });

  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const pingTimerRef = useRef(null);
  const attemptRef = useRef(0);
  const unmountedRef = useRef(false);
  const lastHudUpdateRef = useRef(0);
  const serverInfoRef = useRef(null);
  const lastSwipeSeqRef = useRef({ Left: 0, Right: 0 });
  const swipeQueueRef = useRef([]);

  const clearTimers = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (pingTimerRef.current) {
      clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
  }, []);

  const connect = useCallback(
    (targetUrl) => {
      clearTimers();
      if (wsRef.current) {
        try {
          wsRef.current.onclose = null;
          wsRef.current.onerror = null;
          wsRef.current.onmessage = null;
          wsRef.current.close();
        } catch {
          // ignore close errors
        }
        wsRef.current = null;
      }

      if (unmountedRef.current) return;
      setStatus(attemptRef.current > 0 ? 'reconnecting' : 'connecting');

      let socket;
      try {
        socket = new WebSocket(targetUrl);
      } catch (err) {
        setStatus('disconnected');
        setErrorMessage(err?.message || 'Invalid WebSocket URL');
        return;
      }

      wsRef.current = socket;

      socket.onopen = () => {
        if (unmountedRef.current) return;
        attemptRef.current = 0;
        setStatus('connected');
        setErrorMessage('');

        // Periodic ping for live round-trip latency readout
        pingTimerRef.current = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping', client_ts: performance.now() }));
          }
        }, PING_INTERVAL_MS);
        socket.send(JSON.stringify({ type: 'ping', client_ts: performance.now() }));
      };

      socket.onmessage = (event) => {
        if (unmountedRef.current) return;
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === 'hello') {
          serverInfoRef.current = msg;
          setHudData((prev) => ({ ...prev, serverInfo: msg }));
          return;
        }

        if (msg.type === 'pong' && typeof msg.client_ts === 'number') {
          const rtt = Math.max(0, Math.round(performance.now() - msg.client_ts));
          setLatencyMs(rtt);
          return;
        }

        if (msg.type === 'frame') {
          const now = performance.now();
          const hands = Array.isArray(msg.hands) ? msg.hands : [];

          // Enqueue discrete swipe events so R3F never misses a fast swipe between renders
          for (const h of hands) {
            if (h.swipe) {
              const key = h.handedness || 'Right';
              if (now - (lastSwipeSeqRef.current[key] || 0) > 250) {
                lastSwipeSeqRef.current[key] = now;
                swipeQueueRef.current.push({
                  type: h.swipe,
                  handedness: key,
                  timestamp: now,
                  cursor: h.cursor,
                });
              }
            }
          }

          latestFrameRef.current = {
            hands,
            twoHand: msg.two_hand || null,
            fps: typeof msg.fps === 'number' ? msg.fps : 0,
            cameraStatus: msg.camera_status || 'active',
            lastFrameAt: now,
            seq: msg.seq || 0,
          };

          // Throttle React HUD updates to ~20 Hz for silky-smooth UI + 60fps WebGL
          if (now - lastHudUpdateRef.current >= 50) {
            lastHudUpdateRef.current = now;
            setHudData({
              fps: latestFrameRef.current.fps,
              cameraStatus: latestFrameRef.current.cameraStatus,
              hands,
              twoHand: latestFrameRef.current.twoHand,
              serverInfo: serverInfoRef.current,
              lastFrameAt: now,
            });
          }
        }
      };

      socket.onerror = () => {
        if (unmountedRef.current) return;
        setErrorMessage('Camera WebSocket unreachable — ensure Python backend is running.');
      };

      socket.onclose = () => {
        if (unmountedRef.current) return;
        clearTimers();
        latestFrameRef.current.hands = [];
        latestFrameRef.current.twoHand = null;
        setLatencyMs(null);
        setHudData((prev) => ({
          ...prev,
          hands: [],
          twoHand: null,
          fps: 0,
          cameraStatus: 'offline',
        }));

        attemptRef.current += 1;
        const delay = Math.min(
          MAX_BACKOFF_MS,
          Math.round(MIN_BACKOFF_MS * Math.pow(1.45, Math.min(attemptRef.current, 6)))
        );
        setStatus('reconnecting');
        reconnectTimerRef.current = setTimeout(() => {
          connect(targetUrl);
        }, delay);
      };
    },
    [clearTimers]
  );

  // Clear stale hands automatically if Python pauses or crashes silently
  useEffect(() => {
    const watchdog = setInterval(() => {
      const elapsed = performance.now() - latestFrameRef.current.lastFrameAt;
      if (
        latestFrameRef.current.hands.length > 0 &&
        latestFrameRef.current.lastFrameAt > 0 &&
        elapsed > STALE_FRAME_MS
      ) {
        latestFrameRef.current.hands = [];
        latestFrameRef.current.twoHand = null;
        setHudData((prev) => ({ ...prev, hands: [], twoHand: null, fps: 0 }));
      }
    }, 400);
    return () => clearInterval(watchdog);
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    connect(wsUrl);
    return () => {
      unmountedRef.current = true;
      clearTimers();
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [wsUrl, connect, clearTimers]);

  const reconnect = useCallback(() => {
    attemptRef.current = 0;
    connect(wsUrl);
  }, [connect, wsUrl]);

  const consumeSwipes = useCallback(() => {
    if (swipeQueueRef.current.length === 0) return [];
    const items = swipeQueueRef.current.slice();
    swipeQueueRef.current.length = 0;
    return items;
  }, []);

  return {
    wsUrl,
    setWsUrl,
    status,
    errorMessage,
    latencyMs,
    hudData,
    latestFrameRef,
    reconnect,
    consumeSwipes,
  };
}
