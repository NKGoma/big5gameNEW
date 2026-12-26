import type { PayloadFor, TaxiConfig } from "@little-worlds/schema";
import { turnTo, type Car } from "../sim/car.ts";

type Metrics = PayloadFor<"fare_end">["driving"];

/** The speed is compared with the one this many steps ago (0.1 s): a single step is too short. */
const WINDOW = 12;
/** After a knock against a wall or a car the speed drops by itself: no brake is counted for this long. */
const AFTER_KNOCK_S = 0.4;
/** Slower than this the cab is parking, not driving. */
const MOVING = 25;

/**
 * How a fare was driven (v2 PRD §8.3), computed step by step from the boarding to the drop-off:
 * wall bounces, hard brakes, steering reversals, speed. Compared between busy and calm fares, never
 * shown to the player. While the game holds the cab still (`held`) nothing is counted.
 */
export function createDrivingMeter(config: TaxiConfig["driving"]) {
  const speeds: number[] = [];
  let steps = 0;
  let sum = 0;
  let max = 0;
  let bounces = 0;
  let brakes = 0;
  let braking = false;
  let quiet = 0; // steps left after a knock
  let reversals = 0;
  let turned = 0; // signed turn since the last reversal's extreme, in degrees
  let way = 0; // -1 or 1: the way the cab turned last
  let heading: number | null = null;
  return {
    step(car: Car, held: boolean, dt: number) {
      if (held) {
        speeds.length = 0;
        heading = null;
        braking = false;
        return;
      }
      const v = Math.hypot(car.vx, car.vy);
      steps++;
      sum += v;
      max = Math.max(max, v);
      speeds.push(v);
      if (quiet > 0) quiet--;
      if (speeds.length > WINDOW) {
        const drop = (speeds.shift()! - v) / (WINDOW * dt);
        if (drop >= config.hardBrakeDecel && quiet === 0) {
          if (!braking) brakes++;
          braking = true;
        } else if (drop < config.hardBrakeDecel * 0.5) braking = false;
      }
      if (heading !== null && v > MOVING) {
        const d = (turnTo(heading, car.heading) * 180) / Math.PI;
        // the turn since the last extreme; one the other way starts again from there
        if (way === 0 || Math.sign(d) === way || d === 0) turned += d;
        else turned = Math.sign(turned) === Math.sign(d) ? turned + d : d;
        if (Math.abs(turned) >= config.steeringReversalDeg) {
          const now = Math.sign(turned);
          if (way !== 0 && now !== way) reversals++;
          way = now;
        }
      }
      heading = car.heading;
    },
    bounce() {
      bounces++;
      quiet = Math.round(AFTER_KNOCK_S * 120);
    },
    /** A touch against another car: not a wall bounce, but no brake either. */
    knock() {
      quiet = Math.round(AFTER_KNOCK_S * 120);
    },
    read(dt: number, timeScale = 1): Metrics {
      const s = steps * dt;
      const r = (x: number, d = 1) => Math.round(x * 10 ** d) / 10 ** d;
      return {
        ms: Math.round((s * 1000) / timeScale),
        wallBounces: bounces,
        hardBrakes: brakes,
        steeringReversals: reversals,
        reversalsPer10s: s > 0 ? r((reversals / s) * 10, 2) : 0,
        meanSpeed: steps > 0 ? r(sum / steps) : 0,
        maxSpeed: r(max),
      };
    },
  };
}
export type DrivingMeter = ReturnType<typeof createDrivingMeter>;
