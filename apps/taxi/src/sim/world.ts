import { nearestRoad, type OnRoad } from "../city/geometry.ts";
import { postsNear } from "../city/pavement.ts";
import {
  NO_INPUT,
  STEP_S,
  forwardSpeed,
  newCar,
  pushOut,
  pushOutBox,
  speedOf,
  stepCar,
  turnTo,
  type Car,
  type Input,
} from "./car.ts";
import { makeWalkers, stepWalkers, type Walker } from "./people.ts";
import { makeTraffic, stepTraffic, type Lamp, type Vehicle } from "./traffic.ts";

/**
 * The city as it runs: the cab, the traffic and the people, in fixed steps, outside the renderer
 * and the measurement layer. Everything but the cab is a function of the time and of where the cab is.
 */
export interface World {
  /** City time in seconds. */
  t: number;
  /** Steps since the start. */
  tick: number;
  car: Car;
  traffic: Vehicle[];
  walkers: Walker[];
  input: Input;
  /** The game stops the cab here (pickups, drop-offs, the diner). */
  hold: boolean;
  /** Something on the way keeps the cab where it is (a setback, a five-second task). */
  stuck: boolean;
  /** Of the cab's usual top speed: less on a slow stretch, more on an open second lane. */
  pace: number;
  /** Busy fares have more traffic (v2 PRD §8.3). */
  busy: boolean;
  road: OnRoad | null;
  /** The traffic light at a crossing for whoever comes from another one (null: no lights work). */
  lamp: Lamp | null;
  /** Called after every step. */
  onStep: ((w: World) => void) | null;
  /** The cab touched a wall (soft bounce), with the speed into it. */
  onBounce: ((speed: number) => void) | null;
  /** The cab climbed a curb, with its speed. */
  onCurb: ((speed: number) => void) | null;
  /** The cab touched another vehicle (soft too). */
  onBump: ((speed: number) => void) | null;
}

export function createWorld(at: { x: number; y: number; angle: number }): World {
  return {
    t: 0,
    tick: 0,
    car: newCar(at.x, at.y, at.angle),
    traffic: makeTraffic(),
    walkers: makeWalkers(),
    input: { ...NO_INPUT },
    hold: false,
    stuck: false,
    pace: 1,
    busy: false,
    road: nearestRoad(at.x, at.y),
    lamp: null,
    onStep: null,
    onBounce: null,
    onCurb: null,
    onBump: null,
  };
}

export function stepWorld(w: World, dt = STEP_S): void {
  w.t += dt;
  w.tick++;
  const { hit: wall, climbed, road } = stepCar(w.car, w.input, dt, w.hold || w.stuck, w.pace);
  w.road = road;
  const hit = Math.max(wall, stepPosts(w, dt));
  if (hit > 55) w.onBounce?.(hit);
  if (climbed > 60) w.onCurb?.(climbed);
  stepTraffic(w.traffic, w.car, w.t, dt, w.tick, w.busy, w.lamp);
  let bump = 0;
  for (const v of w.traffic) {
    if (!v.on) continue;
    if (Math.abs(v.x - w.car.x) > 110 || Math.abs(v.y - w.car.y) > 110) continue;
    const reach = v.halfLength - 13;
    const n = reach > 20 ? 4 : reach > 4 ? 2 : 1;
    const { x, y } = w.car;
    for (let k = 0; k < n; k++) {
      const o = n === 1 ? 0 : -reach + (2 * reach * k) / (n - 1);
      bump = Math.max(
        bump,
        pushOut(w.car, v.x + Math.cos(v.angle) * o, v.y + Math.sin(v.angle) * o, v.kind === "scooter" ? 8 : 14),
      );
    }
    // nose to nose at a standstill: the other car backs off a little, so that nobody waits for ever
    const touched = w.car.x !== x || w.car.y !== y;
    if (touched && w.input.up && !w.stuck && !w.hold && speedOf(w.car) < 40) v.delay += BACKS_OFF * dt;
  }
  if (bump > 40) w.onBump?.(bump);
  // a push may not leave the cab behind a wall
  const at = nearestRoad(w.car.x, w.car.y);
  if (at && at.d > 111) {
    w.car.x = at.x + ((w.car.x - at.x) / at.d) * 111;
    w.car.y = at.y + ((w.car.y - at.y) / at.d) * 111;
  }
  stepWalkers(w.walkers, w.car, w.t, dt, w.tick);
  w.onStep?.(w);
}

/** Speed of a car that makes room for the cab. */
const BACKS_OFF = 70;
/** How fast the nose turns back to the street while the cab pushes against a post, in radians per second. */
const NOSE_BACK = 1.5;

/** Bollards, planters and lamps: soft like a wall. The nose turns back to the street, so that no key leaves the cab stuck. */
function stepPosts(w: World, dt: number): number {
  const { car, road } = w;
  if (!road || road.d <= 45) return 0;
  let hit = -1;
  for (const p of postsNear(car.x, car.y)) {
    const { x, y } = car;
    const into = p.kind === "round" ? pushOut(car, p.x, p.y, p.r) : pushOutBox(car, p);
    if (into > 0 || car.x !== x || car.y !== y) hit = Math.max(hit, into);
  }
  if (hit < 0) return 0;
  car.straightS = 0;
  if (w.input.up && !w.hold && !w.stuck) {
    const along = Math.abs(turnTo(car.heading, road.angle)) < Math.PI / 2 ? road.angle : road.angle + Math.PI;
    // from the pavement a little toward the middle of the street
    const side = -(car.x - road.x) * Math.sin(along) + (car.y - road.y) * Math.cos(along);
    const off = turnTo(car.heading, along - Math.sign(side) * 0.6);
    car.heading += Math.sign(off) * Math.min(Math.abs(off), NOSE_BACK * dt);
  }
  return hit;
}

/** Runs the city for `seconds` of its time, never more than a quarter second at once at speed 1. */
export function createStepper(w: World, speed: number, before?: () => void) {
  let rest = 0;
  return (seconds: number): number => {
    rest += Math.min(0.25, seconds) * speed;
    const n = Math.floor(rest / STEP_S);
    rest -= n * STEP_S;
    for (let i = 0; i < n; i++) {
      before?.();
      stepWorld(w);
    }
    return n;
  };
}

export const stopped = (w: World) => Math.abs(forwardSpeed(w.car)) < 4 && Math.hypot(w.car.vx, w.car.vy) < 6;
