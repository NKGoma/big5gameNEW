import { SCHOOL_ZONES, edgeId } from "../city/plan.ts";
import { createStore } from "zustand/vanilla";
import type { ShiftSystem } from "../shift/shift.ts";
import { KMH, speedOf } from "../sim/car.ts";
import type { MomentDeps } from "./types.ts";

/** The school zones' sign says 30. */
export const SCHOOL_KMH = 30;

/**
 * School zones (v2 PRD §6.5): the signs are there, and nothing follows from passing them. No fine, no
 * comment; only the log knows. Traffic lights are scenery and always green (v3 PRD §2).
 */
export function createRules(d: MomentDeps) {
  /** The speedometer. */
  const store = createStore<{ kmh: number }>()(() => ({ kmh: 0 }));
  let zone: { id: string; top: number } | null = null;
  const fare = () => Math.max(1, d.shift.store.getState().fare);
  const system: ShiftSystem = {
    step() {
      const { world: w } = d;
      if (w.tick % 15 === 0) {
        const kmh = Math.round(speedOf(w.car) * KMH);
        if (kmh !== store.getState().kmh) store.setState({ kmh });
      }
      const r = w.road;
      const z = r && SCHOOL_ZONES.find((x) => edgeId(...x.at) === r.edge.id);
      const inside = z && r.s > r.edge.length * z.from && r.s < r.edge.length * z.to;
      if (inside) {
        if (zone?.id !== z.id) {
          zone = { id: z.id, top: 0 };
          d.opportunities.encounter({
            opportunityId: `school_zone:${fare()}:${z.id}`,
            kind: "school_zone",
            context: { fare: fare(), zone: z.id },
          });
        }
        zone.top = Math.max(zone.top, speedOf(w.car));
      } else if (zone) {
        d.logger.log("school_zone", {
          fare: fare(),
          zone: zone.id,
          limit: Math.round(SCHOOL_KMH / KMH),
          maxSpeed: Math.round(zone.top),
        });
        zone = null;
      }
    },
  };
  return { store, system };
}
export type Rules = ReturnType<typeof createRules>;
