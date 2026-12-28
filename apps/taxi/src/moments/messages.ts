import { createStore } from "zustand/vanilla";
import { MESSAGES } from "../data.ts";
import { fareScript, momentOf } from "../script/script.ts";
import type { ShiftSystem } from "../shift/shift.ts";
import type { Schedule } from "./schedule.ts";
import type { Setbacks } from "./setbacks.ts";
import type { MomentDeps } from "./types.ts";

/** How long the slow stretch and the open lane last, in city seconds. TO VERIFY. */
export const STRETCH_S = 10;

export type Traffic = "clear" | "slow" | "second_lane";
export interface TrafficMapState {
  open: boolean;
  /** The stretch that is not like the others now. Changes only when the script says so, never in between. */
  report: { landmark: string; traffic: Traffic } | null;
}

/**
 * Dispatch over the radio (v2 PRD §8.1, §8.3): messages that could turn out well or badly, what became
 * of them after 20 s, and the unrelated calls of the busy fares. And the traffic map, which shows how
 * the streets are now and nothing about what may come.
 */
export function createMessages(d: MomentDeps, schedule: Schedule, setbacks: Setbacks, robinWas: () => number) {
  const windowS = d.config.messageWindowMs / 1000;
  const map = createStore<TrafficMapState>()(() => ({ open: false, report: null }));
  let openedAt = 0;
  let mapFare = 0;
  let shownAt = -Infinity;
  let coming = false;
  let waiting: { fare: number; id: string; resolve(early: boolean): void } | null = null;

  schedule.plan((fare) => {
    const m = momentOf(fare, "message");
    const call = fareScript(fare).call;
    const plan = [];
    if (call) {
      const c = MESSAGES.calls.find((x) => x.id === call.id)!;
      plan.push({
        atS: call.atS,
        run() {
          d.shift.dispatch(c.text, c.id);
          d.logger.log("dispatch_call", { fare, id: c.id });
        },
      });
    }
    if (m) {
      const text = MESSAGES.messages.find((x) => x.fare === fare)!;
      const show = {
        atS: m.atS,
        run() {
          // the window before the message is free of Robin too: after a task by hand at the pickup it waits a moment
          const rest = robinWas() + windowS - d.world.t;
          if (rest > 0) return schedule.after(rest, show.run);
          coming = false;
          shownAt = d.world.t;
          d.shift.dispatch(text.text, text.id);
          d.logger.log("message_shown", {
            fare,
            valence: text.valence,
            pair: text.pair,
            landmark: text.landmark,
            textId: text.id,
          });
          d.opportunities.encounter({
            opportunityId: `message:${fare}`,
            kind: "message",
            context: { fare, valence: text.valence },
          });
          waiting = {
            fare,
            id: text.id,
            resolve(early) {
              waiting = null;
              d.logger.log("message_resolve", { fare, textId: text.id, outcome: m.resolve, early });
              if (early) return;
              d.shift.dispatch(text.resolved, `${text.id}_resolved`);
              if (m.resolve === "line") return;
              const slow = m.resolve === "slow_stretch";
              map.setState({ report: { landmark: text.landmark, traffic: slow ? "slow" : "second_lane" } });
              if (slow) setbacks.slow(STRETCH_S);
              else setbacks.fast(STRETCH_S);
              schedule.after(STRETCH_S, () => map.setState({ report: null }));
            },
          };
          schedule.after(windowS, () => waiting?.resolve(false));
        },
      };
      plan.push(show);
    }
    return plan;
  });

  const close = (source: "key" | "click" | "stop") => {
    if (!map.getState().open) return;
    map.setState({ open: false });
    d.logger.log("traffic_map_close", { fare: mapFare, source, openMs: Math.round(d.now() - openedAt) });
  };
  const system: ShiftSystem = {
    aboard: (fare) => void (coming = momentOf(fare, "message") !== undefined),
    arrived() {
      coming = false;
      waiting?.resolve(true);
      map.setState({ report: null });
    },
    parked: () => close("stop"),
  };
  return {
    map,
    system,
    /** One is still to come in this ride, or the last one's window is open. */
    near: () => coming || d.world.t - shownAt < windowS,
    /** M, or a click on the small map. */
    toggle(source: "key" | "click") {
      if (map.getState().open) return close(source);
      openedAt = d.now();
      mapFare = d.shift.store.getState().fare;
      map.setState({ open: true });
      d.logger.log("traffic_map_open", { fare: mapFare, source });
    },
  };
}
export type Messages = ReturnType<typeof createMessages>;
