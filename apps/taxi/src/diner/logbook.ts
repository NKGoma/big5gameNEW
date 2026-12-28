import type { Logger, TimerApi } from "@little-worlds/measurement";
import { createStore } from "zustand/vanilla";
import { FEEDBACK } from "./feedback.ts";

export const LOGBOOK_FIELDS = 3;

/** What a page of the logbook asks to confirm: plain facts of the shift. */
export type LogbookPage = readonly { label: string; value: string }[];

/** A page that is not full yet at the end of a break. */
export interface OpenEntry {
  break: number;
  page: LogbookPage;
  /** Fields already written in the break. */
  fields: number;
}

/**
 * The end of the shift: every page put off (or not finished) in a break is filled in now, one after
 * the other. The same fields, the same writing time as in the break.
 */
export function createLogbook(d: {
  entries: readonly OpenEntry[];
  logger: Pick<Logger, "log">;
  now: () => number;
  timers: TimerApi;
  timeScale: number;
  tick(): void;
  onDone(): void;
}) {
  const store = createStore<{ index: number; fields: number; writing: boolean }>()(() => ({
    index: 0,
    fields: d.entries[0]!.fields,
    writing: false,
  }));
  const { getState: get, setState: set } = store;
  let openedAt = d.now();
  let timer: unknown = null;
  const after = (ms: number, fn: () => void) => {
    timer = d.timers.setTimeout(() => {
      timer = null;
      fn();
    }, ms / d.timeScale);
  };
  return {
    store,
    entries: d.entries,
    /** Confirms the open field: it takes a while to write. */
    write() {
      const s = get();
      if (s.writing || s.fields >= LOGBOOK_FIELDS) return;
      d.tick();
      set({ writing: true });
      after(FEEDBACK.writeMs, () => {
        set({ writing: false, fields: get().fields + 1 });
        if (get().fields < LOGBOOK_FIELDS) return;
        const entry = d.entries[get().index]!;
        d.logger.log("logbook_entry", {
          break: entry.break,
          when: "shift_end",
          fields: LOGBOOK_FIELDS - entry.fields,
          ms: Math.round(d.now() - openedAt),
        });
        after(FEEDBACK.settleMs, () => {
          const next = d.entries[get().index + 1];
          if (!next) return d.onDone();
          openedAt = d.now();
          set({ index: get().index + 1, fields: next.fields });
        });
      });
    },
    close() {
      if (timer !== null) d.timers.clearTimeout(timer);
    },
  };
}
export type EndLogbook = ReturnType<typeof createLogbook>;
