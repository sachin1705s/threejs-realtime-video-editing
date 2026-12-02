// Courier: carry parcels to each stop before the clock runs out. Game state lives outside
// React; the render loop mutates it each frame and the HUD subscribes to coarse changes.
import {
  BUILDING_BOXES, CARS, EXTENT, LANDMARK, ROAD, ROADS, START, STOPS, type Vec2,
} from "./world";

export const TIME_START = 90;
export const TIME_BONUS = 15;

export interface CityState {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  moving: boolean;
  frozen: boolean;
  autopilot: boolean;
  time: number; // animation clock
  timeLeft: number;
  delivered: number;
  stop: number; // index into STOPS of the current target
  over: boolean;
  carPos: Vec2[];
  carYaw: number[];
  path: Vec2[]; // autopilot waypoints
  flash: number; // seconds since last delivery (for the HUD toast)
}

const keys = new Set<string>();
let dragYaw = 0;
const listeners = new Set<() => void>();

const carAlong = CARS.map((c) => c.offset);

function fresh(): CityState {
  return {
    x: START.pos[0],
    z: START.pos[1],
    yaw: START.yaw,
    speed: 0,
    moving: false,
    frozen: true,
    autopilot: false,
    time: 0,
    timeLeft: TIME_START,
    delivered: 0,
    stop: 0,
    over: false,
    carPos: CARS.map(() => [0, 0]),
    carYaw: CARS.map(() => 0),
    path: [],
    flash: 99,
  };
}

export const city: CityState = fresh();

export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit() {
  for (const fn of listeners) fn();
}

export function resetCity(opts: { frozen?: boolean; autopilot?: boolean } = {}) {
  CARS.forEach((c, i) => (carAlong[i] = c.offset));
  Object.assign(city, fresh(), {
    frozen: opts.frozen ?? true,
    autopilot: opts.autopilot ?? city.autopilot,
  });
  placeCars(0);
  emit();
}
export function setFrozen(f: boolean) {
  city.frozen = f;
  emit();
}
export function setAutopilot(on: boolean) {
  city.autopilot = on;
  city.path = [];
  emit();
}
export function pressKey(k: string, down: boolean) {
  if (down) keys.add(k.toLowerCase());
  else keys.delete(k.toLowerCase());
}
export function releaseAll() {
  keys.clear();
  dragYaw = 0;
}
export function addDragYaw(dx: number) {
  dragYaw += dx;
}

export function hudSnapshot() {
  return `${city.delivered}|${Math.ceil(city.timeLeft)}|${city.stop}|${city.over}|${city.autopilot}|${city.frozen}|${city.flash < 1.6}`;
}

/** Angle from the hero's facing to the current target, for the HUD compass (radians, 0 = ahead). */
export function targetBearing() {
  const t = STOPS[city.stop % STOPS.length].side;
  const want = Math.atan2(t[0] - city.x, t[1] - city.z);
  return wrap(want - city.yaw);
}
export function targetDistance() {
  const t = STOPS[city.stop % STOPS.length].side;
  return Math.hypot(t[0] - city.x, t[1] - city.z);
}

function wrap(a: number) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

const R = 0.5;
function blocked(x: number, z: number) {
  if (Math.abs(x) > EXTENT + 12 || z > EXTENT + 12 || z < -EXTENT - 12) return true;
  const lm = LANDMARK;
  if (Math.abs(x - lm.pos[0]) < lm.w / 2 + R && Math.abs(z - lm.pos[1]) < lm.d / 2 + R) return true;
  for (const b of BUILDING_BOXES) {
    if (x > b.minX - R && x < b.maxX + R && z > b.minZ - R && z < b.maxZ + R) return true;
  }
  return false;
}

function placeCars(dt: number) {
  CARS.forEach((c, i) => {
    // Brake for the hero when they are in this car's lane just ahead.
    const laneOff = c.lane * 2.5;
    const dir = c.lane; // lane +1 drives +, lane -1 drives −
    const along = carAlong[i];
    const px = c.axis === "x" ? city.x : city.z;
    const pl = c.axis === "x" ? city.z : city.x;
    const ahead = (px - along) * dir;
    const inLane = Math.abs(pl - (c.line + laneOff)) < 2.2;
    const brake = inLane && ahead > 0 && ahead < 9;
    if (!brake) carAlong[i] = along + dir * c.speed * dt;
    const span = EXTENT + 20;
    if (carAlong[i] > span) carAlong[i] -= span * 2;
    if (carAlong[i] < -span) carAlong[i] += span * 2;
    city.carPos[i] = c.axis === "x" ? [carAlong[i], c.line + laneOff] : [c.line + laneOff, carAlong[i]];
    city.carYaw[i] = c.axis === "x" ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : dir > 0 ? 0 : Math.PI;
  });
}

