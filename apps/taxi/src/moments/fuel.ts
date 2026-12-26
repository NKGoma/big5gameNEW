import { createStore } from "zustand/vanilla";
import { FUEL_STATIONS, dist, placeAt } from "../city/plan.ts";
import { COPY } from "../copy.ts";
import { momentOf } from "../script/script.ts";
import { inZone, type ShiftSystem } from "../shift/shift.ts";
import { STEP_S } from "../sim/car.ts";
import type { CabAction } from "./actions.ts";
import type { MomentDeps } from "./types.ts";

export interface FuelState {
  /** 0 to 1; never empty. */
  level: number;
  warning: boolean;
}
/** The gauge is part of the script, not of how far or how fast one drives: [fares done, level]. */
const NEVER: readonly [number, number][] = [
  [0, 0.75],
  [1, 0.55],
  [3, 0.48],
  [3.9, 0.2],
  [4, 0.14],
  [10, 0.08],
];
/** From full, after refueling: about half full two fares later. */
const PER_FARE = 0.24;
const LEAST = 0.3;
const WARN_AT_FARE = 5;
/** The station comes into view. */
const IN_VIEW = 900;

function along(points: readonly [number, number][], x: number): number {
  const i = Math.max(
    1,
    points.findIndex(([p]) => p >= x),
  );
  const [x0, y0] = points[i - 1]!;
  const [x1, y1] = points[i] ?? points[points.length - 1]!;
  return x >= x1 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

/**
 * The fuel gauge (v2 PRD §6.4): about half full before the pickups of fares 2 and 4, with a station on the
 * way. Without a stop there the warning light comes on at the start of fare 5. The tank never runs
 * empty, whatever the player does.
 */
export function createFuel(d: MomentDeps) {
  const store = createStore<FuelState>()(() => ({ level: NEVER[0]![1], warning: false }));
  let fare = 0;
  let rideS = 0; // city time of this fare
  let filledAt: number | null = null; // fares done when the tank was filled last
  let offer: string | null = null; // the station of this fare, until it came into view
  const done = () => Math.max(0, fare - 1) + Math.min(0.95, rideS / 95);
  const level = () => (filledAt === null ? along(NEVER, done()) : Math.max(LEAST, 1 - (done() - filledAt) * PER_FARE));
  const station = () => FUEL_STATIONS.find((s) => inZone(d.world, s, 130));

  const action: CabAction = {
    id: "refuel",
    label: COPY.actions.refuel,
    seconds: 5,
    here: () => store.getState().level < 0.9 && station() !== undefined,
    done() {
      const { warning } = store.getState();
      d.logger.log("fuel_refuel", { fare, station: station()?.id ?? "fuel", beforeWarning: !warning });
      d.sounds.tick();
      filledAt = done();
      store.setState({ level: 1, warning: false });
    },
  };
  const system: ShiftSystem = {
    approach(f) {
      fare = f;
      rideS = 0;
      offer = momentOf(f, "fuel")?.station ?? null;
      if (f === WARN_AT_FARE && filledAt === null) {
        store.setState({ warning: true });
        d.logger.log("fuel_warning", { fare: f });
      }
    },
    step() {
      rideS += STEP_S;
      if (d.world.tick % 30 !== 0) return;
      const now = level();
      if (Math.abs(now - store.getState().level) > 0.003) store.setState({ level: now });
      if (offer === null || d.shift.store.getState().stage !== "to_pickup") return;
      const s = FUEL_STATIONS.find((x) => x.id === offer)!;
      if (dist(placeAt(s), d.world.car) > IN_VIEW) return;
      offer = null;
      d.logger.log("fuel_offer", { fare, station: s.id, level: Math.round(now * 100) / 100 });
      d.opportunities.encounter({ opportunityId: `fuel:${fare}`, kind: "fuel", context: { fare, station: s.id } });
    },
  };
  return { store, action, system };
}
export type Fuel = ReturnType<typeof createFuel>;
