import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { ContactShadows, Grid, Sparkles, Stars } from '@react-three/drei';
import * as THREE from 'three';

/**
 * Futuristic sci-fi stage: starfield, holographic grid floor, glowing concentric rings,
 * pulsing energy pedestal, floating halo portal arches, corner pylons, and contact shadows.
 * Designed for strong visual depth while keeping GPU load friendly on normal laptops.
 */
export default function FuturisticStage() {
  const outerRingRef = useRef();
  const midRingRef = useRef();
  const haloRef = useRef();
  const pulseRingRef = useRef();
  const portalRef = useRef();

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    if (outerRingRef.current) outerRingRef.current.rotation.z += delta * 0.14;
    if (midRingRef.current) midRingRef.current.rotation.z -= delta * 0.24;
    if (haloRef.current) {
      haloRef.current.rotation.y += delta * 0.08;
      haloRef.current.position.y = 6.9 + Math.sin(t * 0.7) * 0.18;
    }
    if (portalRef.current) {
      portalRef.current.rotation.z = Math.sin(t * 0.3) * 0.05;
    }
    if (pulseRingRef.current) {
      const wave = (t * 0.38) % 1;
      const scale = 1.0 + wave * 2.55;
      pulseRingRef.current.scale.set(scale, scale, 1);
      pulseRingRef.current.material.opacity = (1 - wave) * 0.36;
    }
  });

  const pylonPositions = [
    [-7.8, 0, -5.8],
    [7.8, 0, -5.8],
    [-8.4, 0, 2.5],
    [8.4, 0, 2.5],
  ];

  return (
    <group>
      {/* Cosmic background stars */}
      <Stars
        radius={80}
        depth={55}
        count={2400}
        factor={3.4}
        saturation={0.45}
        fade
        speed={0.45}
      />

      {/* Soft upward sparkles around the central energy pad */}
      <Sparkles
        position={[0, 2.4, -0.5]}
        count={65}
        scale={[11, 5.5, 8]}
        size={1.8}
        speed={0.35}
        opacity={0.55}
        color="#67e8f9"
      />

      {/* Distant futuristic holographic portal arch framing the playground */}
      <group ref={portalRef} position={[0, 2.8, -7.8]}>
        <mesh>
          <torusGeometry args={[6.4, 0.08, 14, 96, Math.PI]} />
          <meshBasicMaterial color="#22d3ee" transparent opacity={0.42} />
        </mesh>
        <mesh>
          <torusGeometry args={[5.85, 0.035, 12, 84, Math.PI]} />
          <meshBasicMaterial color="#a855f7" transparent opacity={0.48} />
        </mesh>
      </group>

      {/* Main reflective-style dark metallic floor disk */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <circleGeometry args={[28, 72]} />
        <meshStandardMaterial
          color="#050a1b"
          metalness={0.86}
          roughness={0.22}
        />
      </mesh>

      {/* Infinite futuristic holographic grid */}
      <Grid
        position={[0, 0.005, 0]}
        args={[36, 36]}
        cellSize={0.9}
        cellThickness={0.55}
        cellColor="#1e3a8a"
        sectionSize={3.6}
        sectionThickness={1.25}
        sectionColor="#22d3ee"
        fadeDistance={27}
        fadeStrength={1.55}
        infiniteGrid
      />

      {/* Concentric glowing arena boundary rings */}
      <group position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <mesh ref={outerRingRef}>
          <ringGeometry args={[6.15, 6.28, 96]} />
          <meshBasicMaterial color="#22d3ee" transparent opacity={0.5} />
        </mesh>
        <mesh ref={midRingRef}>
          <ringGeometry args={[4.3, 4.4, 72, 1, 0, Math.PI * 1.45]} />
          <meshBasicMaterial color="#e879f9" transparent opacity={0.42} />
        </mesh>
        <mesh>
          <ringGeometry args={[1.95, 2.04, 64]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.42} />
        </mesh>
        {/* Expanding floor energy pulse wave */}
        <mesh ref={pulseRingRef}>
          <ringGeometry args={[2.05, 2.18, 64]} />
          <meshBasicMaterial
            color="#22d3ee"
            transparent
            opacity={0.3}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Central sleek glass energy pad */}
      <mesh position={[0, 0.01, 0]} receiveShadow>
        <cylinderGeometry args={[2.0, 2.2, 0.045, 48]} />
        <meshStandardMaterial
          color="#0a1738"
          emissive="#0ea5e9"
          emissiveIntensity={0.32}
          metalness={0.92}
          roughness={0.14}
        />
      </mesh>
      <mesh position={[0, 0.036, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.9, 0.96, 48]} />
        <meshBasicMaterial color="#e879f9" transparent opacity={0.48} />
      </mesh>

      {/* Overhead floating sci-fi halo ring */}
      <group ref={haloRef} position={[0, 6.9, -1.2]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[6.8, 0.055, 16, 120]} />
          <meshBasicMaterial color="#22d3ee" transparent opacity={0.56} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[5.9, 0.03, 12, 96]} />
          <meshBasicMaterial color="#c084fc" transparent opacity={0.4} />
        </mesh>
      </group>

      {/* Corner luminous energy pylons with orbiting beacon gems */}
      {pylonPositions.map((pos, i) => {
        const isCyan = i % 2 === 0;
        const glowColor = isCyan ? '#22d3ee' : '#e879f9';
        return (
          <group key={i} position={pos}>
            <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.42, 0.56, 0.28, 6]} />
              <meshStandardMaterial color="#0b132b" metalness={0.88} roughness={0.22} />
            </mesh>
            <mesh position={[0, 2.7, 0]} castShadow>
              <cylinderGeometry args={[0.14, 0.24, 5.2, 6]} />
              <meshStandardMaterial color="#0f172a" metalness={0.88} roughness={0.22} />
            </mesh>
            <mesh position={[0, 2.7, 0]}>
              <cylinderGeometry args={[0.05, 0.05, 4.9, 12]} />
              <meshBasicMaterial color={glowColor} transparent opacity={0.88} />
            </mesh>
            <mesh position={[0, 5.42, 0]}>
              <octahedronGeometry args={[0.25, 0]} />
              <meshBasicMaterial color={isCyan ? '#67e8f9' : '#f0abfc'} />
            </mesh>
            <mesh position={[0, 5.42, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.42, 0.018, 8, 32]} />
              <meshBasicMaterial color={glowColor} transparent opacity={0.7} />
            </mesh>
          </group>
        );
      })}

      {/* Soft grounded shadows under floating objects */}
      <ContactShadows
        position={[0, 0.03, 0]}
        opacity={0.58}
        scale={19}
        blur={2.2}
        far={8.5}
        color="#020617"
      />
    </group>
  );
}
