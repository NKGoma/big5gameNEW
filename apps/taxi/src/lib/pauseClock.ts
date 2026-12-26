import type { TimerApi } from "@little-worlds/measurement";

interface Due {
  fn: () => void;
  /** Clock time when it is due. */
  at: number;
  /** Repeats after this many ms. */
  every: number | null;
  handle: unknown;
}

/**
 * The game's own time: session time without the pauses. Latencies, durations and every timer of the
 * game run on it, so the pause menu stops everything and changes nothing (v2 PRD §1.8).
 */
export function createPauseClock(timers: TimerApi, sessionNow: () => number) {
  const dues = new Set<Due>();
  let pausedAt: number | null = null;
  let away = 0;
  const now = () => (pausedAt ?? sessionNow()) - away;
  const arm = (d: Due) => {
    d.handle = timers.setTimeout(
      () => {
        if (d.every === null) dues.delete(d);
        else {
          d.at += d.every;
          arm(d);
        }
        d.fn();
      },
      Math.max(0, d.at - now()),
    );
  };
  const add = (fn: () => void, ms: number, every: number | null) => {
    const d: Due = { fn, at: now() + ms, every, handle: null };
    dues.add(d);
    if (pausedAt === null) arm(d);
    return d;
  };
  const drop = (h: unknown) => {
    const d = h as Due | null;
    if (!d || !dues.delete(d)) return;
    timers.clearTimeout(d.handle);
  };
  const api: TimerApi = {
    setTimeout: (fn, ms) => add(fn, ms, null),
    setInterval: (fn, ms) => add(fn, ms, ms),
    clearTimeout: drop,
    clearInterval: drop,
  };
  return {
    now,
    timers: api,
    get paused() {
      return pausedAt !== null;
    },
    pause() {
      if (pausedAt !== null) return;
      pausedAt = sessionNow();
      for (const d of dues) timers.clearTimeout(d.handle);
    },
    /** Returns how long the pause was. */
    resume(): number {
      if (pausedAt === null) return 0;
      const ms = sessionNow() - pausedAt;
      away += ms;
      pausedAt = null;
      for (const d of dues) arm(d);
      return ms;
    },
  };
}
export type PauseClock = ReturnType<typeof createPauseClock>;
