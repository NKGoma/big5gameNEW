import type { TimerApi } from "./env.ts";

export interface ActiveClockOptions {
  /** Active ms between two session times (the shared ActivityTracker). */
  activeMsBetween(t0: number, t1: number): number;
  /** Session time (ms since start). */
  now(): number;
  timers: TimerApi;
  /** Clock ms per active ms (1 in research builds; a playtest may speed the clock up). */
  scale?: number;
  /** How often due callbacks are checked, in session ms. Default 100. */
  tickMs?: number;
}

interface Due {
  at: number;
  every: number | null;
  fn: () => void;
  order: number;
}

/**
 * A clock that runs on active time only: it pauses while the player is idle or the tab is hidden
 * (and runs during `watch()` holds). Used for a location's "afternoon": scheduled moments fire at
 * clock times, and samples are taken every n clock ms. Deterministic given the tracker and timers.
 * Callbacks due at the same tick run in clock order, then in the order they were scheduled.
 */
export class ActiveClock {
  private startedAt: number | null = null;
  private frozen: number | null = null;
  private handle: unknown = null;
  private dues: Due[] = [];
  private nextOrder = 0;
  private readonly scale: number;
  private readonly tickMs: number;

  constructor(private readonly opts: ActiveClockOptions) {
    this.scale = opts.scale ?? 1;
    this.tickMs = opts.tickMs ?? 100;
  }

  start(): void {
    if (this.startedAt !== null) return;
    this.startedAt = this.opts.now();
    this.handle = this.opts.timers.setInterval(() => this.tick(), this.tickMs);
  }

  /** Stops the clock where it is: elapsed() stays at its last value, nothing more fires. */
  stop(): void {
    if (this.startedAt === null || this.frozen !== null) return;
    this.frozen = this.elapsed();
    this.opts.timers.clearInterval(this.handle);
    this.dues = [];
  }

  get running(): boolean {
    return this.startedAt !== null && this.frozen === null;
  }

  /** Clock ms since start (active ms × scale). */
  elapsed(): number {
    if (this.frozen !== null) return this.frozen;
    if (this.startedAt === null) return 0;
    return this.opts.activeMsBetween(this.startedAt, this.opts.now()) * this.scale;
  }

  /** Runs fn once the clock reaches `ms`. Returns a cancel function. */
  at(ms: number, fn: () => void): () => void {
    return this.add({ at: ms, every: null, fn, order: this.nextOrder++ });
  }

  /** Runs fn every `ms` of clock time, from now on. Returns a cancel function. */
  every(ms: number, fn: () => void): () => void {
    if (!(ms > 0)) throw new Error("ActiveClock.every needs a positive interval");
    return this.add({ at: this.elapsed() + ms, every: ms, fn, order: this.nextOrder++ });
  }

  private add(due: Due): () => void {
    this.dues.push(due);
    return () => {
      this.dues = this.dues.filter((d) => d !== due);
    };
  }

  /** Checks due callbacks now (also called by the interval). */
  tick(): void {
    if (!this.running) return;
    const now = this.elapsed();
    for (;;) {
      let next: Due | null = null;
      for (const d of this.dues) {
        if (d.at <= now && (!next || d.at < next.at || (d.at === next.at && d.order < next.order))) next = d;
      }
      if (!next) return;
      if (next.every !== null) next.at += next.every;
      else this.dues = this.dues.filter((d) => d !== next);
      next.fn();
      if (!this.running) return;
    }
  }
}
