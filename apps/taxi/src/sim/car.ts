import { ROAD_HALF, WALL, nearestRoad, type OnRoad } from "../city/geometry.ts";
import { offAsphalt, type Obstacle } from "../city/pavement.ts";

/** Map units per second to the km/h on the speedometer: the cab cruises at about 60. */
export const KMH = 1 / 7;

/**
 * The cab (first shift PRD §2): arcade handling with momentum. The engine pushes along the nose,
 * the tires pull the sideways slide back; they hold a little less in fast corners (a light drift)
 * and much less with the handbrake. After a moment of driving straight ahead a small boost comes in.
 * Walls are soft: the cab slides along them. Both cabs use exactly these numbers.
 * Runs in fixed steps (`STEP_S`), so it handles the same at every frame rate.
 */
export const STEP_S = 1 / 120;

export interface Input {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
}
export const NO_INPUT: Readonly<Input> = { up: false, down: false, left: false, right: false, handbrake: false };

export const CAR = {
  length: 58,
  width: 29,
  accel: 420,
  topSpeed: 430,
  boostSpeed: 95,
  boostAfterS: 1.1,
  brake: 820,
  reverseSpeed: 150,
  /** Rolling to a stop without any key. */
  roll: 110,
  turnRate: 2.75,
  grip: 7.5,
  cornerGrip: 4.2,
  handbrakeGrip: 1.7,
  /** The share of the sideways speed that a handbrake slide gives back along the nose. */
  slideKept: 0.6,
  bounce: 0.35,
  /** On the pavement: this share of the usual top speed, and what is left of the speed after climbing the curb. */
  pavementSpeed: 0.28,
  curbKeeps: 0.6,
} as const;

export interface Car {
  x: number;
  y: number;
  heading: number;
  vx: number;
  vy: number;
  /** -1 (left) to 1 (right): the front wheels, smoothed. */
  steer: number;
  /** 0 to 1: how much of the straight-road boost is in. */
  boost: number;
  straightS: number;
  /** 0 to 1: how hard the engine works (sound, exhaust). */
  throttle: number;
  /** Sideways speed over the ground: tire sound, marks and smoke. */
  slide: number;
  /** In, or coming out of, a handbrake turn. */
  drifting: boolean;
  /** Not on asphalt: on the pavement. */
  onCurb: boolean;
}

export function newCar(x: number, y: number, heading: number): Car {
  return { x, y, heading, vx: 0, vy: 0, steer: 0, boost: 0, straightS: 0, throttle: 0, slide: 0, drifting: false, onCurb: false };
}

export const speedOf = (c: Car) => Math.hypot(c.vx, c.vy);
export const forwardSpeed = (c: Car) => c.vx * Math.cos(c.heading) + c.vy * Math.sin(c.heading);

