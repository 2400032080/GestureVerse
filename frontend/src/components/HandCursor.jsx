import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  FINGERTIPS,
  HAND_CONNECTIONS,
  landmarkToWorld,
  normalizedToWorld,
} from '../utils/gestureEngine.js';

const UP_VEC = new THREE.Vector3(0, 1, 0);

/**
 * Renders one articulated 3D holographic hand explicitly bound to "Left" or "Right"
 * so both hands track independently with zero slot-swapping when one exits the frame.
 */
function SingleVirtualHand({ handedness, latestFrameRef }) {
  const groupRef = useRef();
  const jointRefs = useRef([]);
  const boneRefs = useRef([]);
  const cursorRingRef = useRef();
  const laserRef = useRef();
  const tetherRef = useRef();

  const tempPoints = useMemo(
    () => Array.from({ length: 21 }, () => new THREE.Vector3()),
    []
  );
  const smoothedPoints = useMemo(
    () => Array.from({ length: 21 }, () => new THREE.Vector3()),
    []
  );
  const hasInitRef = useRef(false);
  const dirVec = useMemo(() => new THREE.Vector3(), []);
  const midVec = useMemo(() => new THREE.Vector3(), []);
  const quat = useMemo(() => new THREE.Quaternion(), []);
  const cursorWorld = useMemo(() => new THREE.Vector3(), []);
  const smoothedCursor = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, delta) => {
    const group = groupRef.current;
    if (!group) return;

    const hands = latestFrameRef.current?.hands || [];
    const hand = hands.find((h) => h.handedness === handedness);

    if (!hand || !Array.isArray(hand.landmarks) || hand.landmarks.length < 21) {
      group.visible = false;
      hasInitRef.current = false;
      return;
    }

    group.visible = true;
    const isRight = handedness === 'Right';
    const primaryHex = isRight ? '#22d3ee' : '#e879f9';
    const gesture = hand.static_gesture || hand.gesture || 'none';
    const accentHex = hand.is_pinching
      ? '#fbbf24'
      : gesture === 'pointing'
        ? '#34d399'
        : gesture === 'fist'
          ? '#fb7185'
          : gesture === 'peace'
            ? '#a78bfa'
            : primaryHex;

    const anchorNorm = hand.palm_center || hand.landmarks[9];
    const palmScale = hand.palm_size || 0.14;
    const lerpAlpha = 1 - Math.exp(-delta * 20);

    for (let i = 0; i < 21; i++) {
      landmarkToWorld(hand.landmarks[i], anchorNorm, palmScale, tempPoints[i]);
      if (!hasInitRef.current) {
        smoothedPoints[i].copy(tempPoints[i]);
      } else {
        smoothedPoints[i].lerp(tempPoints[i], lerpAlpha);
      }

      const joint = jointRefs.current[i];
      if (joint) {
        joint.position.copy(smoothedPoints[i]);
        const isTip = FINGERTIPS.has(i);
        const targetScale = isTip
          ? hand.is_pinching && (i === 4 || i === 8)
            ? 1.55
            : 1.15
          : 0.85;
        joint.scale.setScalar(targetScale);
        joint.material.color.set(isTip ? accentHex : primaryHex);
        joint.material.emissive.set(isTip ? accentHex : primaryHex);
      }
    }

    hasInitRef.current = true;

    // Position and orient 21 skeleton bone cylinders
    for (let i = 0; i < HAND_CONNECTIONS.length; i++) {
      const [a, b] = HAND_CONNECTIONS[i];
      const bone = boneRefs.current[i];
      if (!bone) continue;
      const pA = smoothedPoints[a];
      const pB = smoothedPoints[b];
      midVec.addVectors(pA, pB).multiplyScalar(0.5);
      dirVec.subVectors(pB, pA);
      const len = dirVec.length();
      if (len < 0.0001) {
        bone.visible = false;
        continue;
      }
      bone.visible = true;
      bone.position.copy(midVec);
      dirVec.normalize();
      quat.setFromUnitVectors(UP_VEC, dirVec);
      bone.quaternion.copy(quat);
      bone.scale.set(1, len, 1);
      bone.material.color.set(primaryHex);
    }

    // Active cursor halo ring (pinch midpoint, fingertip, or palm center)
    normalizedToWorld(hand.cursor || anchorNorm, cursorWorld);
    smoothedCursor.lerp(cursorWorld, lerpAlpha);
    if (cursorRingRef.current) {
      cursorRingRef.current.position.copy(smoothedCursor);
      cursorRingRef.current.rotation.z = state.clock.elapsedTime * (hand.is_pinching ? 4.5 : 1.6);
      cursorRingRef.current.rotation.x = Math.sin(state.clock.elapsedTime * 1.3) * 0.4;
      const ringScale = hand.is_pinching
        ? 0.58
        : gesture === 'fist'
          ? 0.75
          : gesture === 'open_palm'
            ? 1.35
            : 0.95;
      cursorRingRef.current.scale.setScalar(ringScale);
      cursorRingRef.current.material.color.set(accentHex);
    }

    // Pointing laser beam extending forward from index fingertip
    if (laserRef.current) {
      if (gesture === 'pointing') {
        laserRef.current.visible = true;
        const mcp = smoothedPoints[5];
        const tip = smoothedPoints[8];
        dirVec.subVectors(tip, mcp).normalize();
        const beamLen = 5.5;
        midVec.copy(tip).addScaledVector(dirVec, beamLen * 0.5);
        laserRef.current.position.copy(midVec);
        quat.setFromUnitVectors(UP_VEC, dirVec);
        laserRef.current.quaternion.copy(quat);
        laserRef.current.scale.set(1, beamLen, 1);
      } else {
        laserRef.current.visible = false;
      }
    }

    // Golden pinch energy beam between thumb tip (#4) and index tip (#8)
    if (tetherRef.current) {
      if (hand.pinch_strength > 0.4) {
        tetherRef.current.visible = true;
        const tTip = smoothedPoints[4];
        const iTip = smoothedPoints[8];
        midVec.addVectors(tTip, iTip).multiplyScalar(0.5);
        dirVec.subVectors(iTip, tTip);
        const len = Math.max(0.01, dirVec.length());
        tetherRef.current.position.copy(midVec);
        dirVec.normalize();
        quat.setFromUnitVectors(UP_VEC, dirVec);
        tetherRef.current.quaternion.copy(quat);
        tetherRef.current.scale.set(
          hand.is_pinching ? 2.1 : 1.0,
          len,
          hand.is_pinching ? 2.1 : 1.0
        );
        tetherRef.current.material.color.set(hand.is_pinching ? '#fbbf24' : '#67e8f9');
      } else {
        tetherRef.current.visible = false;
      }
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      {Array.from({ length: 21 }).map((_, idx) => (
        <mesh
          key={`j-${idx}`}
          ref={(el) => {
            jointRefs.current[idx] = el;
          }}
        >
          <sphereGeometry args={[FINGERTIPS.has(idx) ? 0.068 : 0.052, 16, 16]} />
          <meshStandardMaterial
            color="#22d3ee"
            emissive="#22d3ee"
            emissiveIntensity={1.6}
            toneMapped={false}
          />
        </mesh>
      ))}

      {HAND_CONNECTIONS.map((_, idx) => (
        <mesh
          key={`b-${idx}`}
          ref={(el) => {
            boneRefs.current[idx] = el;
          }}
        >
          <cylinderGeometry args={[0.02, 0.02, 1, 8]} />
          <meshBasicMaterial color="#22d3ee" transparent opacity={0.78} />
        </mesh>
      ))}

      <mesh ref={cursorRingRef}>
        <torusGeometry args={[0.38, 0.022, 12, 48]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.85} />
      </mesh>

      <mesh ref={laserRef} visible={false}>
        <cylinderGeometry args={[0.015, 0.004, 1, 8]} />
        <meshBasicMaterial
          color="#34d399"
          transparent
          opacity={0.72}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      <mesh ref={tetherRef} visible={false}>
        <cylinderGeometry args={[0.016, 0.016, 1, 8]} />
        <meshBasicMaterial
          color="#fbbf24"
          transparent
          opacity={0.9}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  );
}

