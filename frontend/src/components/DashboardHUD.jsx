import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Box,
  Circle,
  Compass,
  Eye,
  EyeOff,
  Hand,
  Hexagon,
  Magnet,
  Move,
  Orbit,
  RefreshCw,
  RotateCcw,
  Settings,
  Sparkles,
  Target,
  ThumbsUp,
  Triangle,
  Wifi,
  WifiOff,
  Wind,
  Zap,
} from 'lucide-react';
import { GESTURE_META, NEON_PALETTE } from '../utils/gestureEngine.js';

const GUIDE_ITEMS = [
  { key: 'open_palm', icon: Hand, label: 'Open Palm', action: 'Push / Field' },
  { key: 'fist', icon: Magnet, label: 'Fist', action: 'Gravity Pull' },
  { key: 'pinch', icon: Move, label: 'Pinch', action: 'Grab & Throw' },
  { key: 'pointing', icon: Target, label: 'Pointing', action: 'Laser Select' },
  { key: 'peace', icon: RotateCcw, label: 'Peace', action: 'Rotate' },
  { key: 'thumbs_up', icon: ThumbsUp, label: 'Thumbs Up', action: 'Pulse Wave' },
  { key: 'swipe', icon: Wind, label: 'Swipe', action: 'Impulse' },
  { key: 'two_hand', icon: Orbit, label: '2-Hand Pinch', action: 'Move·Rot·Zoom' },
];

const FINGER_LABELS = [
  ['thumb', 'TH'],
  ['index', 'IX'],
  ['middle', 'MD'],
  ['ring', 'RG'],
  ['pinky', 'PK'],
];

