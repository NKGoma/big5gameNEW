import { mulberry32 } from "@little-worlds/measurement";
import { BLOCKS, LANE, onLoop, progressOn, ringAround, type Block, type Loop } from "../city/geometry.ts";
import { LIGHTS, edge, pointAt, type NodeId } from "../city/plan.ts";
import { turnTo, type Car } from "./car.ts";
import { CARS_WAIT, type LampColor } from "./lights.ts";

/**
 * Traffic: every vehicle circles its own block on the right, forever, at the same speed. Where it
 * is depends only on the time (the same for every player), except near the cab: a vehicle whose
 * way is blocked slows down, waits, and later catches up with its place in the loop. At a red light
 * they queue behind the line.
 */
export type Lamp = (node: NodeId, from: NodeId) => LampColor;
export const TRAFFIC_SPEED = 150;
const SPACING = 780;

export type VehicleKind = "car" | "hatch" | "van" | "pickup" | "bus" | "scooter";
export interface Vehicle {
  id: number;
  loop: Loop;
  s0: number;
  kind: VehicleKind;
  color: number;
  halfLength: number;
  /** How far behind its place in the loop it is. */
  delay: number;
  /** 0 to 1: brake lights. */
  braking: number;
  /** Only there on busy fares (v2 PRD §8.3); comes and goes out of the player's sight. */
  extra: boolean;
  on: boolean;
  /** All vehicles of this loop in their order; nobody overtakes. */
  row: Vehicle[];
  /** Its own place in there. */
  nth: number;
  /** The lines on this loop where a light can stop it. */
  lines: readonly Line[];
  // written by step(), for drawing and for the next step
  x: number;
  y: number;
  angle: number;
}

/** Where the nose of a waiting car stands on the loop, and the light it looks at. */
interface Line {
  s: number;
  node: NodeId;
  from: NodeId;
}
function linesOf(b: Block, loop: Loop): Line[] {
  return b.nodes.flatMap((node, i): Line[] => {
    if (!LIGHTS.has(node)) return [];
    const from = b.nodes[(i - 1 + b.nodes.length) % b.nodes.length]!;
    const e = edge(from, node);
    const toB = e.b === node;
    const p = pointAt(e.pts, e.cum, toB ? e.length - CARS_WAIT : CARS_WAIT);
    const a = toB ? p.angle : p.angle + Math.PI;
    return [{ s: progressOn(loop, p.x - Math.sin(a) * LANE, p.y + Math.cos(a) * LANE).s, node, from }];
  });
}

const COLORS = [0xe9c46a, 0x7fb7be, 0xf4f1e8, 0xd97b66, 0x8fae7e, 0x5f7fa3, 0xb9a6c9, 0xf0a868, 0x9aa3a8, 0xc85a54];
const HALF: Record<VehicleKind, number> = { car: 28, hatch: 25, van: 32, pickup: 30, bus: 56, scooter: 13 };
const KINDS: readonly VehicleKind[] = ["car", "hatch", "car", "van", "hatch", "scooter", "car", "pickup", "bus", "hatch"];

export function makeTraffic(): Vehicle[] {
  const rnd = mulberry32(0x7a11);
  const out: Vehicle[] = [];
  const extras: Vehicle[] = [];
  for (const b of BLOCKS) {
    const loop = ringAround(b, LANE);
    const lines = linesOf(b, loop);
    const row: Vehicle[] = [];
    const n = Math.max(2, Math.round(loop.length / SPACING));
    const gap = loop.length / n;
    const start = rnd() * gap;
    const mine: Vehicle[] = [];
    const second: Vehicle[] = [];
    for (let i = 0; i < n; i++) {
      const kind = KINDS[Math.floor(rnd() * KINDS.length)]!;
      const color = kind === "bus" ? 0xd9705b : COLORS[Math.floor(rnd() * COLORS.length)]!;
      const s0 = start + gap * i + (rnd() - 0.5) * gap * 0.35;
      mine.push({
        id: out.length + i,
        loop,
        s0,
        kind,
        color,
        halfLength: HALF[kind],
        delay: 0,
        braking: 0,
        extra: false,
        on: true,
        row,
        nth: 0,
        lines,
        x: 0,
        y: 0,
        angle: 0,
      });
      const more = KINDS[(i * 3 + BLOCKS.indexOf(b)) % KINDS.length]!;
      second.push({
        ...mine[i]!,
        id: 0,
        s0: start + gap * (i + 0.5),
        kind: more === "bus" ? "van" : more,
        color: COLORS[(i * 7 + out.length) % COLORS.length]!,
        halfLength: HALF[more === "bus" ? "van" : more],
        extra: true,
        on: false,
      });
    }
    row.push(...mine.flatMap((v, i) => [v, second[i]!]));
    row.forEach((v, i) => {
      v.nth = i;
    });
    out.push(...mine);
    extras.push(...second);
  }
  extras.forEach((v, i) => {
    v.id = out.length + i;
  });
  out.push(...extras);
  for (const v of out) place(v, 0);
  return out;
}

