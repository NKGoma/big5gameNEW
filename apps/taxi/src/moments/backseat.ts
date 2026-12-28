import type { FareMoment } from "@little-worlds/schema";
import { createStore } from "zustand/vanilla";
import { OFFICES, edgeId, farePlan, itemWays, placeAt, type ItemWays } from "../city/plan.ts";
import { COPY } from "../copy.ts";
import { momentOf } from "../script/script.ts";
import { ENTERED, inZone, type ShiftSystem } from "../shift/shift.ts";
import type { CabAction } from "./actions.ts";
import type { MomentDeps } from "./types.ts";

type Item = Extract<FareMoment, { kind: "forgotten_item" }>["item"];
export interface BackseatState {
  litter: boolean;
  item: Item | null;
  /** The map shows two ways to the next pickup, and the player has not taken one yet. */
  ways: ItemWays | null;
  /** Left at the office a moment ago. */
  left: Item | null;
}

/** Seconds the plain line about an item left at the office stays. */
const LEFT_S = 3;

/**
 * The back seat after a drop-off (v2 PRD §6.2, §6.3): litter to tidy up, or something a passenger left
 * behind. With an item in the cab, the GPS shows two lines to the next pickup, both alike: straight
 * there, and past the lost-and-found office, where it is dropped off in passing. The lines differ only
 * on streets every player has driven, and this is no scored choice of route. Litter and item last until
 * the next passenger gets in; then they are gone, without a word.
 */
export function createBackseat(d: MomentDeps) {
  const store = createStore<BackseatState>()(() => ({ litter: false, item: null, ways: null, left: null }));
  const get = store.getState;
  let fare = 0;
  let since = 0;
  let shownAt = 0;
  let leftUntil = 0;
  let office = "";
  const place = () => OFFICES.find((o) => o.id === office)!;
  const clear = () => {
    store.setState({ litter: false, item: null, ways: null });
    d.view.markers = d.view.markers.filter((m) => m.kind !== "box");
    d.shift.goPast(null);
  };

  /** Which line the cab is on: the first street it has entered after the two part. */
  function taken(ways: ItemWays): "direct" | "via_office" | "other" | null {
    const r = d.world.road;
    if (!r) return null;
    const { id, a, length } = r.edge;
    if (ways.before.includes(id)) {
      if (!ways.behind) return null;
      const from = farePlan(fare).destination;
      const along = a === from.from ? r.s : length - r.s;
      return along < from.f * length - ENTERED ? "via_office" : null;
    }
    if (Math.min(r.s, length - r.s) < ENTERED) return null;
    return id === ways.ahead ? "direct" : id === edgeId(place().from, place().to) ? "via_office" : "other";
  }
  function take(ways: ItemWays) {
    const line = taken(ways);
    if (!line) return;
    store.setState({ ways: null });
    d.logger.log("item_line", { fare, office, line, latencyMs: Math.round(d.now() - shownAt) });
    if (line === "other") return d.shift.newWay();
    d.view.lines = [{ path: line === "direct" ? ways.direct : ways.viaOffice, main: true }];
    if (line === "via_office") d.shift.goPast({ place: place(), rest: ways.afterOffice });
  }

  const tidy: CabAction = {
    id: "tidy",
    label: COPY.actions.tidy,
    seconds: 5,
    here: () => get().litter,
    done() {
      d.logger.log("litter_cleaned", { fare, latencyMs: Math.round(d.now() - since) });
      d.sounds.door();
      clear();
    },
  };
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
    approach(next) {
      if (!get().item) return;
      const plan = farePlan(next);
      const ways = itemWays(farePlan(fare).destination, plan.approach, plan.pickup, place());
      shownAt = d.now();
      store.setState({ ways });
      d.view.lines = [
        { path: ways.direct, main: true },
        { path: ways.viaOffice, main: true },
      ];
    },
    step() {
      const { item, ways, left } = get();
      if (left && d.world.t > leftUntil) store.setState({ left: null });
      if (!item || d.shift.store.getState().stage !== "to_pickup") return;
      if (ways) take(ways);
      if (!inZone(d.world, place(), 120)) return;
      d.logger.log("item_returned", { fare, item, office, detourMs: Math.round(d.now() - since) });
      leftUntil = d.world.t + LEFT_S;
      clear();
      store.setState({ left: item });
    },
    pickup: clear,
  };
  return { store, tidy, system };
}
export type Backseat = ReturnType<typeof createBackseat>;
