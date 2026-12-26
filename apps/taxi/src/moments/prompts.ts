import type { Side } from "@little-worlds/schema";
import { createStore } from "zustand/vanilla";
import type { ShiftSystem } from "../shift/shift.ts";
import type { World } from "../sim/world.ts";

/** One key for each answer, from left to right: next to each other and away from the driving keys. */
export const PROMPT_KEYS = ["KeyJ", "KeyK", "KeyL"] as const;
export interface PromptOption {
  id: string;
  label: string;
}
export interface Prompt {
  id: string;
  who: string;
  text: string;
  options: readonly PromptOption[];
}
interface Ask extends Prompt {
  /** Seconds of city time; null: until it is answered. */
  seconds: number | null;
  /** `null`: nobody answered in time. `position`: 0 is the leftmost answer. */
  done(answer: string | null, position: number, latencyMs: number): void;
}

export const sidesOf = (two: { left: PromptOption; right: PromptOption }) => [two.left, two.right] as const;
export const sideAt = (position: number): Side => (position === 0 ? "left" : "right");

/**
 * What someone asks while the player sits in the cab: one question at a time, answered with J, K, L or a
 * click, never blocking the wheel. A question that goes unanswered is gone, without a word about it.
 */
export function createPrompts(world: World, now: () => number) {
  const store = createStore<{ prompt: Prompt | null }>()(() => ({ prompt: null }));
  let open: (Ask & { since: number; from: number }) | null = null;
  const queue: Ask[] = [];
  function show(a: Ask) {
    open = { ...a, since: now(), from: world.t };
    store.setState({ prompt: { id: a.id, who: a.who, text: a.text, options: a.options } });
  }
  function end(answer: string | null) {
    const a = open;
    if (!a) return;
    open = null;
    store.setState({ prompt: null });
    a.done(
      answer,
      a.options.findIndex((o) => o.id === answer),
      Math.round(now() - a.since),
    );
    const next = open ? undefined : queue.shift();
    if (next) show(next);
  }
  return {
    store,
    ask(a: Ask) {
      if (open) queue.push(a);
      else show(a);
    },
    answer(id: string): boolean {
      if (!open?.options.some((o) => o.id === id)) return false;
      end(id);
      return true;
    },
    /** J, K or L. */
    key(code: string): boolean {
      const o = open?.options[PROMPT_KEYS.indexOf(code as (typeof PROMPT_KEYS)[number])];
      return o ? this.answer(o.id) : false;
    },
    /** Takes a question back (the ride is over, the channel is off): nobody answered. */
    drop(id: string) {
      const i = queue.findIndex((q) => q.id === id);
      if (i >= 0) queue.splice(i, 1)[0]!.done(null, -1, 0);
      if (open?.id === id) end(null);
    },
    system: {
      step() {
        if (open && open.seconds !== null && world.t - open.from >= open.seconds) end(null);
      },
    } satisfies ShiftSystem,
  };
}
export type Prompts = ReturnType<typeof createPrompts>;