function place(v: Vehicle, t: number) {
  const p = onLoop(v.loop, v.s0 + t * TRAFFIC_SPEED - v.delay);
  v.x = p.x;
  v.y = p.y;
  v.angle = p.angle;
}

const NEAR = 1500;
/** Farther than this a vehicle is out of the picture. */
const UNSEEN = 1400;
/** Between two cars that wait. */
const GAP = 26;

/** The next vehicle on the same loop that is there. */
export function vehicleAhead(v: Vehicle): Vehicle {
  const { row, nth } = v;
  for (let i = nth + 1; i < row.length; i++) if (row[i]!.on) return row[i]!;
  for (let i = 0; i < nth; i++) if (row[i]!.on) return row[i]!;
  return v;
}
const around = (x: number, length: number) => ((x % length) + length) % length;
/** From bumper to bumper if both were at their place in the loop. */
const room = (v: Vehicle, a: Vehicle) => around(a.s0 - v.s0, v.loop.length) - v.halfLength - a.halfLength;

export function stepTraffic(
  all: readonly Vehicle[],
  cab: Car,
  t: number,
  dt: number,
  tick = 0,
  busy = false,
  lamp: Lamp | null = null,
): void {
  for (const v of all) {
    if (v.extra && v.on !== busy && Math.hypot(v.x - cab.x, v.y - cab.y) > UNSEEN) {
      v.on = busy;
      v.delay = 0;
    }
    if (!v.on) continue;
    const near = Math.abs(v.x - cab.x) < NEAR && Math.abs(v.y - cab.y) < NEAR;
    if (!near && v.delay === 0) {
      v.braking = 0;
      continue;
    }
    let go = 1.3; // catching up
    if (near) {
      const ux = Math.cos(v.angle);
      const uy = Math.sin(v.angle);
      // the cab's body, now and in a moment, in the vehicle's lane ahead
      for (const look of [0, 0.35]) {
        const dx = cab.x + cab.vx * look - v.x;
        const dy = cab.y + cab.vy * look - v.y;
        const ahead = dx * ux + dy * uy - v.halfLength - 30;
        const beside = Math.abs(-dx * uy + dy * ux);
        const across = Math.abs(Math.sin(turnTo(v.angle, cab.heading)));
        if (ahead > -30 && ahead < 150 && beside < 26 + 16 * across) go = Math.min(go, Math.max(0, (ahead - 22) / 110));
      }
      if (lamp) {
        const nose = v.s0 + t * TRAFFIC_SPEED - v.delay + v.halfLength;
        const L = v.loop.length;
        for (const line of v.lines) {
          const d = around(line.s - nose + L / 2, L) - L / 2;
          if (d < -16 || d > 170) continue;
          const color = lamp(line.node, line.from);
          // too close to stop: over the line while it is amber
          if (color === "red" ? true : color === "amber" && d > 45) go = Math.min(go, Math.max(0, (d - 3) / 100));
        }
      }
      // softly up to the car ahead
      const a = vehicleAhead(v);
      if (a !== v && (a.delay > 0 || a.braking > 0.3)) {
        const free = room(v, a) + v.delay - a.delay - GAP;
        if (free < 110) go = Math.min(go, Math.max(0, free / 90));
      }
    }
    if (v.delay > 0 || go < 1) v.delay = Math.max(0, v.delay + (1 - go) * TRAFFIC_SPEED * dt);
    v.braking += ((go < 0.85 ? 1 : 0) - v.braking) * Math.min(1, dt * 10);
  }
  // nobody runs into the vehicle ahead: it waits behind it (three passes settle a queue)
  for (let pass = 0; pass < 3; pass++)
    for (const v of all) {
      if (!v.on) continue;
      const a = vehicleAhead(v);
      if (a === v || a.delay === 0) continue;
      const need = a.delay - (room(v, a) - GAP);
      if (v.delay < need) {
        v.delay = need;
        v.braking = Math.max(v.braking, 0.8);
      }
    }
  // far away a vehicle's place is only looked up now and then
  for (const v of all)
    if ((tick + v.id) % 16 === 0 || (Math.abs(v.x - cab.x) < NEAR && Math.abs(v.y - cab.y) < NEAR)) place(v, t);
}
