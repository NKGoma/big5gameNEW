import { createStore } from "zustand/vanilla";
import { twoSides, sideOf, type Two } from "../diner/break.ts";
import { momentOf } from "../script/script.ts";
import type { PassengerGroup, ShiftSystem } from "../shift/shift.ts";
import type { MomentDeps } from "./types.ts";

/**
 * One passenger or three (v2 PRD §9): two fare cards with the same trip and the same pay. The cab waits
 * until one is picked.
 */
export function createRides(d: MomentDeps) {
  const store = createStore<{ offer: { fare: number; sides: Two<PassengerGroup> } | null }>()(() => ({ offer: null }));
  let shownAt = 0;
  let met = 0;
  const system: ShiftSystem = {
    before(fare) {
      if (!momentOf(fare, "ride_offer")) return false;
      const side = d.balance.sides.shared[met++]!;
      shownAt = d.now();
      store.setState({ offer: { fare, sides: twoSides<PassengerGroup>("group", "solo", side) } });
      d.logger.log("shared_offer", { fare, groupPosition: side });
      d.opportunities.encounter({ opportunityId: `shared_ride:${fare}`, kind: "shared_ride", context: { fare } });
      return true;
    },
  };
  return {
    store,
    system,
    choose(choice: PassengerGroup) {
      const { offer } = store.getState();
      if (!offer) return;
      d.logger.log("shared_choice", {
        fare: offer.fare,
        choice,
        position: sideOf(offer.sides, choice),
        latencyMs: Math.round(d.now() - shownAt),
      });
      d.sounds.tick();
      store.setState({ offer: null });
      d.shift.go(choice);
    },
  };
}
export type Rides = ReturnType<typeof createRides>;
