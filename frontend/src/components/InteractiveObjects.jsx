import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  ARENA_BOUNDS,
  NEON_PALETTE,
  normalizedToWorld,
  velocityToWorld,
} from '../utils/gestureEngine.js';

const WIREFRAME_SHAPES = new Set(['cube', 'octahedron', 'icosahedron', 'dodecahedron', 'cone']);

function ObjectGeometry({ shape }) {
  switch (shape) {
    case 'sphere':
      return <sphereGeometry args={[0.56, 36, 36]} />;
    case 'ring':
      return <torusGeometry args={[0.52, 0.17, 22, 48]} />;
    case 'octahedron':
      return <octahedronGeometry args={[0.62, 0]} />;
    case 'icosahedron':
      return <icosahedronGeometry args={[0.58, 0]} />;
    case 'dodecahedron':
      return <dodecahedronGeometry args={[0.58, 0]} />;
    case 'cone':
      return <coneGeometry args={[0.54, 1.05, 6]} />;
    case 'knot':
      return <torusKnotGeometry args={[0.38, 0.13, 96, 16]} />;
    case 'capsule':
      return <capsuleGeometry args={[0.34, 0.56, 14, 24]} />;
    case 'cube':
    default:
      return <boxGeometry args={[0.92, 0.92, 0.92]} />;
  }
}

/**
 * Interactive physics-enabled 3D objects controlled by real hand gestures:
 * - 1-Hand Pinch: grab & move object with golden tether; release to throw with velocity!
 * - 2-Hand Pinch: simultaneously move (midpoint), rotate (angle & depth), and zoom/scale (span)
 *   with dual glowing magnetic tethers linking Left & Right hands to the object!
 * - Pointing: select object & highlight with halo + shockwave
 * - Fist: gravity vortex pull toward hand
 * - Open palm: force push aura
 * - Peace sign: smooth rotation & glow
 * - Thumbs up: celebration levitation pulse + particle fireworks + shockwave
 * - Swipe left/right/up/down: directional impulse wave across playground
 */
