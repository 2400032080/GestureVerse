import React, { useCallback, useRef, useState } from 'react';
import { useGestureSocket } from './hooks/useGestureSocket.js';
import Scene3D from './components/Scene3D.jsx';
import DashboardHUD from './components/DashboardHUD.jsx';
import { createInitialObjects, createSpawnedObject } from './utils/gestureEngine.js';

export default function App() {
  const {
    wsUrl,
    setWsUrl,
    status,
    errorMessage,
    latencyMs,
    hudData,
    latestFrameRef,
    reconnect,
    consumeSwipes,
  } = useGestureSocket(import.meta.env.VITE_WS_URL?.trim() || 'ws://127.0.0.1:8765');

  const [objects, setObjects] = useState(() => createInitialObjects());
  const [selectedId, setSelectedId] = useState('sphere-plasma');
  const [inspectorTelemetry, setInspectorTelemetry] = useState(null);
  const [gravityEnabled, setGravityEnabled] = useState(false);
  const [cameraResetKey, setCameraResetKey] = useState(0);
  const [toast, setToast] = useState(null);

  const burstQueueRef = useRef([]);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message, color = '#22d3ee') => {
    setToast({ id: Date.now(), message, color });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 1500);
  }, []);

  const handleSpawnObject = useCallback(
    (shape) => {
      const next = createSpawnedObject(shape);
      setObjects((prev) => {
        const list = prev.length >= 18 ? prev.slice(1) : prev;
        return [...list, next];
      });
      setSelectedId(next.id);
      burstQueueRef.current.push({
        position: next.position,
        color: next.color,
        count: 26,
        speed: 4.8,
      });
      showToast(`Spawned ${next.name}`, next.color);
    },
    [showToast]
  );

  const handleChangeObjectColor = useCallback((id, hex) => {
    setObjects((prev) =>
      prev.map((obj) => (obj.id === id ? { ...obj, color: hex } : obj))
    );
  }, []);

  const handleResetScene = useCallback(() => {
    const fresh = createInitialObjects();
    setObjects(fresh);
    setSelectedId('sphere-plasma');
    setInspectorTelemetry(null);
    burstQueueRef.current.push({
      position: [0, 2.5, 0],
      color: '#22d3ee',
      count: 42,
      speed: 6.0,
    });
    showToast('Playground Reset', '#22d3ee');
  }, [showToast]);

  const handleToggleGravity = useCallback(() => {
    setGravityEnabled((prev) => {
      const next = !prev;
      showToast(next ? 'Gravity Enabled' : 'Zero-G Mode', next ? '#34d399' : '#a78bfa');
      return next;
    });
  }, [showToast]);

  const selectedObject = objects.find((o) => o.id === selectedId) || null;

  return (
    <main className="app-root">
      <Scene3D
        objects={objects}
        selectedId={selectedId}
        onSelectObject={setSelectedId}
        onInspectorUpdate={setInspectorTelemetry}
        latestFrameRef={latestFrameRef}
        consumeSwipes={consumeSwipes}
        burstQueueRef={burstQueueRef}
        onToast={showToast}
        gravityEnabled={gravityEnabled}
        cameraResetKey={cameraResetKey}
      />

      <DashboardHUD
        status={status}
        latencyMs={latencyMs}
        wsUrl={wsUrl}
        onChangeWsUrl={setWsUrl}
        onReconnect={reconnect}
        errorMessage={errorMessage}
        hudData={hudData}
        selectedObject={selectedObject}
        inspectorTelemetry={inspectorTelemetry}
        onChangeObjectColor={handleChangeObjectColor}
        onSpawnObject={handleSpawnObject}
        onResetScene={handleResetScene}
        onResetCamera={() => {
          setCameraResetKey((k) => k + 1);
          showToast('Camera Centered', '#38bdf8');
        }}
        gravityEnabled={gravityEnabled}
        onToggleGravity={handleToggleGravity}
        toast={toast}
      />
    </main>
  );
}
