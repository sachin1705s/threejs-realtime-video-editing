// Deterministic layout of the blockout village. Everything is a primitive with its own
// flat colour: EdenLive reads silhouettes and layout from these frames and paints the
// detail from the reference image and prompt.

export type Vec2 = [number, number]; // [x, z]

export interface House {
  pos: Vec2;
  size: [number, number, number]; // w, h, d
  rot: number;
  wall: string;
  roof: string;
}

export interface Tree {
  pos: Vec2;
  scale: number;
  kind: "pine" | "round";
}

export const START: { pos: Vec2; yaw: number } = { pos: [0, 20], yaw: Math.PI }; // facing -Z

export const COLORS = {
  ground: "#7da35a",
  path: "#d8c08e",
  water: "#3f8fd8",
  bridge: "#8a5a32",
  trunk: "#6b4426",
  pine: "#2f6b3a",
  round: "#4c9a3c",
  towerWall: "#9a9aa3",
  towerRoof: "#6a3fa0",
  lampPost: "#2d2d33",
  lampGlow: "#ffe08a",
  orb: "#ffc533",
  player: "#ff7a1a",
  pack: "#7a3b12",
  hill: "#5d8a4a",
  sky: "#a9d4f5",
  rock: "#8c8576",
};

export const HOUSES: House[] = [
  { pos: [-8, 12], size: [5, 3.6, 5], rot: 0.1, wall: "#f1e6cf", roof: "#c4442e" },
  { pos: [8, 9], size: [6, 4.2, 5], rot: -0.08, wall: "#e9dcc0", roof: "#2e64c4" },
  { pos: [-9, 1], size: [6, 4.8, 6], rot: 0.05, wall: "#f4ead6", roof: "#c4442e" },
  { pos: [9, -2], size: [5, 3.4, 5], rot: -0.12, wall: "#efe2c8", roof: "#d08a2a" },
  { pos: [-8, -24], size: [5, 4, 5], rot: 0.2, wall: "#ece0c6", roof: "#2e64c4" },
  { pos: [10, -25], size: [6, 4.4, 5], rot: -0.15, wall: "#f1e6cf", roof: "#c4442e" },
];

export const TOWER = { pos: [0, -38] as Vec2, radius: 3.2, height: 15 };

// A stream crossing the path, with a bridge over it.
export const STREAM = { z: -12, width: 4.5, length: 90 };
export const BRIDGE = { z: -12, width: 4.2, length: 7 };

export const LAMPS: Vec2[] = [
  [-2.8, 14], [2.8, 6], [-2.8, -2], [2.8, -20], [-2.8, -28], [2.8, -32],
];

// Gold orbs to collect, floating over the route.
export const ORBS: Vec2[] = [
  [0, 8], [0, -21], [9, -37], [-9, -37], [12, -6], [17, 4], [7, 21],
];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function distToSegment(x: number, z: number, a: Vec2, b: Vec2) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - (a[0] + t * dx), z - (a[1] + t * dz));
}

function clearOf(x: number, z: number) {
  if (Math.abs(x) < 4.5 && z > -40 && z < 26) return false; // main path
  if (Math.abs(z - STREAM.z) < STREAM.width / 2 + 1) return false;
  for (const h of HOUSES) if (Math.hypot(x - h.pos[0], z - h.pos[1]) < 5.5) return false;
  if (Math.hypot(x - TOWER.pos[0], z - TOWER.pos[1]) < 7) return false;
  for (let i = 0; i < ROUTE.length - 1; i++) {
    if (distToSegment(x, z, ROUTE[i], ROUTE[i + 1]) < 3.2) return false;
  }
  return true;
}

// The autopilot loop: down the high street, over the bridge, a lap of the tower plaza, back
// over the bridge, then up the meadow on the east side and home. The stream can only be
// crossed on the bridge, so both crossings use it.
export const ROUTE: Vec2[] = [
  [0, 20], [0, 4], [0, -12], [0, -27], [9, -37], [0, -46], [-9, -37], [0, -27],
  [0, -12], [0, -7], [12, -6], [17, 4], [13, 15], [7, 21], [0, 20],
];

export const TREES: Tree[] = (() => {
  const r = rng(7);
  const out: Tree[] = [];
  let guard = 0;
  while (out.length < 70 && guard++ < 4000) {
    const x = (r() - 0.5) * 70;
    const z = 26 - r() * 72;
    if (!clearOf(x, z)) continue;
    if (out.some((t) => Math.hypot(t.pos[0] - x, t.pos[1] - z) < 3.2)) continue;
    out.push({ pos: [x, z], scale: 0.8 + r() * 0.7, kind: r() > 0.45 ? "pine" : "round" });
  }
  return out;
})();

export const HILLS: { pos: Vec2; r: number }[] = [
  { pos: [-45, -60], r: 22 }, { pos: [-10, -75], r: 28 }, { pos: [35, -65], r: 24 },
  { pos: [60, -20], r: 20 }, { pos: [-60, -10], r: 18 }, { pos: [55, 30], r: 18 },
  { pos: [-55, 35], r: 20 },
];

// Circles the player cannot walk through.
export const COLLIDERS: { pos: Vec2; r: number }[] = [
  ...HOUSES.map((h) => ({ pos: h.pos, r: Math.max(h.size[0], h.size[2]) * 0.62 })),
  { pos: TOWER.pos, r: TOWER.radius + 0.8 },
  ...TREES.map((t) => ({ pos: t.pos, r: 0.6 * t.scale })),
  ...LAMPS.map((p) => ({ pos: p, r: 0.3 })),
];

export const BOUNDS = 34;
