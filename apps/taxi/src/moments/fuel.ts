import type { FareMoment } from "@little-worlds/schema";
import { createStore } from "zustand/vanilla";
import { FUEL_STATIONS, dist, placeAt, type Place } from "../city/plan.ts";
import { COPY } from "../copy.ts";
import { SCRIPT, momentOf } from "../script/script.ts";
import { inZone, type ShiftSystem } from "../shift/shift.ts";
import { STEP_S } from "../sim/car.ts";
import type { CabAction } from "./actions.ts";
import type { MomentDeps } from "./types.ts";

type Fuel = Extract<FareMoment, { kind: "fuel" }>;
export interface FuelState {
  /** 0 to 1; never empty. */
  level: number;
  warning: boolean;
}

/**
 * The gauge is part of the script, not of how far or how fast one drives (TO VERIFY). Never refueled: about
 * half full on each of the three drives past a station, low at the last drop-off. [fares done, level]
 */
const NEVER: readonly [number, number][] = [
  [0, 0.72],
  [0.45, 0.56],
  [6.1, 0.5],
  [9.1, 0.46],
  [9.9, 0.15],
  [10, 0.12],
];
/** Where the drives past the stations are on that scale. Whoever has refueled is about half full again at the next one. */
const DRIVES: readonly number[] = [0.6, 6.1, 9.1];
const HALF = 0.52;
/** Once refueled it is never lower than this, and the light never comes on. */
const LEAST = 0.3;
/** The pump is of use from here down: at every one of the three drives, not right after refueling. */
const ROOM = 0.65;
/** The station comes into view. */
const IN_VIEW = 900;
/** Half the length of the forecourt. */
const FORECOURT = 190;

const lerp = (x: number, [x0, y0]: readonly [number, number], [x1, y1]: readonly [number, number]) =>
  y0 + ((y1 - y0) * (Math.min(x1, Math.max(x0, x)) - x0)) / (x1 - x0);

/** The gauge when `done` fares are done (with the part of the present one). `filledAt`: when it was refueled last. */
export function fuelLevel(done: number, filledAt: number | null): number {
  if (filledAt === null) {
    const i = Math.max(
      1,
      NEVER.findIndex(([x]) => x >= done),
    );
    return lerp(done, NEVER[i - 1]!, NEVER[i]!);
  }
  const next = DRIVES.find((x) => x > filledAt + 0.5);
  if (next === undefined) return Math.max(LEAST, 1 - (done - filledAt) * 0.24);
  return done <= next ? lerp(done, [filledAt, 1], [next, HALF]) : lerp(done, [next, HALF], [10, LEAST]);
}

/** The last fare with a station on a drive: the warning light comes on at the end of it, if at all. */
const LAST = Math.max(...SCRIPT.fares.filter((f) => momentOf(f.fare, "fuel")).map((f) => f.fare));

/**
 * The fuel gauge (Deliberation; v2 PRD §6.4 as amended): on three drives without a passenger the tank is
 * about half full and a station lies on the way: to the diner after fare 1, to the pickups of fares 7 and 10.
 * On those drives Robin has nothing to say. Refueling takes 5 s and costs nothing. Whoever never did it sees
 * a warning light at the last drop-off, and nothing else comes of it: the tank never runs empty.
 */
export function createFuel(d: MomentDeps) {
  const store = createStore<FuelState>()(() => ({ level: NEVER[0]![1], warning: false }));
  let fare = 0;
  let rideS = 0; // city time of this fare
  let filledAt: number | null = null;
  let offer: Fuel["station"] | null = null; // the station of this drive, until it came into view
  let seen: Place | null = null; // the one in view
  const done = () => Math.max(0, fare - 1) + Math.min(0.95, rideS / 95);
  const placeOf = (id: string) => FUEL_STATIONS.find((s) => s.id === id)!;
  const here = () => FUEL_STATIONS.find((s) => inZone(d.world, s, FORECOURT));
  /** Nobody rides along. */
  const alone = () => ["to_pickup", "to_diner"].includes(d.shift.store.getState().stage);

  const action: CabAction = {
    id: "refuel",
    label: COPY.actions.refuel,
    seconds: 5,
    here: () => store.getState().level < ROOM && alone() && here() !== undefined,
    done() {
      d.logger.log("fuel_refuel", { fare, station: here()?.id ?? "fuel", beforeWarning: !store.getState().warning });
      d.sounds.tick();
      filledAt = done();
      store.setState({ level: 1, warning: false });
    },
  };
  const drive = (f: number, leg: "approach" | "diner") => {
    const moment = momentOf(f, "fuel");
    const onDiner = SCRIPT.fares[f - 1]!.toDiner?.length;
    offer = moment && (leg === "diner") === Boolean(onDiner) ? moment.station : null;
    seen = null;
  };
  const system: ShiftSystem = {
    approach(f) {
      fare = f;
      rideS = 0;
      drive(f, "approach");
    },
    toDiner: (f) => drive(f, "diner"),
    delivered(f) {
      if (f !== LAST || filledAt !== null) return;
      store.setState({ warning: true });
      d.logger.log("fuel_warning", { fare: f });
    },
    step() {
      rideS += STEP_S;
      if (d.world.tick % 30 !== 0) return;
      const now = fuelLevel(done(), filledAt);
      if (Math.abs(now - store.getState().level) > 0.003) store.setState({ level: now });
      if (offer === null || !alone()) return;
      const station = placeOf(offer);
      if (dist(placeAt(station), d.world.car) > IN_VIEW) return;
      d.logger.log("fuel_offer", { fare, station: offer, level: Math.round(now * 100) / 100 });
      d.opportunities.encounter({ opportunityId: `fuel:${fare}`, kind: "fuel", context: { fare, station: offer } });
      offer = null;
      seen = station;
    },
  };
  return {
    store,
    action,
    system,
    /** The station that is still to come on this drive. */
    ahead: (): Place[] => (offer === null ? [] : [placeOf(offer)]),
    /** It is in view (Robin waits until it no longer is). */
    near: () => seen !== null && alone() && dist(placeAt(seen), d.world.car) <= IN_VIEW,
  };
}
