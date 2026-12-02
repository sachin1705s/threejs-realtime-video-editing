// Deterministic blockout city: a 6 × 6 grid of blocks separated by roads, with a giant
// landmark tower at the end of the main avenue. Every element is a flat-coloured primitive
// with a distinct silhouette: the AI renderer supplies materials, light and detail.

export type Vec2 = [number, number]; // [x, z]

export const CELL = 34; // block pitch
export const ROAD = 10; // asphalt width
export const WALK = 2.5; // sidewalk width
export const ROADS = [-102, -68, -34, 0, 34, 68, 102]; // road centre lines (both axes)
export const BLOCK_CENTERS = [-85, -51, -17, 17, 51, 85];
export const EXTENT = 102;

export const START: { pos: Vec2; yaw: number } = { pos: [0, 92], yaw: Math.PI };
export const LANDMARK = { pos: [0, -132] as Vec2, w: 22, d: 22, h: 95 };

export const COLORS = {
  ground: "#6f7a5a",
  asphalt: "#3b3e45",
  sidewalk: "#b9b4a8",
  line: "#f2c94c",
  crosswalk: "#eeeeee",
  park: "#5f9e4a",
  water: "#3f8fd8",
  trunk: "#6b4426",
  canopy: "#3f8f3a",
  lampPost: "#2b2d33",
  lampGlow: "#ffe08a",
  player: "#ff7a1a",
  pack: "#7a3b12",
  parcel: "#e0a458",
  beacon: "#2ee6a8",
  sky: "#9fc8ec",
  landmark: "#7f93ad",
  landmarkCrown: "#d9e6f2",
};

const BUILDING_COLORS = [
  "#c9c2b4", "#a7aeb8", "#d8cbb0", "#8fa3b3", "#b56b55", "#c4a27c", "#9fb7a8", "#e0d6c2", "#7d8a99", "#cf8f6a",
];
const ROOF_COLORS = ["#5b5f66", "#6d6458", "#4a5560"];

export interface Building {
  pos: Vec2;
  size: [number, number, number]; // w, h, d
  color: string;
  roof: string;
  bands: number; // horizontal floor bands, purely visual
}

export interface Car {
  axis: "x" | "z";
  line: number; // road centre the car drives along
  lane: 1 | -1; // which side of the centre line
  offset: number; // start position along the road
  speed: number;
  color: string;
  kind: "car" | "bus" | "taxi";
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const PARKS = new Set(["-17,-51", "51,17", "-85,51"]);
export const PLAZA: Vec2 = [17, 17]; // fountain plaza

export const BUILDINGS: Building[] = (() => {
  const r = rng(11);
  const out: Building[] = [];
  const inner = CELL - ROAD - WALK * 2; // 19: buildable square per block
  for (const bx of BLOCK_CENTERS) {
    for (const bz of BLOCK_CENTERS) {
      const key = `${bx},${bz}`;
      if (PARKS.has(key) || (bx === PLAZA[0] && bz === PLAZA[1])) continue;
      // Split each block into 1, 2 or 4 lots.
      const split = r();
      const lots: { cx: number; cz: number; w: number; d: number }[] = [];
      if (split < 0.3) lots.push({ cx: bx, cz: bz, w: inner, d: inner });
      else if (split < 0.65) {
        const h = inner / 2 - 0.6;
        if (r() < 0.5) {
          lots.push({ cx: bx - inner / 4, cz: bz, w: h, d: inner });
          lots.push({ cx: bx + inner / 4, cz: bz, w: h, d: inner });
        } else {
          lots.push({ cx: bx, cz: bz - inner / 4, w: inner, d: h });
          lots.push({ cx: bx, cz: bz + inner / 4, w: inner, d: h });
        }
      } else {
        const h = inner / 2 - 0.6;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) lots.push({ cx: bx + (sx * inner) / 4, cz: bz + (sz * inner) / 4, w: h, d: h });
      }
      // Downtown (near the avenue and the landmark end) grows taller.
      const downtown = Math.max(0, 1 - (Math.abs(bx) + Math.max(0, bz + 40)) / 160);
      for (const l of lots) {
        const h = 7 + r() * 14 + downtown * r() * 38;
        out.push({
          pos: [l.cx, l.cz],
          size: [l.w, h, l.d],
          color: BUILDING_COLORS[Math.floor(r() * BUILDING_COLORS.length)],
          roof: ROOF_COLORS[Math.floor(r() * ROOF_COLORS.length)],
          bands: Math.max(2, Math.floor(h / 3.2)),
        });
      }
    }
  }
  return out;
})();