/** The smallest signed angle from a to b. */
export function turnTo(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export interface CarStep {
  /** Speed into the wall when it bounced this step, else 0. */
  hit: number;
  /** Speed at which the cab climbed the curb this step, else 0. */
  climbed: number;
  road: OnRoad | null;
}

/** One fixed step. `hold`: the game brings the cab to a stop (pickups, drop-offs, the diner). `pace`: see `World`. */
export function stepCar(c: Car, input: Input, dt: number, hold = false, pace = 1): CarStep {
  const i = hold ? NO_INPUT : input;
  let fx = Math.cos(c.heading);
  let fy = Math.sin(c.heading);
  let f = c.vx * fx + c.vy * fy;
  let side: number;

  // steering: the wheels take a moment to turn; the faster, the wider the turn
  const want = (i.right ? 1 : 0) - (i.left ? 1 : 0);
  // with the handbrake the cab keeps turning on its slide, else it turns with its rolling speed
  const v = i.handbrake ? Math.hypot(c.vx, c.vy) : Math.abs(f);
  if (want === 0 || want * c.steer < 0) c.steer += (want - c.steer) * Math.min(1, dt * 16);
  else {
    // a tap is a small correction, holding the key turns in: the wheel goes the first part slowly at speed
    const ramp = 7 - 3.6 * Math.min(1, v / CAR.topSpeed) * (1 - Math.abs(c.steer));
    c.steer += Math.sign(want - c.steer) * Math.min(Math.abs(want - c.steer), ramp * dt);
  }
  const bite = Math.min(1, v / 130) * (1 - 0.34 * Math.min(1, v / (CAR.topSpeed + CAR.boostSpeed)));
  const spin = i.handbrake ? 1.45 : 1;
  c.heading += c.steer * CAR.turnRate * bite * spin * Math.sign(f || 1) * dt;

  // lane keeping: with the wheel released, the cab follows the street's curve
  const road = nearestRoad(c.x, c.y);
  if (road && want === 0 && Math.abs(c.steer) < 0.15 && f > 90 && road.d < ROAD_HALF) {
    const along = Math.abs(turnTo(c.heading, road.angle)) < Math.PI / 2 ? road.angle : road.angle + Math.PI;
    const off = turnTo(c.heading, along);
    const atEnd = road.s < 130 || road.s > road.edge.length - 130; // not in the middle of a crossing
    if (Math.abs(off) < 0.5 && !atEnd) c.heading += off * Math.min(1, dt * 4.5);
  }
  fx = Math.cos(c.heading);
  fy = Math.sin(c.heading);
  f = c.vx * fx + c.vy * fy;
  side = -c.vx * fy + c.vy * fx;

  // the boost: straight on, foot down; small corrections only slow it, a real turn ends it
  if (!i.up || i.handbrake || f < CAR.topSpeed * 0.72 || Math.abs(c.steer) > 0.75) c.straightS = 0;
  else if (Math.abs(c.steer) < 0.35) c.straightS += dt;
  c.straightS = Math.min(c.straightS, CAR.boostAfterS + 1);
  const boostTo = c.straightS > CAR.boostAfterS ? 1 : 0;
  c.boost += (boostTo - c.boost) * Math.min(1, dt * (boostTo ? 1.6 : 2.6));

  const top = (CAR.topSpeed + CAR.boostSpeed * c.boost) * (c.onCurb ? CAR.pavementSpeed : 1) * pace;
  if (hold) {
    f -= Math.sign(f) * Math.min(Math.abs(f), CAR.brake * 1.1 * dt);
  } else if (i.up) {
    if (f < 0) f += CAR.brake * dt;
    else f += CAR.accel * Math.max(1, pace) * (1 - Math.pow(Math.min(1, f / top), 2.2)) * dt;
  } else if (i.down) {
    if (f > 6) f -= CAR.brake * dt;
    else f += (-CAR.reverseSpeed - f) * Math.min(1, dt * 3);
  } else f -= Math.sign(f) * Math.min(Math.abs(f), CAR.roll * dt);
  if (f > top) f -= (f - top) * Math.min(1, dt * (c.onCurb ? 6 : pace < 1 ? 4 : 2.4));
  if (i.handbrake) f -= Math.sign(f) * Math.min(Math.abs(f), CAR.accel * 0.55 * dt);
  c.throttle += ((i.up || i.down ? 1 : 0) - c.throttle) * Math.min(1, dt * 7);

  const corner = Math.min(1, Math.abs(c.steer) * Math.max(0, (v - 210) / 200));
  const grip = i.handbrake ? CAR.handbrakeGrip : CAR.grip + (CAR.cornerGrip - CAR.grip) * corner;
  const before = side;
  side *= Math.exp(-grip * dt * (hold ? 1.6 : 1));
  // after a handbrake turn the tires bite and carry part of the slide into the new direction
  if (i.handbrake) c.drifting = true;
  else if (Math.abs(before) < 30) c.drifting = false;
  if (c.drifting && !hold && f > 0) f = Math.min(Math.max(f, top), f + (Math.abs(before) - Math.abs(side)) * CAR.slideKept);
  c.slide = side;
  c.vx = f * fx - side * fy;
  c.vy = f * fy + side * fx;
  c.x += c.vx * dt;
  c.y += c.vy * dt;

  // the walls: never further than WALL from a street
  let hit = 0;
  let climbed = 0;
  const at = nearestRoad(c.x, c.y);
  if (at) {
    const off = offAsphalt(c.x, c.y, at);
    if (off && !c.onCurb) {
      climbed = Math.hypot(c.vx, c.vy);
      c.vx *= CAR.curbKeeps;
      c.vy *= CAR.curbKeeps;
      c.straightS = 0;
    }
    c.onCurb = off;
    if (at.d > WALL) {
      const nx = (c.x - at.x) / at.d;
      const ny = (c.y - at.y) / at.d;
      c.x = at.x + nx * WALL;
      c.y = at.y + ny * WALL;
      const into = c.vx * nx + c.vy * ny;
      if (into > 0) {
        hit = into;
        c.vx -= (1 + CAR.bounce) * into * nx;
        c.vy -= (1 + CAR.bounce) * into * ny;
        // the nose turns along the wall, so that no key leaves the cab stuck
        const tangent = Math.atan2(nx, -ny);
        const along = Math.abs(turnTo(c.heading, tangent)) < Math.PI / 2 ? tangent : tangent + Math.PI;
        c.heading += turnTo(c.heading, along) * Math.min(0.25, into / 1400);
        c.straightS = 0;
      }
    }
  }
  return { hit, climbed, road: at };
}

/** Pushes the cab out of a round obstacle at rest or moving; soft like a wall. Returns the speed into it. */
export function pushOut(c: Car, ox: number, oy: number, r: number): number {
  let hit = 0;
  for (const k of [-15, 15]) {
    const px = c.x + Math.cos(c.heading) * k;
    const py = c.y + Math.sin(c.heading) * k;
    const dx = px - ox;
    const dy = py - oy;
    const d = Math.hypot(dx, dy);
    const min = r + CAR.width / 2;
    if (d >= min) continue;
    const nx = d > 0.01 ? dx / d : 1;
    const ny = d > 0.01 ? dy / d : 0;
    c.x += nx * (min - d);
    c.y += ny * (min - d);
    const into = -(c.vx * nx + c.vy * ny);
    if (into > 0) {
      hit = Math.max(hit, into);
      c.vx += (1 + CAR.bounce) * into * nx;
      c.vy += (1 + CAR.bounce) * into * ny;
    }
  }
  return hit;
}

/** The same for a planter: a box, seen from the street or from the pavement in front of it. */
export function pushOutBox(c: Car, b: Extract<Obstacle, { kind: "box" }>): number {
  let hit = 0;
  const r = CAR.width / 2;
  for (const k of [-15, 15]) {
    const dx = c.x + Math.cos(c.heading) * k - b.x;
    const dy = c.y + Math.sin(c.heading) * k - b.y;
    const out = dx * b.ux + dy * b.uy; // toward the houses
    const along = -dx * b.uy + dy * b.ux;
    const po = Math.min(b.to, Math.max(b.from, out));
    const pa = Math.min(b.half, Math.max(-b.half, along));
    let no = out - po;
    let na = along - pa;
    let d = Math.hypot(no, na);
    if (d >= r) continue;
    if (d < 0.01) {
      // inside it: out by the nearer way, never toward the houses
      const front = out - b.from;
      const end = b.half - Math.abs(along);
      [no, na] = front < end ? [-1, 0] : [0, Math.sign(along) || 1];
      d = -Math.min(front, end);
    } else {
      no /= d;
      na /= d;
    }
    const nx = no * b.ux - na * b.uy;
    const ny = no * b.uy + na * b.ux;
    c.x += nx * (r - d);
    c.y += ny * (r - d);
    const into = -(c.vx * nx + c.vy * ny);
    if (into > 0) {
      hit = Math.max(hit, into);
      c.vx += (1 + CAR.bounce) * into * nx;
      c.vy += (1 + CAR.bounce) * into * ny;
    }
  }
  return hit;
}
