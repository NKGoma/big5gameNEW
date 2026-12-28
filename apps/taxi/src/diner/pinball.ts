/**
 * The diner's pinball machine: one ball, four bumpers, two flippers. It counts nothing and never
 * ends; a ball that rolls out comes back at the top (v2 PRD §6.1: fun, simple, not scored).
 */
export const TABLE = { w: 300, h: 330 } as const;
export const BALL_R = 7;
export const BUMPERS = [
  { x: 92, y: 112, r: 21 },
  { x: 208, y: 112, r: 21 },
  { x: 150, y: 62, r: 17 },
  { x: 150, y: 168, r: 19 },
] as const;
/** The slopes that lead to the flippers. */
const SLOPES = [
  [0, 226, 84, 280],
  [300, 226, 216, 280],
] as const;
const FLIPPER = { left: { x: 86, y: 282 }, right: { x: 214, y: 282 }, length: 50, rest: 0.42, up: -0.5, speed: 16 } as const;

export interface Pinball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Flipper angles below (+) or above (-) the horizontal. */
  left: number;
  right: number;
  /** Seconds since each bumper was hit. */
  hit: number[];
  /** Seconds until the ball comes back. */
  away: number;
}
export type Rng = () => number;

export function newPinball(rnd: Rng): Pinball {
  const p: Pinball = { x: 0, y: 0, vx: 0, vy: 0, left: FLIPPER.rest, right: FLIPPER.rest, hit: BUMPERS.map(() => 9), away: 0 };
  serve(p, rnd);
  return p;
}
function serve(p: Pinball, rnd: Rng) {
  p.x = 60 + rnd() * 180;
  p.y = 18;
  p.vx = (rnd() - 0.5) * 180;
  p.vy = 40;
  p.away = 0;
}
/** The two ends of a flipper. */
export function flipper(p: Pinball, side: "left" | "right"): [number, number, number, number] {
  const { x, y } = FLIPPER[side];
  const a = p[side];
  return [x, y, x + (side === "left" ? 1 : -1) * Math.cos(a) * FLIPPER.length, y + Math.sin(a) * FLIPPER.length];
}

function off(p: Pinball, nx: number, ny: number, depth: number, bounce: number, kick = 0) {
  p.x += nx * depth;
  p.y += ny * depth;
  const into = -(p.vx * nx + p.vy * ny);
  if (into <= 0 && kick === 0) return;
  const push = Math.max(0, into) * (1 + bounce) + kick;
  p.vx += nx * push;
  p.vy += ny * push;
}
function segment(p: Pinball, [x0, y0, x1, y1]: readonly number[], r: number, bounce: number, kick = 0) {
  const dx = x1! - x0!;
  const dy = y1! - y0!;
  const f = Math.max(0, Math.min(1, ((p.x - x0!) * dx + (p.y - y0!) * dy) / (dx * dx + dy * dy)));
  const nx = p.x - (x0! + dx * f);
  const ny = p.y - (y0! + dy * f);
  const d = Math.hypot(nx, ny);
  if (d >= r || d === 0) return;
  off(p, nx / d, ny / d, r - d, bounce, kick * (0.4 + 0.6 * f));
}

/** Returns whether a bumper was hit. */
export function stepPinball(p: Pinball, keys: { left: boolean; right: boolean }, seconds: number, rnd: Rng): boolean {
  let bumped = false;
  const n = Math.max(1, Math.ceil(seconds * 240));
  const dt = seconds / n;
  for (let i = 0; i < n; i++) {
    const moving = { left: false, right: false };
    for (const side of ["left", "right"] as const) {
      const to = keys[side] ? FLIPPER.up : FLIPPER.rest;
      const step = FLIPPER.speed * dt;
      if (Math.abs(to - p[side]) > step) {
        moving[side] = to < p[side];
        p[side] += Math.sign(to - p[side]) * step;
      } else p[side] = to;
    }
    p.hit.forEach((_, k) => (p.hit[k]! += dt));
    if (p.away > 0) {
      p.away -= dt;
      if (p.away <= 0) serve(p, rnd);
      continue;
    }
    p.vy += 430 * dt;
    const v = Math.hypot(p.vx, p.vy);
    if (v > 620) {
      p.vx *= 620 / v;
      p.vy *= 620 / v;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.x < BALL_R) off(p, 1, 0, BALL_R - p.x, 0.6);
    if (p.x > TABLE.w - BALL_R) off(p, -1, 0, p.x - TABLE.w + BALL_R, 0.6);
    if (p.y < BALL_R) off(p, 0, 1, BALL_R - p.y, 0.6);
    BUMPERS.forEach((b, k) => {
      const d = Math.hypot(p.x - b.x, p.y - b.y);
      if (d >= b.r + BALL_R || d === 0) return;
      off(p, (p.x - b.x) / d, (p.y - b.y) / d, b.r + BALL_R - d, 0.5, 130);
      p.hit[k] = 0;
      bumped = true;
    });
    for (const s of SLOPES) segment(p, s, BALL_R + 3, 0.25);
    for (const side of ["left", "right"] as const) segment(p, flipper(p, side), BALL_R + 5, 0.2, moving[side] ? 420 : 0);
    if (p.y > TABLE.h + 20) p.away = 0.7;
  }
  return bumped;
}
export const SLOPE_LINES = SLOPES;