export const TREES: Vec2[] = (() => {
  const r = rng(5);
  const out: Vec2[] = [];
  for (const key of PARKS) {
    const [bx, bz] = key.split(",").map(Number);
    for (let i = 0; i < 9; i++) out.push([bx + (r() - 0.5) * 16, bz + (r() - 0.5) * 16]);
  }
  // Street trees along the main avenue's sidewalks.
  for (const z of [-80, -50, -20, 20, 50, 80]) {
    out.push([-ROAD / 2 - 1.3, z]);
    out.push([ROAD / 2 + 1.3, z + 6]);
  }
  return out;
})();

export const LAMPS: Vec2[] = (() => {
  const out: Vec2[] = [];
  for (const x of ROADS) {
    for (const z of BLOCK_CENTERS) {
      out.push([x + ROAD / 2 + 0.8, z - 8]);
      out.push([x - ROAD / 2 - 0.8, z + 8]);
    }
  }
  return out;
})();

export const CARS: Car[] = (() => {
  const r = rng(23);
  const palette = ["#d23b3b", "#2f6fd6", "#f2f2f2", "#222428", "#3fae5a", "#8a49c9"];
  const out: Car[] = [];
  const lines = ROADS.slice(1, -1);
  for (let i = 0; i < 26; i++) {
    const kindRoll = r();
    const kind: Car["kind"] = kindRoll < 0.12 ? "bus" : kindRoll < 0.35 ? "taxi" : "car";
    out.push({
      axis: r() < 0.5 ? "x" : "z",
      line: lines[Math.floor(r() * lines.length)],
      lane: r() < 0.5 ? 1 : -1,
      offset: (r() - 0.5) * EXTENT * 2,
      speed: kind === "bus" ? 6 : 8 + r() * 5,
      color: kind === "taxi" ? "#f5c518" : kind === "bus" ? "#e8673a" : palette[Math.floor(r() * palette.length)],
      kind,
    });
  }
  return out;
})();

// Delivery stops in order. Each sits on a road centre line next to a sidewalk; the beacon
// stands on the sidewalk beside it.
export const STOPS: { pos: Vec2; side: Vec2; name: string }[] = [
  { pos: [0, 40], side: [6.3, 40], name: "Avenue Deli" },
  { pos: [34, 0], side: [40.3, 0], name: "Fountain Plaza" },
  { pos: [51, -34], side: [51, -40.3], name: "Harbor Lofts" },
  { pos: [0, -60], side: [-6.3, -60], name: "Tower Lobby" },
  { pos: [-51, -68], side: [-51, -74.3], name: "Market Hall" },
  { pos: [-68, 17], side: [-74.3, 17], name: "Park Kiosk" },
  { pos: [-17, 68], side: [-17, 74.3], name: "Station Café" },
  { pos: [17, 34], side: [17, 40.3], name: "Corner Studio" },
];

export const BUILDING_BOXES = BUILDINGS.map((b) => ({
  minX: b.pos[0] - b.size[0] / 2,
  maxX: b.pos[0] + b.size[0] / 2,
  minZ: b.pos[1] - b.size[2] / 2,
  maxZ: b.pos[1] + b.size[2] / 2,
}));
