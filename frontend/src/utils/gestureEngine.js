import * as THREE from 'three';

/**
 * Standard MediaPipe 21-point skeleton topology matching Python backend config.py.
 */
export const HAND_CONNECTIONS = [
  [0, 1], [0, 5], [5, 9], [9, 13], [13, 17], [0, 17],
  [1, 2], [2, 3], [3, 4],
  [5, 6], [6, 7], [7, 8],
  [9, 10], [10, 11], [11, 12],
  [13, 14], [14, 15], [15, 16],
  [17, 18], [18, 19], [19, 20],
];

export const FINGERTIPS = new Set([4, 8, 12, 16, 20]);

export const ARENA_BOUNDS = {
  x: 6.2,
  yMin: 0.55,
  yMax: 5.4,
  z: 4.5,
};

export const NEON_PALETTE = [
  '#22d3ee', // Cyan
  '#e879f9', // Magenta
  '#a78bfa', // Violet
  '#34d399', // Emerald
  '#fbbf24', // Amber
  '#38bdf8', // Sky
  '#fb7185', // Coral
];

export const GESTURE_META = {
  none: { label: 'Neutral', action: 'Hover', color: '#94a3b8' },
  open_palm: { label: 'Open Palm', action: 'Push / Release', color: '#22d3ee' },
  fist: { label: 'Fist', action: 'Gravity Pull', color: '#fb7185' },
  pinch: { label: 'Pinch', action: 'Grab & Throw', color: '#fbbf24' },
  pointing: { label: 'Pointing', action: 'Laser Select', color: '#34d399' },
  peace: { label: 'Peace Sign', action: 'Rotate Object', color: '#a78bfa' },
  thumbs_up: { label: 'Thumbs Up', action: 'Pulse & Levitate', color: '#34d399' },
  swipe_left: { label: 'Swipe Left', action: 'Impulse Left', color: '#e879f9' },
  swipe_right: { label: 'Swipe Right', action: 'Impulse Right', color: '#22d3ee' },
  swipe_up: { label: 'Swipe Up', action: 'Launch Up', color: '#34d399' },
  swipe_down: { label: 'Swipe Down', action: 'Slam Down', color: '#fbbf24' },
};

/**
 * Converts normalized webcam coordinates (x:[0..1], y:[0..1], z:relative depth)
 * into ergonomic 3D arena world coordinates.
 */
export function normalizedToWorld(point, out = new THREE.Vector3()) {
  const nx = (point?.x ?? 0.5) - 0.5;
  const ny = 0.5 - (point?.y ?? 0.5);
  const nz = -(point?.z ?? 0);

  out.set(
    THREE.MathUtils.clamp(nx * 11.2, -ARENA_BOUNDS.x, ARENA_BOUNDS.x),
    THREE.MathUtils.clamp(2.5 + ny * 6.0, ARENA_BOUNDS.yMin, ARENA_BOUNDS.yMax),
    THREE.MathUtils.clamp(nz * 14.0 + 0.2, -ARENA_BOUNDS.z, ARENA_BOUNDS.z)
  );
  return out;
}

/**
 * Maps a single landmark around a hand anchor into a cohesive 3D articulated hand skeleton.
 */
export function landmarkToWorld(lm, anchorNorm, palmScale = 0.14, out = new THREE.Vector3()) {
  const anchorWorld = normalizedToWorld(anchorNorm, out);
  const ax = anchorWorld.x;
  const ay = anchorWorld.y;
  const az = anchorWorld.z;

  const scaleFactor = 11.0 / THREE.MathUtils.clamp(palmScale / 0.15, 0.75, 1.55);
  const dx = (lm.x - anchorNorm.x) * scaleFactor * 0.72;
  const dy = -(lm.y - anchorNorm.y) * scaleFactor * 0.72;
  const dz = -(lm.z - anchorNorm.z) * scaleFactor * 0.9;

  return out.set(ax + dx, ay + dy, az + dz);
}

/**
 * Converts normalized backend palm velocity (screen units / s) into 3D throw velocity.
 */
export function velocityToWorld(vel) {
  return new THREE.Vector3(
    THREE.MathUtils.clamp((vel?.x ?? 0) * 11.5, -18, 18),
    THREE.MathUtils.clamp(-(vel?.y ?? 0) * 9.5, -16, 16),
    THREE.MathUtils.clamp(-(vel?.z ?? 0) * 12.0, -14, 14)
  );
}