// Autopilot navigation: every stop lies on a road centre line, so a route is at most
// three straight legs along the road grid.
function nearestRoad(v: number) {
  return ROADS.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
}
function onLine(p: Vec2): { axis: "x" | "z"; value: number } {
  const rx = nearestRoad(p[0]);
  const rz = nearestRoad(p[1]);
  return Math.abs(p[0] - rx) <= Math.abs(p[1] - rz) ? { axis: "x", value: rx } : { axis: "z", value: rz };
}
function planRoute(from: Vec2, to: Vec2): Vec2[] {
  const a = onLine(from);
  const b = onLine(to);
  const start: Vec2 = a.axis === "x" ? [a.value, from[1]] : [from[0], a.value];
  const pts: Vec2[] = [start];
  if (a.axis === b.axis && a.value === b.value) {
    // same road
  } else if (a.axis !== b.axis) {
    pts.push(a.axis === "x" ? [a.value, b.value] : [b.value, a.value]);
  } else if (a.axis === "x") {
    const cross = nearestRoad((from[1] + to[1]) / 2);
    pts.push([a.value, cross], [b.value, cross]);
  } else {
    const cross = nearestRoad((from[0] + to[0]) / 2);
    pts.push([cross, a.value], [cross, b.value]);
  }
  pts.push(to);
  return pts;
}

const RUN = 7;
const SPRINT = 11;
const TURN = 2.3;

export function step(dt: number) {
  city.time += dt;
  city.flash += dt;
  placeCars(city.frozen ? 0 : dt);
  if (city.frozen || city.over) {
    city.speed = 0;
    city.moving = false;
    return;
  }

  const before = Math.ceil(city.timeLeft);
  city.timeLeft = Math.max(0, city.timeLeft - dt);
  if (city.timeLeft <= 0) {
    city.over = true;
    emit();
    return;
  }

  let forward = 0;
  let turn = 0;
  let target = RUN;

  if (city.autopilot) {
    if (!city.path.length) city.path = planRoute([city.x, city.z], STOPS[city.stop % STOPS.length].pos).slice(1);
    const wp = city.path[0];
    const dx = wp[0] - city.x;
    const dz = wp[1] - city.z;
    if (Math.hypot(dx, dz) < 1.8) city.path.shift();
    const diff = wrap(Math.atan2(dx, dz) - city.yaw);
    turn = Math.max(-1, Math.min(1, diff * 2.4));
    forward = Math.abs(diff) > 1.1 ? 0.35 : 1;
    target = 8.5;
  } else {
    if (keys.has("w") || keys.has("arrowup")) forward += 1;
    if (keys.has("s") || keys.has("arrowdown")) forward -= 0.6;
    if (keys.has("a") || keys.has("arrowleft")) turn += 1;
    if (keys.has("d") || keys.has("arrowright")) turn -= 1;
    if (keys.has("shift")) target = SPRINT;
  }

  city.yaw = wrap(city.yaw + turn * TURN * dt + dragYaw * 0.0035);
  dragYaw = 0;
  city.speed += (forward * target - city.speed) * Math.min(1, dt * 6);
  const nx = city.x + Math.sin(city.yaw) * city.speed * dt;
  const nz = city.z + Math.cos(city.yaw) * city.speed * dt;
  if (!blocked(nx, nz)) {
    city.x = nx;
    city.z = nz;
  } else if (!blocked(nx, city.z)) city.x = nx;
  else if (!blocked(city.x, nz)) city.z = nz;
  else city.speed = 0;
  city.moving = Math.abs(city.speed) > 0.3;

  // Delivery: reach the stop (road point or its beacon).
  const s = STOPS[city.stop % STOPS.length];
  const near = Math.min(Math.hypot(city.x - s.pos[0], city.z - s.pos[1]), Math.hypot(city.x - s.side[0], city.z - s.side[1]));
  if (near < 3.2) {
    city.delivered += 1;
    city.stop = (city.stop + 1) % STOPS.length;
    city.timeLeft += TIME_BONUS;
    city.path = [];
    city.flash = 0;
    emit();
    return;
  }
  if (Math.ceil(city.timeLeft) !== before || (city.flash > 1.6 && city.flash - dt <= 1.6)) emit();
}

export const roadHalf = ROAD / 2;