export default function InteractiveObjects({
  objects,
  selectedId,
  onSelectObject,
  onInspectorUpdate,
  latestFrameRef,
  consumeSwipes,
  burstQueueRef,
  onToast,
  gravityEnabled,
}) {
  const groupRefs = useRef({});
  const haloRefs = useRef({});
  const tetherLineRef = useRef();
  const dualTetherLeftRef = useRef();
  const dualTetherRightRef = useRef();

  const physicsRef = useRef({});
  const grabStateRef = useRef({
    objectId: null,
    handedness: null,
    grabOffset: new THREE.Vector3(),
    lastPalmVel: new THREE.Vector3(),
    trailTimer: 0,
  });
  const lastThumbsUpRef = useRef(0);
  const lastInspectorSyncRef = useRef(0);
  const twoHandStateRef = useRef({
    active: false,
    prevDist: null,
    prevAngle: null,
    prevDepthDiff: null,
  });
  const hoveredIdRef = useRef(null);

  const cursorVec = useMemo(() => new THREE.Vector3(), []);
  const leftVec = useMemo(() => new THREE.Vector3(), []);
  const rightVec = useMemo(() => new THREE.Vector3(), []);
  const midpointVec = useMemo(() => new THREE.Vector3(), []);
  const tempVec = useMemo(() => new THREE.Vector3(), []);

  const tetherGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    return geo;
  }, []);
  const dualLeftGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    return geo;
  }, []);
  const dualRightGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    return geo;
  }, []);

  // Ensure every object has a physics entry with smooth appear factor
  for (const obj of objects) {
    if (!physicsRef.current[obj.id]) {
      physicsRef.current[obj.id] = {
        pos: new THREE.Vector3(...obj.position),
        vel: new THREE.Vector3(...(obj.velocity || [0, 0, 0])),
        rot: new THREE.Euler(...(obj.rotation || [0, 0, 0])),
        angVel: new THREE.Vector3(0.22, 0.35, 0.12),
        scale: obj.scale || 1,
        appear: 0.08,
        color: obj.color || NEON_PALETTE[0],
        floatOffset: obj.floatOffset || 0,
      };
    } else {
      physicsRef.current[obj.id].color = obj.color;
    }
  }

  const activeIds = new Set(objects.map((o) => o.id));
  for (const key of Object.keys(physicsRef.current)) {
    if (!activeIds.has(key)) {
      delete physicsRef.current[key];
      if (grabStateRef.current.objectId === key) {
        grabStateRef.current.objectId = null;
      }
    }
  }

  const emitBurst = (pos, color, count = 20, speed = 4.4, wave = false, waveScale = 2.6) => {
    if (!burstQueueRef?.current) return;
    burstQueueRef.current.push({
      position: [pos.x, pos.y, pos.z],
      color,
      count,
      speed,
      wave,
      waveScale,
    });
  };

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.04);
    const t = state.clock.elapsedTime;
    const now = performance.now();
    const hands = latestFrameRef.current?.hands || [];
    const twoHand = latestFrameRef.current?.twoHand || null;

    // 1. Handle discrete Swipe impulses across the arena
    const swipes = consumeSwipes ? consumeSwipes() : [];
    if (swipes.length > 0) {
      for (const sw of swipes) {
        const dir = new THREE.Vector3();
        let label = '';
        let color = '#22d3ee';
        if (sw.type === 'swipe_left') {
          dir.set(-9.8, 1.8, 0);
          label = 'Swipe Left Wave';
          color = '#e879f9';
        } else if (sw.type === 'swipe_right') {
          dir.set(9.8, 1.8, 0);
          label = 'Swipe Right Wave';
          color = '#22d3ee';
        } else if (sw.type === 'swipe_up') {
          dir.set(0, 10.0, 0);
          label = 'Swipe Up Launch';
          color = '#34d399';
        } else if (sw.type === 'swipe_down') {
          dir.set(0, -8.8, 0);
          label = 'Swipe Down Slam';
          color = '#fbbf24';
        }

        if (onToast && label) onToast(label, color);
        emitBurst(new THREE.Vector3(0, 2.3, 0), color, 16, 5.2, true, 5.4);

        for (const obj of objects) {
          const p = physicsRef.current[obj.id];
          if (!p) continue;
          const weight = obj.id === selectedId ? 1.25 : 0.9;
          p.vel.addScaledVector(dir, weight);
          p.angVel.x += (Math.random() - 0.5) * 4.5;
          p.angVel.y += (Math.random() - 0.5) * 4.5;
          emitBurst(p.pos, color, 8, 4.0);
        }
      }
    }

    // 2. Simultaneous two-hand transform: Move (midpoint) + Rotate (angle/depth) + Zoom (span)
    const twoState = twoHandStateRef.current;
    const targetTwoHandObj =
      selectedId && physicsRef.current[selectedId] ? physicsRef.current[selectedId] : null;
    const leftHand = hands.find((h) => h.handedness === 'Left');
    const rightHand = hands.find((h) => h.handedness === 'Right');
    const isTwoHandTransforming = Boolean(
      twoHand && twoHand.both_pinching && targetTwoHandObj && leftHand && rightHand
    );

    if (dualTetherLeftRef.current) dualTetherLeftRef.current.visible = isTwoHandTransforming;
    if (dualTetherRightRef.current) dualTetherRightRef.current.visible = isTwoHandTransforming;

    if (isTwoHandTransforming) {
      if (!twoState.active) {
        twoState.active = true;
        twoState.prevDist = twoHand.distance;
        twoState.prevAngle = twoHand.angle;
        twoState.prevDepthDiff = twoHand.depth_diff || 0;
        grabStateRef.current.objectId = null;
        grabStateRef.current.handedness = null;
        onToast && onToast('2-Hand Move · Rotate · Zoom', '#fbbf24');
        emitBurst(targetTwoHandObj.pos, '#fbbf24', 22, 4.4, true, 3.0);
      }

      normalizedToWorld(twoHand.midpoint, midpointVec);
      targetTwoHandObj.pos.lerp(midpointVec, 1 - Math.exp(-dt * 18));
      targetTwoHandObj.vel.set(0, 0, 0);

      const dDist = twoHand.distance - twoState.prevDist;
      if (Math.abs(dDist) > 0.001) {
        targetTwoHandObj.scale = THREE.MathUtils.clamp(
          targetTwoHandObj.scale + dDist * 2.9,
          0.45,
          2.65
        );
      }

      let dAngle = twoHand.angle - twoState.prevAngle;
      if (dAngle > Math.PI) dAngle -= Math.PI * 2;
      if (dAngle < -Math.PI) dAngle += Math.PI * 2;
      if (Math.abs(dAngle) < 0.8) {
        targetTwoHandObj.rot.z -= dAngle * 1.85;
      }

      const dDepth = (twoHand.depth_diff || 0) - twoState.prevDepthDiff;
      if (Math.abs(dDepth) < 0.5) {
        targetTwoHandObj.rot.y += dDepth * 5.2;
      }
      targetTwoHandObj.angVel.set(0, 0, 0);

      // Update dual glowing magnetic tethers linking both palms to the transformed object
      normalizedToWorld(leftHand.cursor || leftHand.palm_center, leftVec);
      normalizedToWorld(rightHand.cursor || rightHand.palm_center, rightVec);
      if (dualTetherLeftRef.current) {
        const attr = dualLeftGeo.attributes.position;
        attr.setXYZ(0, leftVec.x, leftVec.y, leftVec.z);
        attr.setXYZ(1, targetTwoHandObj.pos.x, targetTwoHandObj.pos.y, targetTwoHandObj.pos.z);
        attr.needsUpdate = true;
      }
      if (dualTetherRightRef.current) {
        const attr = dualRightGeo.attributes.position;
        attr.setXYZ(0, rightVec.x, rightVec.y, rightVec.z);
        attr.setXYZ(1, targetTwoHandObj.pos.x, targetTwoHandObj.pos.y, targetTwoHandObj.pos.z);
        attr.needsUpdate = true;
      }

      twoState.prevDist = twoHand.distance;
      twoState.prevAngle = twoHand.angle;
      twoState.prevDepthDiff = twoHand.depth_diff || 0;
    } else if (twoState.active) {
      twoState.active = false;
      twoState.prevDist = null;
      twoState.prevAngle = null;
      twoState.prevDepthDiff = null;
    }

    // 3. Evaluate single-hand interactions (independent Left & Right)
    const grab = grabStateRef.current;
    hoveredIdRef.current = null;

    let grabHand = null;
    if (grab.objectId !== null) {
      grabHand = hands.find((h) => h.handedness === grab.handedness) || null;
      if (!grabHand || !grabHand.is_pinching) {
        const thrown = physicsRef.current[grab.objectId];
        if (thrown) {
          thrown.vel.copy(grab.lastPalmVel).multiplyScalar(1.15);
          if (thrown.vel.length() > 1.8) {
            emitBurst(thrown.pos, '#fbbf24', 24, 5.2, true, 2.2);
            onToast && onToast('Object Thrown!', '#fbbf24');
          }
        }
        grab.objectId = null;
        grab.handedness = null;
      }
    }

    for (const hand of hands) {
      normalizedToWorld(hand.cursor || hand.palm_center, cursorVec);
      const gesture = hand.static_gesture || hand.gesture || 'none';

      let nearestId = null;
      let nearestDist = Infinity;
      for (const obj of objects) {
        const p = physicsRef.current[obj.id];
        if (!p) continue;
        const d = p.pos.distanceTo(cursorVec);
        if (d < nearestDist) {
          nearestDist = d;
          nearestId = obj.id;
        }
      }

      if (nearestId && nearestDist < 1.95) {
        hoveredIdRef.current = nearestId;
      }

      if (
        hand.is_pinching &&
        grab.objectId === null &&
        !isTwoHandTransforming &&
        nearestId &&
        nearestDist < 2.3
      ) {
        const p = physicsRef.current[nearestId];
        grab.objectId = nearestId;
        grab.handedness = hand.handedness;
        grab.grabOffset.subVectors(p.pos, cursorVec).clampLength(0, 0.35);
        grab.lastPalmVel.set(0, 0, 0);
        grab.trailTimer = 0;
        onSelectObject && onSelectObject(nearestId);
        emitBurst(p.pos, '#fbbf24', 18, 3.8, true, 2.0);
      }

      if (gesture === 'pointing' && nearestId && nearestDist < 2.4 && nearestId !== selectedId) {
        onSelectObject && onSelectObject(nearestId);
        emitBurst(physicsRef.current[nearestId].pos, '#34d399', 16, 3.6, true, 2.1);
      }

      if (gesture === 'fist' && grab.objectId === null && !isTwoHandTransforming) {
        for (const obj of objects) {
          const p = physicsRef.current[obj.id];
          if (!p) continue;
          tempVec.subVectors(cursorVec, p.pos);
          const dist = Math.max(0.5, tempVec.length());
          if (dist < 4.6) {
            tempVec.normalize();
            p.vel.addScaledVector(tempVec, (11.8 / dist) * dt);
          }
        }
      }

      if (gesture === 'open_palm' && grab.objectId === null && !isTwoHandTransforming) {
        for (const obj of objects) {
          const p = physicsRef.current[obj.id];
          if (!p) continue;
          tempVec.subVectors(p.pos, cursorVec);
          const dist = tempVec.length();
          if (dist > 0.01 && dist < 2.2) {
            tempVec.normalize();
            p.vel.addScaledVector(tempVec, (8.2 / Math.max(0.5, dist)) * dt);
          }
        }
      }

      if (gesture === 'peace' && selectedId && physicsRef.current[selectedId]) {
        const p = physicsRef.current[selectedId];
        const roll = hand.rotation_z || 0;
        p.angVel.y = THREE.MathUtils.lerp(p.angVel.y, 4.3 + roll * 3.0, 0.2);
        p.angVel.x = THREE.MathUtils.lerp(p.angVel.x, roll * 2.2, 0.2);
      }

      if (gesture === 'thumbs_up' && now - lastThumbsUpRef.current > 1600) {
        lastThumbsUpRef.current = now;
        onToast && onToast('Thumbs Up! Pulse Wave', '#34d399');
        emitBurst(new THREE.Vector3(0, 2.2, 0), '#34d399', 18, 5.2, true, 6.2);
        for (const obj of objects) {
          const p = physicsRef.current[obj.id];
          if (!p) continue;
          p.vel.y += 4.3 + Math.random() * 1.5;
          p.angVel.y += 3.0;
          emitBurst(p.pos, p.color, 14, 4.8);
        }
      }
    }

    // 4. Integrate object physics, collisions & arena bounds
    const showTether = Boolean(
      !isTwoHandTransforming && grab.objectId && grabHand && physicsRef.current[grab.objectId]
    );
    if (tetherLineRef.current) {
      tetherLineRef.current.visible = showTether;
    }

    for (const obj of objects) {
      const p = physicsRef.current[obj.id];
      const group = groupRefs.current[obj.id];
      if (!p || !group) continue;

      // Smooth materialize animation on spawn
      p.appear = Math.min(1, p.appear + dt * 3.8);
      const appearEase = 1 - Math.pow(1 - p.appear, 3);

      const isGrabbed = !isTwoHandTransforming && grab.objectId === obj.id && grabHand;
      if (isGrabbed) {
        normalizedToWorld(grabHand.cursor || grabHand.palm_center, cursorVec);
        const target = tempVec.copy(cursorVec).add(grab.grabOffset);
        const prevPos = p.pos.clone();
        p.pos.lerp(target, 1 - Math.exp(-dt * 24));

        const frameVel = p.pos.clone().sub(prevPos).divideScalar(Math.max(dt, 0.008));
        const palmVel = velocityToWorld(grabHand.velocity);
        grab.lastPalmVel.lerp(palmVel.multiplyScalar(0.55).addScaledVector(frameVel, 0.45), 0.35);
        p.vel.copy(grab.lastPalmVel);

        grab.trailTimer += dt;
        if (grab.trailTimer > 0.075 && grab.lastPalmVel.length() > 1.8) {
          grab.trailTimer = 0;
          emitBurst(p.pos, '#fbbf24', 3, 1.5);
        }

        if (tetherLineRef.current) {
          const attr = tetherGeo.attributes.position;
          attr.setXYZ(0, cursorVec.x, cursorVec.y, cursorVec.z);
          attr.setXYZ(1, p.pos.x, p.pos.y, p.pos.z);
          attr.needsUpdate = true;
        }
      } else if (isTwoHandTransforming && obj.id === selectedId) {
        // Driven directly by two-hand midpoint/span/angle
      } else {
        if (gravityEnabled) {
          p.vel.y -= 9.2 * dt;
        } else {
          const targetHoverY = 2.45 + Math.sin(t * 1.15 + p.floatOffset) * 0.34;
          p.vel.y += (targetHoverY - p.pos.y) * 0.85 * dt;
        }

        const drag = Math.pow(gravityEnabled ? 0.84 : 0.42, dt);
        p.vel.x *= drag;
        p.vel.z *= drag;
        if (!gravityEnabled) p.vel.y *= Math.pow(0.5, dt);

        p.pos.addScaledVector(p.vel, dt);

        const radius = 0.58 * p.scale;
        if (p.pos.y < ARENA_BOUNDS.yMin + radius * 0.5) {
          p.pos.y = ARENA_BOUNDS.yMin + radius * 0.5;
          if (Math.abs(p.vel.y) > 2.2) {
            emitBurst(p.pos, p.color, 8, 2.6);
          }
          p.vel.y = -p.vel.y * (gravityEnabled ? 0.62 : 0.5);
          p.vel.x *= 0.9;
          p.vel.z *= 0.9;
        }
        if (p.pos.y > ARENA_BOUNDS.yMax) {
          p.pos.y = ARENA_BOUNDS.yMax;
          p.vel.y = -Math.abs(p.vel.y) * 0.55;
        }
        if (p.pos.x < -ARENA_BOUNDS.x) {
          p.pos.x = -ARENA_BOUNDS.x;
          p.vel.x = Math.abs(p.vel.x) * 0.72;
        } else if (p.pos.x > ARENA_BOUNDS.x) {
          p.pos.x = ARENA_BOUNDS.x;
          p.vel.x = -Math.abs(p.vel.x) * 0.72;
        }
        if (p.pos.z < -ARENA_BOUNDS.z) {
          p.pos.z = -ARENA_BOUNDS.z;
          p.vel.z = Math.abs(p.vel.z) * 0.72;
        } else if (p.pos.z > ARENA_BOUNDS.z) {
          p.pos.z = ARENA_BOUNDS.z;
          p.vel.z = -Math.abs(p.vel.z) * 0.72;
        }
      }

      // Soft object-to-object separation
      for (const other of objects) {
        if (other.id <= obj.id) continue;
        const q = physicsRef.current[other.id];
        if (!q) continue;
        tempVec.subVectors(q.pos, p.pos);
        const dist = tempVec.length();
        const minDist = 0.68 * (p.scale + q.scale);
        if (dist > 0.001 && dist < minDist) {
          const push = (minDist - dist) * 0.5;
          tempVec.normalize();
          p.pos.addScaledVector(tempVec, -push * 0.5);
          q.pos.addScaledVector(tempVec, push * 0.5);
          const relSpeed = tempVec.dot(p.vel) - tempVec.dot(q.vel);
          if (relSpeed > 0) {
            const imp = relSpeed * 0.65;
            p.vel.addScaledVector(tempVec, -imp);
            q.vel.addScaledVector(tempVec, imp);
          }
        }
      }

      if (!(isTwoHandTransforming && obj.id === selectedId)) {
        p.rot.x += p.angVel.x * dt;
        p.rot.y += p.angVel.y * dt;
        p.rot.z += p.angVel.z * dt;
        const idleSpin = 0.3;
        p.angVel.x = THREE.MathUtils.lerp(p.angVel.x, idleSpin * 0.45, dt * 1.4);
        p.angVel.y = THREE.MathUtils.lerp(p.angVel.y, idleSpin, dt * 1.4);
        p.angVel.z = THREE.MathUtils.lerp(p.angVel.z, 0.08, dt * 1.4);
      }

      group.position.copy(p.pos);
      group.rotation.copy(p.rot);
      const isSelected = obj.id === selectedId;
      const isHovered = obj.id === hoveredIdRef.current;
      const pulse = isGrabbed || (isTwoHandTransforming && isSelected)
        ? 1.1
        : isSelected
          ? 1.04 + Math.sin(t * 4) * 0.025
          : isHovered
            ? 1.06
            : 1.0;
      group.scale.setScalar(p.scale * pulse * appearEase);

      const halo = haloRefs.current[obj.id];
      if (halo) {
        halo.visible = isSelected || isHovered || isGrabbed;
        if (halo.visible) {
          halo.position.copy(p.pos);
          halo.rotation.x = Math.PI / 2 + Math.sin(t * 1.5 + p.floatOffset) * 0.25;
          halo.rotation.z = t * 1.8;
          halo.scale.setScalar(p.scale * appearEase * (isGrabbed || (isTwoHandTransforming && isSelected) ? 1.28 : 1.14));
          halo.material.color.set(
            isGrabbed || (isTwoHandTransforming && isSelected)
              ? '#fbbf24'
              : isSelected
                ? '#34d399'
                : '#22d3ee'
          );
        }
      }
    }

    // 5. Throttled live telemetry sync to the Selected Object Inspector HUD
    if (selectedId && onInspectorUpdate && now - lastInspectorSyncRef.current > 100) {
      lastInspectorSyncRef.current = now;
      const p = physicsRef.current[selectedId];
      if (p) {
        onInspectorUpdate({
          position: [p.pos.x, p.pos.y, p.pos.z],
          speed: p.vel.length(),
          scale: p.scale,
        });
      }
    }
  });

  return (
    <group>
      {objects.map((obj) => {
        const isSelected = obj.id === selectedId;
        const showWireframe = WIREFRAME_SHAPES.has(obj.shape);
        return (
          <React.Fragment key={obj.id}>
            <group
              ref={(el) => {
                groupRefs.current[obj.id] = el;
              }}
              position={obj.position}
              onClick={(e) => {
                e.stopPropagation();
                onSelectObject && onSelectObject(obj.id);
                const p = physicsRef.current[obj.id];
                if (p) emitBurst(p.pos, obj.color, 18, 4.0, true, 2.2);
              }}
            >
              <mesh castShadow receiveShadow>
                <ObjectGeometry shape={obj.shape} />
                <meshPhysicalMaterial
                  color={obj.color}
                  emissive={obj.color}
                  emissiveIntensity={isSelected ? 0.62 : 0.28}
                  metalness={0.62}
                  roughness={0.16}
                  clearcoat={0.95}
                  clearcoatRoughness={0.1}
                  reflectivity={0.95}
                />
              </mesh>

              {/* Subtle glowing holographic wireframe shell for faceted shapes */}
              {showWireframe && (
                <mesh scale={1.08}>
                  <ObjectGeometry shape={obj.shape} />
                  <meshBasicMaterial
                    color={obj.color}
                    wireframe
                    transparent
                    opacity={isSelected ? 0.45 : 0.2}
                    blending={THREE.AdditiveBlending}
                    depthWrite={false}
                  />
                </mesh>
              )}

              {/* Thin neon orbital accent ring around spheres */}
              {obj.shape === 'sphere' && (
                <mesh rotation={[Math.PI / 2.6, 0.2, 0]}>
                  <torusGeometry args={[0.76, 0.022, 10, 48]} />
                  <meshBasicMaterial
                    color={obj.color}
                    transparent
                    opacity={0.78}
                    blending={THREE.AdditiveBlending}
                  />
                </mesh>
              )}
            </group>

            {/* Selection / hover orbital halo */}
            <mesh
              ref={(el) => {
                haloRefs.current[obj.id] = el;
              }}
              visible={false}
            >
              <torusGeometry args={[0.92, 0.028, 10, 48]} />
              <meshBasicMaterial
                color="#34d399"
                transparent
                opacity={0.88}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
          </React.Fragment>
        );
      })}

      {/* Golden magnetic tether line while single-hand pinching an object */}
      <line ref={tetherLineRef} geometry={tetherGeo} visible={false}>
        <lineBasicMaterial color="#fbbf24" transparent opacity={0.95} />
      </line>

      {/* Dual glowing magnetic tethers during simultaneous two-hand move/rotate/zoom */}
      <line ref={dualTetherLeftRef} geometry={dualLeftGeo} visible={false}>
        <lineBasicMaterial color="#e879f9" transparent opacity={0.95} />
      </line>
      <line ref={dualTetherRightRef} geometry={dualRightGeo} visible={false}>
        <lineBasicMaterial color="#22d3ee" transparent opacity={0.95} />
      </line>
    </group>
  );
}