/**
 * Default curated futuristic constellation of interactive 3D objects.
 */
export function createInitialObjects() {
  return [
    {
      id: 'cube-quantum',
      name: 'Quantum Cube',
      shape: 'cube',
      position: [-2.6, 2.2, 0.3],
      velocity: [0, 0, 0],
      rotation: [0.3, 0.5, 0],
      scale: 1.0,
      color: '#22d3ee',
      floatOffset: 0.2,
    },
    {
      id: 'sphere-plasma',
      name: 'Plasma Core',
      shape: 'sphere',
      position: [0.0, 2.8, -0.4],
      velocity: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: 1.05,
      color: '#e879f9',
      floatOffset: 1.4,
    },
    {
      id: 'ring-gyro',
      name: 'Gyro Torus',
      shape: 'ring',
      position: [2.7, 2.35, 0.2],
      velocity: [0, 0, 0],
      rotation: [0.6, -0.3, 0.2],
      scale: 1.05,
      color: '#a78bfa',
      floatOffset: 2.3,
    },
    {
      id: 'crystal-prism',
      name: 'Prism Crystal',
      shape: 'octahedron',
      position: [-1.45, 3.65, -1.5],
      velocity: [0, 0, 0],
      rotation: [0.1, 0.4, 0],
      scale: 0.95,
      color: '#34d399',
      floatOffset: 3.1,
    },
    {
      id: 'knot-hyper',
      name: 'Hyper Knot',
      shape: 'knot',
      position: [1.55, 3.55, -1.6],
      velocity: [0, 0, 0],
      rotation: [0.4, 0.2, 0],
      scale: 0.85,
      color: '#fbbf24',
      floatOffset: 4.2,
    },
    {
      id: 'ico-nexus',
      name: 'Nexus Poly',
      shape: 'icosahedron',
      position: [-3.9, 1.85, -1.2],
      velocity: [0, 0, 0],
      rotation: [0.2, 0.8, 0.1],
      scale: 0.9,
      color: '#38bdf8',
      floatOffset: 5.0,
    },
    {
      id: 'capsule-flux',
      name: 'Flux Cell',
      shape: 'capsule',
      position: [3.9, 1.9, -1.1],
      velocity: [0, 0, 0],
      rotation: [0.3, 0, 0.45],
      scale: 0.9,
      color: '#fb7185',
      floatOffset: 0.8,
    },
    {
      id: 'dodeca-astral',
      name: 'Astral Core',
      shape: 'dodecahedron',
      position: [0.0, 4.35, -2.35],
      velocity: [0, 0, 0],
      rotation: [0.25, 0.6, 0.15],
      scale: 0.88,
      color: '#c084fc',
      floatOffset: 2.8,
    },
    {
      id: 'cone-beacon',
      name: 'Pulse Beacon',
      shape: 'cone',
      position: [3.35, 3.7, -2.15],
      velocity: [0, 0, 0],
      rotation: [0.15, 0.3, -0.2],
      scale: 0.86,
      color: '#22d3ee',
      floatOffset: 3.9,
    },
  ];
}

let spawnCounter = 1;
export function createSpawnedObject(shape) {
  const idx = spawnCounter++;
  const color = NEON_PALETTE[idx % NEON_PALETTE.length];
  const labels = {
    cube: 'Neon Cube',
    sphere: 'Energy Orb',
    ring: 'Holo Ring',
    octahedron: 'Cyber Crystal',
    icosahedron: 'Pulse Poly',
    dodecahedron: 'Astral Core',
    cone: 'Pulse Beacon',
    knot: 'Torus Knot',
    capsule: 'Flux Pod',
  };
  return {
    id: `${shape}-spawn-${Date.now()}-${idx}`,
    name: `${labels[shape] || 'Object'} #${idx}`,
    shape,
    position: [(Math.random() - 0.5) * 4.4, 3.8 + Math.random() * 0.9, (Math.random() - 0.5) * 2.2],
    velocity: [(Math.random() - 0.5) * 1.6, 1.2, (Math.random() - 0.5) * 1.2],
    rotation: [Math.random(), Math.random(), 0],
    scale: 0.88 + Math.random() * 0.28,
    color,
    floatOffset: Math.random() * Math.PI * 2,
  };
}
