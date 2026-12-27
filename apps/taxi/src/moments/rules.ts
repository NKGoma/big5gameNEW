import { SCHOOL_ZONES, edgeId } from "../city/plan.ts";
import { createStore } from "zustand/vanilla";
import type { ShiftSystem } from "../shift/shift.ts";
import { KMH, speedOf } from "../sim/car.ts";
import { createLights } from "../sim/lights.ts";
import type { MomentDeps } from "./types.ts";

/** The school zones' sign says 30. */
export const SCHOOL_KMH = 30;

/**
 * Traffic lights and school zones (v2 PRD §6.5): the signs are there, and nothing follows from passing them.
 * No fine, no comment; only the log knows.
 */
export function createRules(d: MomentDeps) {
  const lights = createLights();
  d.world.lamp = lights.colorFor;
  /** The speedometer. */
  const store = createStore<{ kmh: number }>()(() => ({ kmh: 0 }));
  let leg: "pickup" | "ride" = "pickup";
  let zone: { id: string; top: number } | null = null;
  const fare = () => Math.max(1, d.shift.store.getState().fare);
  const system: ShiftSystem = {
    approach() {
      leg = "pickup";
      lights.leg();
    },
    aboard() {
      leg = "ride";
      lights.leg();
    },
    step() {
      const { world: w } = d;
      lights.step(
        w,
        (a) => {
          if (a.red)
            d.opportunities.encounter({
              opportunityId: `traffic_light:${fare()}:${leg}:${a.node}`,
              kind: "traffic_light",
              context: { fare: fare(), light: `n${a.node}` },
            });
        },
        (p) =>
          d.logger.log("traffic_light", {
            fare: fare(),
            light: `n${p.node}`,
            red: p.red,
            color: p.color,
            approachSpeed: p.approachSpeed,
            stopped: p.stopped,
            carsAhead: p.carsAhead,
          }),
      );
      d.view.light = lights.ahead;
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
  return { lights, store, system };
}
export type Rules = ReturnType<typeof createRules>;
