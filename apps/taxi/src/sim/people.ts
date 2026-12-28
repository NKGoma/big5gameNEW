import { mulberry32 } from "@little-worlds/measurement";
import { BLOCKS, onLoop, ringAround, type Loop } from "../city/geometry.ts";
import { CAR, type Car } from "./car.ts";

/**
 * People on the pavements: each walks around a block forever, one way or the other; where they are
 * depends only on the time. When the cab comes close they step aside, out of its way, and then walk
 * on. They can never be touched: whatever the cab does, a person ends each step outside its body.
 */
export interface Walker {
  id: number;
  loop: Loop;
  s0: number;
  speed: number; // signed: the direction around the block
  look: number;
  /** A dog, a balloon, a child's hand, a bag... */
  extra: "none" | "dog" | "balloon" | "bag" | "umbrella";
  /** Stepping aside: displacement from the walk. */
  ox: number;
  oy: number;
  /** 0 to 1, how startled: a little hop. */
  hop: number;
  x: number;
  y: number;
  angle: number;
}

const SPACING = 215;
export const LOOKS = 12;
const EXTRAS = ["none", "none", "none", "dog", "none", "bag", "none", "balloon", "none", "bag", "none", "umbrella"] as const;

export function makeWalkers(): Walker[] {
  const rnd = mulberry32(0x9e0);
  const out: Walker[] = [];
  for (const b of BLOCKS) {
    const loops = [ringAround(b, 108), ringAround(b, 117)];
    const n = Math.round(loops[0]!.length / SPACING);
    for (let i = 0; i < n; i++) {
      const loop = loops[i % 2]!;
      const back = i % 2 === 1;
      out.push({
        id: out.length,
        loop,
        s0: ((i + (rnd() - 0.5) * 0.9) / n) * loop.length,
        speed: (24 + rnd() * 20) * (back ? -1 : 1),
        look: Math.floor(rnd() * LOOKS),
        extra: EXTRAS[Math.floor(rnd() * EXTRAS.length)]!,
        ox: 0,
        oy: 0,
        hop: 0,
        x: 0,
        y: 0,
        angle: 0,
      });
    }
  }
  return out;
}

const REACH = 105;
/** Half a cab plus a person. */
const CLEAR_X = CAR.length / 2 + 13;
const CLEAR_Y = CAR.width / 2 + 13;
const NEAR = 1600;

/** Far from the cab a walker's place is only a function of the time: looked up now and then (`tick`). */
export function stepWalkers(all: readonly Walker[], cab: Car, t: number, dt: number, tick = 0): void {
  const fx = Math.cos(cab.heading);
  const fy = Math.sin(cab.heading);
  const v = Math.hypot(cab.vx, cab.vy);
  for (const w of all) {
    const far = Math.abs(w.x - cab.x) > NEAR || Math.abs(w.y - cab.y) > NEAR;
    if (far && (tick + w.id) % 32 !== 0) continue;
    const p = onLoop(w.loop, w.s0 + w.speed * t);
    w.angle = w.speed < 0 ? p.angle + Math.PI : p.angle;
    const dx0 = p.x - cab.x;
    const dy0 = p.y - cab.y;
    if (Math.abs(dx0) > NEAR || Math.abs(dy0) > NEAR) {
      w.ox = w.oy = w.hop = 0;
      w.x = p.x;
      w.y = p.y;
      continue;
    }
    // away from the line the cab is driving along, sooner when it comes faster
    const ahead = dx0 * fx + dy0 * fy;
    const beside = -dx0 * fy + dy0 * fx;
    const reach = REACH + v * 0.4;
    let tx = 0;
    let ty = 0;
    if (ahead > -60 && ahead < reach && Math.abs(beside) < 62 && v > 25) {
      const away = (beside >= 0 ? 1 : -1) * (62 - Math.abs(beside));
      tx = -fy * away;
      ty = fx * away;
    }
    const rate = tx !== 0 || ty !== 0 ? 11 : 2.2;
    w.ox += (tx - w.ox) * Math.min(1, dt * rate);
    w.oy += (ty - w.oy) * Math.min(1, dt * rate);
    w.hop += ((tx !== 0 || ty !== 0 ? 1 : 0) - w.hop) * Math.min(1, dt * 9);
    // and never inside the cab's outline
    let x = p.x + w.ox;
    let y = p.y + w.oy;
    const a = (x - cab.x) * fx + (y - cab.y) * fy;
    const b = -(x - cab.x) * fy + (y - cab.y) * fx;
    if (Math.abs(a) < CLEAR_X && Math.abs(b) < CLEAR_Y) {
      const push = (b >= 0 ? CLEAR_Y : -CLEAR_Y) - b;
      x += -fy * push;
      y += fx * push;
      w.ox += -fy * push;
      w.oy += fx * push;
      w.hop = 1;
    }
    w.x = x;
    w.y = y;
  }
}
