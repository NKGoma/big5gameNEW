import { createStore } from "zustand/vanilla";
import type { ShiftSystem } from "../shift/shift.ts";
import { STEP_S } from "../sim/car.ts";
import { stopped, type World } from "../sim/world.ts";

/**
 * What the player can do next to the cab with E: stop, press E, and it takes a few seconds in which
 * the cab stands still (v2 PRD §6). Things at a place come before things in the cab.
 */
export interface CabAction {
  id: string;
  label: string;
  seconds: number;
  /** Is it possible here and now? (The cab stands still.) */
  here(): boolean;
  /** E works while the cab is rolling, and nothing keeps it there. */
  rolling?(): boolean;
  done(): void;
}
export interface ActionState {
  /** What E does here; `stopped`: the cab stands still, or need not: it does it right now. */
  ready: { id: string; label: string; stopped: boolean } | null;
  /** What is being done, and how far it is (0 to 1). */
  doing: { id: string; label: string; share: number } | null;
}

export function createActions(world: World, free: () => boolean, begun: (id: string) => void = () => {}) {
  const store = createStore<ActionState>()(() => ({ ready: null, doing: null }));
  const list: CabAction[] = [];
  let current: { action: CabAction; s: number } | null = null;
  const possible = () => (!current && free() && !world.hold && !world.stuck ? (list.find((a) => a.here()) ?? null) : null);

  return {
    store,
    /** The earlier an action is added, the sooner E means it. */
    add: (...a: CabAction[]) => void list.push(...a),
    /** E. */
    use(): boolean {
      const action = possible();
      if (action?.rolling?.()) {
        action.done();
        return true;
      }
      if (!action || !stopped(world)) return false;
      current = { action, s: 0 };
      world.stuck = true;
      begun(action.id);
      store.setState({ ready: null, doing: { id: action.id, label: action.label, share: 0 } });
      return true;
    },
    system: {
      step() {
        if (current) {
          current.s += STEP_S;
          const { action, s } = current;
          if (s >= action.seconds) {
            current = null;
            world.stuck = false;
            store.setState({ doing: null });
            action.done();
          } else if (world.tick % 6 === 0)
            store.setState({ doing: { id: action.id, label: action.label, share: s / action.seconds } });
          return;
        }
        if (world.tick % 6 !== 0) return;
        const a = possible();
        const was = store.getState().ready;
        const still = stopped(world) || a?.rolling?.() === true;
        if (a?.id !== was?.id || (a && was?.stopped !== still))
          store.setState({ ready: a ? { id: a.id, label: a.label, stopped: still } : null });
      },
    } satisfies ShiftSystem,
  };
}
export type Actions = ReturnType<typeof createActions>;
