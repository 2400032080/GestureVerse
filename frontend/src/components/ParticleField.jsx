import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const AMBIENT_COUNT = 280;
const BURST_POOL_SIZE = 320;
const SHOCKWAVE_POOL_SIZE = 5;

/**
 * Multi-layered ambient rising energy dust + high-performance pooled burst sparks
 * + expanding neon shockwave rings triggered by gestures (swipe, grab, select, thumbs up, spawn).
 */
export default function ParticleField({ burstQueueRef }) {
  const ambientRef = useRef();
  const burstRef = useRef();
  const waveRefs = useRef([]);

  // Ambient floating stardust inside the arena
  const ambientData = useMemo(() => {
    const positions = new Float32Array(AMBIENT_COUNT * 3);
    const colors = new Float32Array(AMBIENT_COUNT * 3);
    const speeds = new Float32Array(AMBIENT_COUNT);
    const palette = [
      new THREE.Color('#22d3ee'),
      new THREE.Color('#e879f9'),
      new THREE.Color('#a78bfa'),
      new THREE.Color('#38bdf8'),
      new THREE.Color('#34d399'),
    ];

    for (let i = 0; i < AMBIENT_COUNT; i++) {
      const r = 1.3 + Math.random() * 11.2;
      const angle = Math.random() * Math.PI * 2;
      positions[i * 3] = Math.cos(angle) * r;
      positions[i * 3 + 1] = Math.random() * 7.8;
      positions[i * 3 + 2] = Math.sin(angle) * r - 1.2;

      const c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;

      speeds[i] = 0.16 + Math.random() * 0.44;
    }
    return { positions, colors, speeds };
  }, []);

  // Pre-allocated burst particle pool (zero GC during gameplay)
  const burstState = useMemo(() => {
    const positions = new Float32Array(BURST_POOL_SIZE * 3);
    const colors = new Float32Array(BURST_POOL_SIZE * 3);
    const velocities = new Float32Array(BURST_POOL_SIZE * 3);
    const life = new Float32Array(BURST_POOL_SIZE);
    const maxLife = new Float32Array(BURST_POOL_SIZE);
    positions.fill(-999);
    return { positions, colors, velocities, life, maxLife, cursor: 0 };
  }, []);

  // Pre-allocated expanding shockwave rings
  const wavePool = useMemo(
    () => ({
      items: Array.from({ length: SHOCKWAVE_POOL_SIZE }, () => ({
        life: 0,
        maxLife: 0.65,
        maxScale: 2.8,
      })),
      cursor: 0,
    }),
    []
  );

  const tempColor = useMemo(() => new THREE.Color(), []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;

    // 1. Update ambient energy dust
    if (ambientRef.current) {
      const posAttr = ambientRef.current.geometry.attributes.position;
      const arr = posAttr.array;
      for (let i = 0; i < AMBIENT_COUNT; i++) {
        const i3 = i * 3;
        arr[i3 + 1] += ambientData.speeds[i] * dt;
        arr[i3] += Math.sin(t * 0.48 + i) * 0.0045;
        if (arr[i3 + 1] > 8.0) {
          arr[i3 + 1] = 0.08;
        }
      }
      posAttr.needsUpdate = true;
    }

    // 2. Spawn newly queued burst & shockwave events
    const queue = burstQueueRef?.current;
    if (queue && queue.length > 0) {
      while (queue.length > 0) {
        const evt = queue.shift();
        const count = evt.count || 20;
        tempColor.set(evt.color || '#22d3ee');
        const speed = evt.speed || 4.2;

        for (let i = 0; i < count; i++) {
          const idx = burstState.cursor % BURST_POOL_SIZE;
          burstState.cursor += 1;
          const i3 = idx * 3;

          burstState.positions[i3] = evt.position[0];
          burstState.positions[i3 + 1] = evt.position[1];
          burstState.positions[i3 + 2] = evt.position[2];

          const theta = Math.random() * Math.PI * 2;
          const phi = Math.acos(2 * Math.random() - 1);
          const mag = (0.35 + Math.random() * 0.85) * speed;

          burstState.velocities[i3] = Math.sin(phi) * Math.cos(theta) * mag;
          burstState.velocities[i3 + 1] = Math.abs(Math.cos(phi)) * mag * 0.9 + 0.55;
          burstState.velocities[i3 + 2] = Math.sin(phi) * Math.sin(theta) * mag;

          burstState.colors[i3] = tempColor.r;
          burstState.colors[i3 + 1] = tempColor.g;
          burstState.colors[i3 + 2] = tempColor.b;

          burstState.maxLife[idx] = 0.45 + Math.random() * 0.55;
          burstState.life[idx] = burstState.maxLife[idx];
        }

        // Trigger shockwave ring for impactful events
        if (evt.wave) {
          const wIdx = wavePool.cursor % SHOCKWAVE_POOL_SIZE;
          wavePool.cursor += 1;
          const slot = wavePool.items[wIdx];
          const mesh = waveRefs.current[wIdx];
          slot.maxLife = evt.waveDuration || 0.65;
          slot.life = slot.maxLife;
          slot.maxScale = evt.waveScale || 3.2;
          if (mesh) {
            mesh.visible = true;
            mesh.position.set(evt.position[0], evt.position[1], evt.position[2]);
            mesh.scale.setScalar(0.25);
            mesh.material.color.set(evt.color || '#22d3ee');
            mesh.material.opacity = 0.85;
          }
        }
      }
    }

    // 3. Simulate active burst particles
    if (burstRef.current) {
      const posAttr = burstRef.current.geometry.attributes.position;
      const colAttr = burstRef.current.geometry.attributes.color;
      const pArr = posAttr.array;
      const cArr = colAttr.array;

      for (let i = 0; i < BURST_POOL_SIZE; i++) {
        if (burstState.life[i] <= 0) continue;
        burstState.life[i] -= dt;
        const i3 = i * 3;

        if (burstState.life[i] <= 0) {
          pArr[i3] = -999;
          pArr[i3 + 1] = -999;
          pArr[i3 + 2] = -999;
          continue;
        }

        burstState.velocities[i3 + 1] -= 4.0 * dt;
        burstState.velocities[i3] *= 0.96;
        burstState.velocities[i3 + 2] *= 0.96;

        pArr[i3] += burstState.velocities[i3] * dt;
        pArr[i3 + 1] += burstState.velocities[i3 + 1] * dt;
        pArr[i3 + 2] += burstState.velocities[i3 + 2] * dt;

        const fade = Math.max(0, burstState.life[i] / burstState.maxLife[i]);
        cArr[i3] = burstState.colors[i3] * fade;
        cArr[i3 + 1] = burstState.colors[i3 + 1] * fade;
        cArr[i3 + 2] = burstState.colors[i3 + 2] * fade;
      }

      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
    }

    // 4. Animate expanding shockwave rings
    for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
      const slot = wavePool.items[i];
      const mesh = waveRefs.current[i];
      if (!mesh || slot.life <= 0) continue;
      slot.life -= dt;
      if (slot.life <= 0) {
        mesh.visible = false;
        continue;
      }
      const progress = 1 - slot.life / slot.maxLife;
      const eased = 1 - Math.pow(1 - progress, 3);
      mesh.scale.setScalar(0.25 + eased * slot.maxScale);
      mesh.rotation.x = Math.PI / 2;
      mesh.material.opacity = (1 - progress) * 0.78;
    }
  });

  return (
    <group>
      <points ref={ambientRef}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={AMBIENT_COUNT}
            array={ambientData.positions}
            itemSize={3}
          />
          <bufferAttribute
            attach="attributes-color"
            count={AMBIENT_COUNT}
            array={ambientData.colors}
            itemSize={3}
          />
        </bufferGeometry>
        <pointsMaterial
          size={0.08}
          vertexColors
          transparent
          opacity={0.68}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          sizeAttenuation
        />
      </points>

      <points ref={burstRef}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={BURST_POOL_SIZE}
            array={burstState.positions}
            itemSize={3}
          />
          <bufferAttribute
            attach="attributes-color"
            count={BURST_POOL_SIZE}
            array={burstState.colors}
            itemSize={3}
          />
        </bufferGeometry>
        <pointsMaterial
          size={0.145}
          vertexColors
          transparent
          opacity={0.95}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          sizeAttenuation
        />
      </points>

      {Array.from({ length: SHOCKWAVE_POOL_SIZE }).map((_, i) => (
        <mesh
          key={`wave-${i}`}
          ref={(el) => {
            waveRefs.current[i] = el;
          }}
          visible={false}
        >
          <torusGeometry args={[0.55, 0.025, 10, 48]} />
          <meshBasicMaterial
            color="#22d3ee"
            transparent
            opacity={0.7}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
}