function formatGestureName(g) {
  if (!g) return 'Neutral';
  return GESTURE_META[g]?.label || g.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function DashboardHUD({
  status,
  latencyMs,
  wsUrl,
  onChangeWsUrl,
  onReconnect,
  errorMessage,
  hudData,
  selectedObject,
  inspectorTelemetry,
  onChangeObjectColor,
  onSpawnObject,
  onResetScene,
  onResetCamera,
  gravityEnabled,
  onToggleGravity,
  toast,
}) {
  const [showWsEditor, setShowWsEditor] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const [draftUrl, setDraftUrl] = useState(wsUrl);

  const hands = hudData.hands || [];
  const leftHand = hands.find((h) => h.handedness === 'Left');
  const rightHand = hands.find((h) => h.handedness === 'Right');
  const isHttpsMixedContent =
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:' &&
    wsUrl.startsWith('ws://');

  const twoHandStatusLabel = hudData.twoHand?.both_pinching
    ? 'MOVE · ROTATE · ZOOM'
    : hudData.twoHand?.both_open
      ? 'CAMERA ZOOM · ORBIT'
      : hudData.twoHand?.both_fist
        ? 'DUAL GRAVITY FIELD'
        : hudData.twoHand
          ? 'DUAL TRACKING ACTIVE'
          : 'STANDBY (SHOW 2 HANDS)';
  const activeGestures = new Set();
  for (const h of hands) {
    if (h.gesture) activeGestures.add(h.gesture);
    if (h.static_gesture) activeGestures.add(h.static_gesture);
    if (h.swipe || (h.gesture && h.gesture.startsWith('swipe_'))) {
      activeGestures.add('swipe');
    }
  }
  if (hudData.twoHand?.both_pinching) {
    activeGestures.add('two_hand');
  }

  const statusLabel =
    status === 'connected'
      ? `LIVE${latencyMs !== null ? ` · ${latencyMs}ms` : ''}`
      : status === 'reconnecting'
        ? 'RECONNECTING…'
        : status === 'connecting'
          ? 'CONNECTING…'
          : 'OFFLINE';

  const statusClass =
    status === 'connected'
      ? 'connected'
      : status === 'connecting' || status === 'reconnecting'
        ? 'connecting'
        : 'disconnected';

  const applyWsUrl = (e) => {
    e.preventDefault();
    const cleaned = draftUrl.trim();
    if (cleaned.startsWith('ws://') || cleaned.startsWith('wss://')) {
      onChangeWsUrl(cleaned);
      setShowWsEditor(false);
    }
  };

  return (
    <div className="hud-layer">
      {/* Top Bar */}
      <header className="glass-panel top-bar hud-interactive">
        <div className="brand-group">
          <div className="brand-logo">
            <Sparkles size={20} />
          </div>
          <div>
            <div className="brand-title">GESTUREVERSE</div>
            <div className="brand-subtitle">AI-Powered 3D Hand Gesture Controller</div>
          </div>
        </div>

        <div className="telemetry-strip">
          <div className={`status-pill ${statusClass}`} title={errorMessage || wsUrl}>
            <span className={`status-dot ${status !== 'disconnected' ? 'pulse' : ''}`} />
            {status === 'connected' ? <Wifi size={13} /> : <WifiOff size={13} />}
            <span>{statusLabel}</span>
          </div>

          <div className="status-pill">
            <Activity size={13} style={{ color: 'var(--accent-cyan)' }} />
            <span>CAM {hudData.fps ? hudData.fps.toFixed(1) : '0.0'} FPS</span>
          </div>

          <div className="status-pill">
            <Hand size={13} style={{ color: hands.length > 0 ? 'var(--accent-emerald)' : 'var(--text-muted)' }} />
            <span>{hands.length}/2 HANDS</span>
          </div>

          <button className="icon-btn" onClick={onReconnect} title="Reconnect to camera WebSocket">
            <RefreshCw size={13} />
            <span>Reconnect</span>
          </button>

          <button
            className={`icon-btn ${showWsEditor ? 'active' : ''}`}
            onClick={() => {
              setDraftUrl(wsUrl);
              setShowWsEditor((v) => !v);
            }}
            title="Configure WebSocket endpoint"
          >
            <Settings size={13} />
          </button>

          <button
            className={`icon-btn ${hudHidden ? 'active' : ''}`}
            onClick={() => setHudHidden((v) => !v)}
            title={hudHidden ? 'Show HUD panels' : 'Hide HUD panels for full-screen 3D view'}
          >
            {hudHidden ? <Eye size={13} /> : <EyeOff size={13} />}
          </button>
        </div>
      </header>

      {/* Center Ephemeral Toast */}
      {toast && (
        <div
          key={toast.id}
          className="toast-banner"
          style={{
            borderColor: toast.color || 'var(--accent-cyan)',
            color: toast.color || 'var(--accent-cyan)',
          }}
        >
          {toast.message}
        </div>
      )}

      {/* Middle Floating Side Panels */}
      {!hudHidden && (
        <div className="hud-middle">
          {/* Left Column: Live Hand Telemetry */}
          <aside className="side-column hud-interactive">
            {isHttpsMixedContent && status !== 'connected' && (
              <section className="glass-panel panel-card notice-card">
                <div className="panel-header" style={{ marginBottom: 6 }}>
                  <span className="panel-title" style={{ color: 'var(--accent-amber)' }}>
                    <AlertTriangle size={13} /> Local Camera Notice
                  </span>
                </div>
                <p style={{ fontSize: '0.72rem', lineHeight: 1.45, color: 'var(--text-secondary)' }}>
                  This HTTPS page cannot directly open an insecure local <code>ws://</code> socket.
                  For live webcam control, run the frontend locally at{' '}
                  <code>http://127.0.0.1:5173</code> or set a secure <code>wss://</code> endpoint.
                </p>
              </section>
            )}

            {showWsEditor && (
              <section className="glass-panel panel-card">
                <div className="panel-header" style={{ marginBottom: 6 }}>
                  <span className="panel-title">
                    <Settings size={13} /> WebSocket Endpoint
                  </span>
                </div>
                <form className="ws-editor" onSubmit={applyWsUrl}>
                  <input
                    className="ws-input"
                    value={draftUrl}
                    onChange={(e) => setDraftUrl(e.target.value)}
                    placeholder="ws://127.0.0.1:8765"
                  />
                  <button className="icon-btn active" type="submit">
                    Apply
                  </button>
                </form>
              </section>
            )}

            <section className="glass-panel panel-card">
              <div className="panel-header">
                <span className="panel-title">
                  <Hand size={14} /> Hand Tracking Status
                </span>
                <span className="panel-badge">{hands.length}/2 live</span>
              </div>

              <div className="lr-indicators">
                <div className={`lr-pill left ${leftHand ? 'detected' : ''}`}>
                  <span className="status-dot" />
                  <span>LEFT: {leftHand ? formatGestureName(leftHand.gesture) : '—'}</span>
                </div>
                <div className={`lr-pill right ${rightHand ? 'detected' : ''}`}>
                  <span className="status-dot" />
                  <span>RIGHT: {rightHand ? formatGestureName(rightHand.gesture) : '—'}</span>
                </div>
              </div>

              <div className={`two-hand-banner ${hudData.twoHand ? 'active' : ''} ${hudData.twoHand?.both_pinching ? 'transform' : ''}`}>
                <span>2-HAND</span>
                <span>{twoHandStatusLabel}</span>
              </div>

              {hands.length === 0 ? (
                <div className="empty-state">
                  <Hand size={22} />
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>
                    {status === 'connected' ? 'No Hands Detected' : 'Awaiting Camera Stream'}
                  </div>
                  <div>
                    {status === 'connected'
                      ? 'Raise one or two hands in front of your webcam to control objects in real time.'
                      : 'Run backend/main.py in a separate window to stream live MediaPipe landmarks.'}
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {hands.map((hand, idx) => {
                    const side = hand.handedness === 'Left' ? 'left' : 'right';
                    const gColor = GESTURE_META[hand.gesture]?.color || 'var(--accent-cyan)';
                    return (
                      <div key={`${side}-${idx}`} className={`hand-card ${side}`}>
                        <div className="hand-card-top">
                          <span className={`hand-label ${side}`}>{hand.handedness} Hand</span>
                          <span className="conf-text">
                            {Math.round((hand.confidence || 0) * 100)}% conf
                          </span>
                        </div>

                        <div className="gesture-readout">
                          <span style={{ color: gColor }}>{formatGestureName(hand.gesture)}</span>
                          <Zap size={15} style={{ color: gColor }} />
                        </div>

                        <div className="meter-row">
                          <div className="meter-label">
                            <span>PINCH STRENGTH</span>
                            <span>{Math.round((hand.pinch_strength || 0) * 100)}%</span>
                          </div>
                          <div className="meter-track">
                            <div
                              className="meter-fill"
                              style={{ width: `${Math.round((hand.pinch_strength || 0) * 100)}%` }}
                            />
                          </div>
                        </div>

                        <div className="finger-pills">
                          {FINGER_LABELS.map(([key, short]) => {
                            const up = Boolean(hand.finger_states?.[key]);
                            return (
                              <span key={key} className={`finger-pill ${up ? 'up' : ''}`}>
                                {short}
                              </span>
                            );
                          })}
                        </div>

                        <div className="coord-grid">
                          <div className="coord-cell">
                            <span>X</span>
                            <span>{(hand.cursor?.x ?? 0).toFixed(2)}</span>
                          </div>
                          <div className="coord-cell">
                            <span>Y</span>
                            <span>{(hand.cursor?.y ?? 0).toFixed(2)}</span>
                          </div>
                          <div className="coord-cell">
                            <span>Z</span>
                            <span>{(hand.cursor?.z ?? 0).toFixed(2)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {hudData.twoHand && (
                <div className="span-readout">
                  <span>SPAN {hudData.twoHand.distance.toFixed(2)}</span>
                  <span>ANGLE {Math.round((hudData.twoHand.angle * 180) / Math.PI)}°</span>
                </div>
              )}
            </section>
          </aside>

          {/* Right Column: Selected Object Inspector & Playground Controls */}
          <aside className="side-column hud-interactive">
            <section className="glass-panel panel-card">
              <div className="panel-header">
                <span className="panel-title">
                  <Box size={14} /> Object Inspector
                </span>
                {selectedObject && (
                  <span className="panel-badge">{selectedObject.shape}</span>
                )}
              </div>

              {selectedObject ? (
                <>
                  <div
                    style={{
                      fontFamily: "'Space Grotesk', sans-serif",
                      fontSize: '0.96rem',
                      fontWeight: 700,
                      marginBottom: 8,
                      color: selectedObject.color,
                    }}
                  >
                    {selectedObject.name}
                  </div>

                  <div className="kv-grid">
                    <div className="kv-item">
                      <div className="kv-key">Position</div>
                      <div className="kv-val">
                        {inspectorTelemetry
                          ? `${inspectorTelemetry.position[0].toFixed(1)}, ${inspectorTelemetry.position[1].toFixed(1)}, ${inspectorTelemetry.position[2].toFixed(1)}`
                          : '—'}
                      </div>
                    </div>
                    <div className="kv-item">
                      <div className="kv-key">Velocity / Scale</div>
                      <div className="kv-val">
                        {inspectorTelemetry
                          ? `${inspectorTelemetry.speed.toFixed(1)} · ${inspectorTelemetry.scale.toFixed(2)}x`
                          : '0.0 · 1.00x'}
                      </div>
                    </div>
                  </div>

                  <div className="kv-key">Energy Tint</div>
                  <div className="swatch-row">
                    {NEON_PALETTE.map((hex) => (
                      <button
                        key={hex}
                        className={`swatch ${selectedObject.color === hex ? 'active' : ''}`}
                        style={{ background: hex }}
                        onClick={() => onChangeObjectColor(selectedObject.id, hex)}
                        title={`Set color ${hex}`}
                      />
                    ))}
                  </div>
                </>
              ) : (
                <div className="empty-state">
                  Click or point at any 3D object to inspect and customize it.
                </div>
              )}
            </section>

            <section className="glass-panel panel-card">
              <div className="panel-header">
                <span className="panel-title">
                  <Sparkles size={14} /> Arena Controls
                </span>
              </div>

              <div className="action-grid" style={{ marginBottom: 8 }}>
                <button className="action-btn" onClick={() => onSpawnObject('cube')}>
                  <Box size={13} /> Cube
                </button>
                <button className="action-btn" onClick={() => onSpawnObject('sphere')}>
                  <Circle size={13} /> Sphere
                </button>
                <button className="action-btn" onClick={() => onSpawnObject('ring')}>
                  <Orbit size={13} /> Ring
                </button>
                <button className="action-btn" onClick={() => onSpawnObject('octahedron')}>
                  <Hexagon size={13} /> Crystal
                </button>
                <button className="action-btn" onClick={() => onSpawnObject('dodecahedron')}>
                  <Sparkles size={13} /> Astral
                </button>
                <button className="action-btn" onClick={() => onSpawnObject('cone')}>
                  <Triangle size={13} /> Beacon
                </button>
              </div>

              <div className="action-grid">
                <button
                  className={`action-btn ${gravityEnabled ? 'active' : ''}`}
                  onClick={onToggleGravity}
                >
                  <Magnet size={13} /> {gravityEnabled ? 'Gravity ON' : 'Zero-G'}
                </button>
                <button className="action-btn" onClick={onResetCamera}>
                  <Compass size={13} /> Reset Cam
                </button>
                <button
                  className="action-btn danger"
                  style={{ gridColumn: 'span 2' }}
                  onClick={onResetScene}
                >
                  <RotateCcw size={13} /> Reset Playground Objects
                </button>
              </div>
            </section>
          </aside>
        </div>
      )}

      {/* Bottom Gesture Command Strip */}
      {!hudHidden && (
        <footer className="glass-panel bottom-bar hud-interactive">
          {GUIDE_ITEMS.map(({ key, icon: Icon, label, action }) => {
            const isActive = activeGestures.has(key);
            return (
              <div key={key} className={`gesture-chip ${isActive ? 'active' : ''}`}>
                <Icon size={14} />
                <strong>{label}</strong>
                <span className="chip-action">{action}</span>
              </div>
            );
          })}
        </footer>
      )}
    </div>
  );
}