/**
 * Glowing energy link rendered between Left and Right palms when both hands are tracked.
 */
function TwoHandBridge({ latestFrameRef }) {
  const beamRef = useRef();
  const midOrbRef = useRef();
  const leftPos = useMemo(() => new THREE.Vector3(), []);
  const rightPos = useMemo(() => new THREE.Vector3(), []);
  const dirVec = useMemo(() => new THREE.Vector3(), []);
  const midVec = useMemo(() => new THREE.Vector3(), []);
  const quat = useMemo(() => new THREE.Quaternion(), []);

  useFrame((state) => {
    const beam = beamRef.current;
    const orb = midOrbRef.current;
    if (!beam || !orb) return;

    const hands = latestFrameRef.current?.hands || [];
    const twoHand = latestFrameRef.current?.twoHand;
    const leftHand = hands.find((h) => h.handedness === 'Left');
    const rightHand = hands.find((h) => h.handedness === 'Right');

    if (!leftHand || !rightHand || !twoHand) {
      beam.visible = false;
      orb.visible = false;
      return;
    }

    normalizedToWorld(leftHand.cursor || leftHand.palm_center, leftPos);
    normalizedToWorld(rightHand.cursor || rightHand.palm_center, rightPos);
    midVec.addVectors(leftPos, rightPos).multiplyScalar(0.5);
    dirVec.subVectors(rightPos, leftPos);
    const len = Math.max(0.05, dirVec.length());

    const colorHex = twoHand.both_pinching
      ? '#fbbf24'
      : twoHand.both_open
        ? '#34d399'
        : '#a78bfa';

    beam.visible = true;
    beam.position.copy(midVec);
    dirVec.normalize();
    quat.setFromUnitVectors(UP_VEC, dirVec);
    beam.quaternion.copy(quat);
    beam.scale.set(twoHand.both_pinching ? 1.8 : 0.9, len, twoHand.both_pinching ? 1.8 : 0.9);
    beam.material.color.set(colorHex);

    orb.visible = true;
    orb.position.copy(midVec);
    orb.rotation.y = state.clock.elapsedTime * 2.5;
    orb.scale.setScalar(twoHand.both_pinching ? 1.25 : 0.7);
    orb.material.color.set(colorHex);
  });

  return (
    <group>
      <mesh ref={beamRef} visible={false}>
        <cylinderGeometry args={[0.018, 0.018, 1, 8]} />
        <meshBasicMaterial
          color="#a78bfa"
          transparent
          opacity={0.72}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <mesh ref={midOrbRef} visible={false}>
        <octahedronGeometry args={[0.16, 0]} />
        <meshBasicMaterial
          color="#a78bfa"
          transparent
          opacity={0.85}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  );
}

export default function HandCursor({ latestFrameRef }) {
  return (
    <group>
      <SingleVirtualHand handedness="Left" latestFrameRef={latestFrameRef} />
      <SingleVirtualHand handedness="Right" latestFrameRef={latestFrameRef} />
      <TwoHandBridge latestFrameRef={latestFrameRef} />
    </group>
  );
}

