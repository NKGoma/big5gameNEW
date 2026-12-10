import type { SvoPayoff } from "@little-worlds/schema";
import type { Logger } from "@little-worlds/measurement";
import { createStore } from "zustand/vanilla";
import { itemOptionIndex, shownOptions, svoPlan, type Direction, type SvoPlan } from "./svo.ts";

export interface DockDeps {
  logger: Logger;
  /** Session time. */
  now: () => number;
  seed: number;
  /** Called after the sixth manifest (svo_paid_item logged). */
  onDone?: (paid: { item: number; self: number; other: number }) => void;
}

export interface Manifest {
  item: number;
  /** 1..6 */
  order: number;
  direction: Direction;
  options: SvoPayoff[];
}

export interface DockState {
  plan: SvoPlan;
  /** The manifest on screen (null before start and after the sixth). */
  manifest: Manifest | null;
  /** The option selected (as shown), null until the player picks one: never preselected. */
  selected: number | null;
  changes: number;
  shownAt: number;
  /** Answers by item: the payoff chosen. */
  answers: Record<number, SvoPayoff>;
  done: boolean;
  /** Shows the first manifest. Call once, from a handler. */
  start(): void;
  select(shownIndex: number): void;
  /** "Dispatch cargo": logs the answer and shows the next manifest. */
  dispatch(): void;
}

/**
 * The trading dock (PRD §6.3): six SVO manifests in the participant's seeded order and direction,
 * nine options each, none preselected, "Dispatch cargo" to confirm, no going back. The paid item
 * is drawn by seed (the participant is told before the first manifest) and logged at the end.
 */
export function createDock(deps: DockDeps) {
  const plan = svoPlan(deps.seed);
  const manifestAt = (k: number): Manifest => {
    const item = plan.order[k]!;
    const direction = plan.directions[item]!;
    return { item, order: k + 1, direction, options: shownOptions(item, direction) };
  };

  const store = createStore<DockState>()((set, get) => {
    const show = (k: number) => {
      const m = manifestAt(k);
      deps.logger.log("svo_item_shown", { item: m.item, order: m.order, direction: m.direction, options: m.options });
      set({ manifest: m, selected: null, changes: 0, shownAt: deps.now() });
    };
    return {
      plan,
      manifest: null,
      selected: null,
      changes: 0,
      shownAt: 0,
      answers: {},
      done: false,
      start() {
        if (get().manifest || get().done) return;
        show(0);
      },
      select(i) {
        const { manifest, selected, changes } = get();
        if (!manifest || i < 0 || i > 8 || i === selected) return;
        set({ selected: i, changes: selected === null ? changes : changes + 1 });
      },
      dispatch() {
        const { manifest: m, selected, changes, shownAt, answers } = get();
        if (!m || selected === null) return;
        const payoff = m.options[selected]!;
        deps.logger.log("svo_item_answer", {
          item: m.item,
          order: m.order,
          direction: m.direction,
          optionIndex: selected,
          itemOptionIndex: itemOptionIndex(selected, m.direction),
          self: payoff.self,
          other: payoff.other,
          changes,
          latencyMs: Math.round(deps.now() - shownAt),
        });
        const next = { ...answers, [m.item]: payoff };
        if (m.order < 6) {
          set({ answers: next });
          show(m.order);
          return;
        }
        const paid = { item: plan.paidItem, ...next[plan.paidItem]! };
        deps.logger.log("svo_paid_item", paid);
        set({ answers: next, manifest: null, selected: null, done: true });
        deps.onDone?.(paid);
      },
    };
  });
  return store;
}

export type DockStore = ReturnType<typeof createDock>;
