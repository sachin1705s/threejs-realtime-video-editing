// Game state lives outside React so the render loop can mutate it every frame without
// re-rendering. The UI subscribes to coarse changes (score, mode) through `subscribe`.
import { BOUNDS, COLLIDERS, ORBS, ROUTE, START, STREAM, BRIDGE, type Vec2 } from "./world";

export interface GameState {
  x: number;
  z: number;
  yaw: number; // radians; 0 faces +Z
  speed: number;
  moving: boolean;
  frozen: boolean; // held at the opening pose (before a world starts)
  autopilot: boolean;
  collected: boolean[];
  routeIndex: number;
  time: number;
}

const keys = new Set<string>();
let dragYaw = 0;
const listeners = new Set<() => void>();

export const game: GameState = fresh();

function fresh(): GameState {
  return {
    x: START.pos[0],
    z: START.pos[1],
    yaw: START.yaw,
    speed: 0,
    moving: false,
    frozen: true,
    autopilot: false,
    collected: ORBS.map(() => false),
    routeIndex: 1,
    time: 0,
  };
}

export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit() {
  for (const fn of listeners) fn();
}

export function resetGame(opts: { frozen?: boolean; autopilot?: boolean } = {}) {
  Object.assign(game, fresh(), {
    frozen: opts.frozen ?? true,
    autopilot: opts.autopilot ?? game.autopilot,
  });
  emit();
}

export function setFrozen(frozen: boolean) {
  game.frozen = frozen;
  emit();
}

export function setAutopilot(on: boolean) {
  game.autopilot = on;
  emit();
}

export function score() {
  return game.collected.filter(Boolean).length;
}

export function pressKey(key: string, down: boolean) {
  const k = key.toLowerCase();
  if (down) keys.add(k);
  else keys.delete(k);
}
export function releaseAll() {
  keys.clear();
  dragYaw = 0;
}
export function addDragYaw(dx: number) {
  dragYaw += dx;
}

const WALK = 5.2;
const SPRINT = 8.5;
const TURN = 2.1;

function wrap(a: number) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function blocked(x: number, z: number) {
  if (Math.abs(x) > BOUNDS || z > 30 || z < -50) return true;
  // The stream can only be crossed on the bridge.
  if (Math.abs(z - STREAM.z) < STREAM.width / 2 && Math.abs(x) > BRIDGE.width / 2) return true;
  for (const c of COLLIDERS) if (Math.hypot(x - c.pos[0], z - c.pos[1]) < c.r + 0.45) return true;
  return false;
}

export function step(dt: number) {
  game.time += dt;
  if (game.frozen) {
    game.speed = 0;
    game.moving = false;
    return;
  }

  let forward = 0;
  let turn = 0;
  let target = WALK;

  if (game.autopilot) {
    const wp: Vec2 = ROUTE[game.routeIndex];
    const dx = wp[0] - game.x;
    const dz = wp[1] - game.z;
    if (Math.hypot(dx, dz) < 1.6) {
      game.routeIndex = (game.routeIndex + 1) % ROUTE.length;
    }
    const want = Math.atan2(dx, dz);
    const diff = wrap(want - game.yaw);
    turn = Math.max(-1, Math.min(1, diff * 2.2));
    forward = Math.abs(diff) > 1.2 ? 0.4 : 1;
    target = 4.6;
  } else {
    if (keys.has("w") || keys.has("arrowup")) forward += 1;
    if (keys.has("s") || keys.has("arrowdown")) forward -= 0.6;
    if (keys.has("a") || keys.has("arrowleft")) turn += 1;
    if (keys.has("d") || keys.has("arrowright")) turn -= 1;
    if (keys.has("shift")) target = SPRINT;
  }

  game.yaw = wrap(game.yaw + turn * TURN * dt + dragYaw * 0.0035);
  dragYaw = 0;

  const want = forward * target;
  game.speed += (want - game.speed) * Math.min(1, dt * 6);
  const nx = game.x + Math.sin(game.yaw) * game.speed * dt;
  const nz = game.z + Math.cos(game.yaw) * game.speed * dt;
  if (!blocked(nx, nz)) {
    game.x = nx;
    game.z = nz;
  } else if (!blocked(nx, game.z)) {
    game.x = nx;
  } else if (!blocked(game.x, nz)) {
    game.z = nz;
  } else {
    game.speed = 0;
  }
  game.moving = Math.abs(game.speed) > 0.3;

  let changed = false;
  ORBS.forEach((o, i) => {
    if (!game.collected[i] && Math.hypot(game.x - o[0], game.z - o[1]) < 1.6) {
      game.collected[i] = true;
      changed = true;
    }
  });
  if (changed) emit();
}
