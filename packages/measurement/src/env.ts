/**
 * Everything time- and platform-dependent that the measurement layer touches, behind one
 * interface so tests can drive it deterministically.
 */
export interface TimerApi {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

export interface SessionClock {
  /** ms since session start (monotonic). */
  now(): number;
  /** wall-clock time, for the ISO `wall` field. */
  wallNow(): Date;
}

export function createSessionClock(
  perfNow: () => number = () => performance.now(),
  dateNow: () => number = Date.now,
): SessionClock {
  const origin = perfNow();
  return {
    now: () => Math.max(0, perfNow() - origin),
    wallNow: () => new Date(dateNow()),
  };
}

export const browserTimers: TimerApi = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>),
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (h) => globalThis.clearInterval(h as ReturnType<typeof setInterval>),
};
