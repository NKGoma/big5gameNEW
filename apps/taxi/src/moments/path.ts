import type { ShiftSystem } from "../shift/shift.ts";
import { speedOf, STEP_S } from "../sim/car.ts";
import type { MomentDeps } from "./types.ts";

/** Samples in one event: ten seconds at 10 Hz. */
const BATCH = 100;
type Sample = [number, number, number, number, number];

/** Where the cab is, ten times a second while it can be driven (v2 PRD §8.3): for checks after the study. */
export function createPathLog(d: MomentDeps) {
  const every = Math.max(1, Math.round(1 / STEP_S / d.config.pathSampleHz));
  let from = 0;
  let samples: Sample[] = [];
  const flush = () => {
    if (samples.length === 0) return;
    d.logger.log("path_sample", { fare: d.shift.store.getState().fare, from, samples });
    samples = [];
  };
  const system: ShiftSystem = {
    pickup: flush,
    arrived: flush,
    parked: flush,
    step() {
      if (d.world.tick % every !== 0 || d.world.hold) return;
      if (!["to_pickup", "driving", "to_diner"].includes(d.shift.store.getState().stage)) return;
      const { car } = d.world;
      const now = Math.round(d.now());
      if (samples.length === 0) from = now;
      const deg = Math.round((((car.heading * 180) / Math.PI) % 360) + 360) % 360;
      samples.push([now - from, Math.round(car.x), Math.round(car.y), Math.round(speedOf(car)), deg]);
      if (samples.length >= BATCH) flush();
    },
  };
  return { system };
}
