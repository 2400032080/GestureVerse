import React, { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, OrbitControls } from '@react-three/drei';
import FuturisticStage from './FuturisticStage.jsx';
import ParticleField from './ParticleField.jsx';
import HandCursor from './HandCursor.jsx';
import InteractiveObjects from './InteractiveObjects.jsx';

/**
 * Allows two open palms to smoothly zoom and orbit the camera,
 * while coexisting seamlessly with mouse OrbitControls when hands are idle.
 */
function CameraRig({ latestFrameRef, controlsRef, resetTrigger }) {
  const { camera } = useThree();
  const prevDistRef = useRef(null);
  const prevAngleRef = useRef(null);

  useEffect(() => {
    camera.position.set(0, 4.15, 10.9);
    if (controlsRef.current) {
      controlsRef.current.target.set(0, 2.25, -0.3);
      controlsRef.current.update();
    }
  }, [resetTrigger, camera, controlsRef]);

  useFrame(() => {
    const twoHand = latestFrameRef.current?.twoHand;
    const controls = controlsRef.current;
    if (!twoHand || !twoHand.both_open || !controls) {
      prevDistRef.current = null;
      prevAngleRef.current = null;
      return;
    }

    if (prevDistRef.current !== null && prevAngleRef.current !== null) {
      const dDist = twoHand.distance - prevDistRef.current;
      const dAngle = twoHand.angle - prevAngleRef.current;

      // Two open palms spread apart/together -> zoom camera smoothly
      if (Math.abs(dDist) > 0.002) {
        const offset = camera.position.clone().sub(controls.target);
        const targetLen = Math.max(5.0, Math.min(18.5, offset.length() - dDist * 14.5));
        offset.setLength(targetLen);
        camera.position.copy(controls.target).add(offset);
      }

      // Two open palms tilted -> orbit camera smoothly
      if (Math.abs(dAngle) > 0.003 && Math.abs(dAngle) < 0.6) {
        const offset = camera.position.clone().sub(controls.target);
        const cos = Math.cos(dAngle * 1.4);
        const sin = Math.sin(dAngle * 1.4);
        const nx = offset.x * cos - offset.z * sin;
        const nz = offset.x * sin + offset.z * cos;
        offset.x = nx;
        offset.z = nz;
        camera.position.copy(controls.target).add(offset);
      }
      controls.update();
    }

    prevDistRef.current = twoHand.distance;
    prevAngleRef.current = twoHand.angle;
  });

  return null;
}

export default function Scene3D({
  objects,
  selectedId,
  onSelectObject,
  onInspectorUpdate,
  latestFrameRef,
  consumeSwipes,
  burstQueueRef,
  onToast,
  gravityEnabled,
  cameraResetKey,
}) {
  const controlsRef = useRef();

  return (
    <div className="canvas-wrapper">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0, 4.15, 10.9], fov: 48, near: 0.1, far: 140 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <color attach="background" args={['#040713']} />
        <fog attach="fog" args={['#040713', 15, 44]} />

        {/* Lightweight procedural studio reflections (zero external HDR network fetches) */}
        <Environment resolution={256} frames={1} environmentIntensity={0.72}>
          <Lightformer
            form="ring"
            intensity={2.2}
            color="#22d3ee"
            position={[0, 10, 0]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={18}
          />
          <Lightformer
            form="rect"
            intensity={2.0}
            color="#e879f9"
            position={[-10, 4, -2]}
            rotation={[0, Math.PI / 2, 0]}
            scale={[14, 6, 1]}
          />
          <Lightformer
            form="rect"
            intensity={1.8}
            color="#38bdf8"
            position={[10, 4, 2]}
            rotation={[0, -Math.PI / 2, 0]}
            scale={[14, 6, 1]}
          />
          <Lightformer
            form="circle"
            intensity={1.5}
            color="#f8fafc"
            position={[0, 6, 10]}
            scale={8}
          />
        </Environment>

        {/* Layered futuristic lighting setup */}
        <ambientLight intensity={0.38} color="#b9d4ff" />
        <hemisphereLight args={['#38bdf8', '#1e1b4b', 0.58]} />

        {/* Main shadow-casting key light */}
        <directionalLight
          position={[6.5, 12.5, 8.5]}
          intensity={2.35}
          color="#e0f2fe"
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-camera-near={1}
          shadow-camera-far={34}
          shadow-camera-left={-9}
          shadow-camera-right={9}
          shadow-camera-top={9}
          shadow-camera-bottom={-9}
          shadow-bias={-0.0004}
        />

        {/* Neon rim/fill point lights */}
        <pointLight position={[-7.5, 5.2, -3.2]} intensity={2.1} distance={22} color="#e879f9" />
        <pointLight position={[7.5, 4.8, -2.2]} intensity={2.1} distance={22} color="#22d3ee" />
        <pointLight position={[0, 1.8, 6.2]} intensity={0.95} distance={16} color="#818cf8" />

        {/* Arena environment */}
        <FuturisticStage />

        {/* Ambient energy dust, burst sparks & shockwave rings */}
        <ParticleField burstQueueRef={burstQueueRef} />

        {/* Interactive physics objects */}
        <InteractiveObjects
          objects={objects}
          selectedId={selectedId}
          onSelectObject={onSelectObject}
          onInspectorUpdate={onInspectorUpdate}
          latestFrameRef={latestFrameRef}
          consumeSwipes={consumeSwipes}
          burstQueueRef={burstQueueRef}
          onToast={onToast}
          gravityEnabled={gravityEnabled}
        />

        {/* Real-time 3D articulated virtual hands from live webcam telemetry */}
        <HandCursor latestFrameRef={latestFrameRef} />

        {/* Mouse & Two-Hand camera controls */}
        <OrbitControls
          ref={controlsRef}
          enableDamping
          dampingFactor={0.07}
          maxPolarAngle={Math.PI / 2 - 0.04}
          minDistance={4.2}
          maxDistance={20}
          target={[0, 2.25, -0.3]}
        />
        <CameraRig
          latestFrameRef={latestFrameRef}
          controlsRef={controlsRef}
          resetTrigger={cameraResetKey}
        />
      </Canvas>
    </div>
  );
}
