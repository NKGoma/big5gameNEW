import type { FareMoment } from "@little-worlds/schema";
import { createStore } from "zustand/vanilla";
import { OFFICES, placeAt } from "../city/plan.ts";
import { COPY } from "../copy.ts";
import { momentOf } from "../script/script.ts";
import { inZone, type ShiftSystem } from "../shift/shift.ts";
import type { CabAction } from "./actions.ts";
import type { MomentDeps } from "./types.ts";

type Item = Extract<FareMoment, { kind: "forgotten_item" }>["item"];
export interface BackseatState {
  litter: boolean;
  item: Item | null;
}

/**
 * The back seat after a drop-off (v2 PRD §6.2, §6.3): litter to tidy up, or something a passenger left
 * behind, which belongs in the lost-and-found box at the dispatch office. Both only last until the next
 * passenger gets in; then they are gone, without a word.
 */
export function createBackseat(d: MomentDeps) {
  const store = createStore<BackseatState>()(() => ({ litter: false, item: null }));
  let fare = 0;
  let since = 0;
  let office = "";
  const place = () => OFFICES.find((o) => o.id === office)!;
  const clear = () => {
    store.setState({ litter: false, item: null });
    d.view.markers = d.view.markers.filter((m) => m.kind !== "box");
  };
  const actions: [CabAction, CabAction] = [
    {
      id: "return_item",
      label: COPY.actions.returnItem,
      seconds: 1.5,
      here: () => store.getState().item !== null && inZone(d.world, place(), 120),
      done() {
        d.logger.log("item_returned", {
          fare,
          item: store.getState().item!,
          office,
          detourMs: Math.round(d.now() - since),
        });
        d.sounds.door();
        clear();
      },
    },
    {
      id: "tidy",
      label: COPY.actions.tidy,
      seconds: 5,
      here: () => store.getState().litter,
      done() {
        d.logger.log("litter_cleaned", { fare, latencyMs: Math.round(d.now() - since) });
        d.sounds.door();
        clear();
      },
    },
  ];
  const system: ShiftSystem = {
    delivered(f) {
      const litter = momentOf(f, "litter");
      const item = momentOf(f, "forgotten_item");
      if (!litter && !item) return;
      fare = f;
      since = d.now();
      if (litter) {
        store.setState({ litter: true });
        d.logger.log("litter_offer", { fare: f });
        d.opportunities.encounter({ opportunityId: `litter:${f}`, kind: "litter", context: { fare: f } });
      }
      if (item) {
        office = item.office;
        store.setState({ item: item.item });
        const at = placeAt(place());
        d.view.markers = [...d.view.markers, { kind: "box", x: at.x, y: at.y }];
        d.logger.log("item_offer", { fare: f, item: item.item, office });
        d.opportunities.encounter({
          opportunityId: `forgotten_item:${f}`,
          kind: "forgotten_item",
          context: { fare: f, item: item.item },
        });
      }
    },
    pickup: clear,
  };
  return { store, actions, system };
}
export type Backseat = ReturnType<typeof createBackseat>;
