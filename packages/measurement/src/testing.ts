/** Test doubles for the measurement layer: a manual clock and an activity platform driven by the test. */
import type { ActivityPlatform } from "./activity.ts";
import type { SessionClock, TimerApi } from "./env.ts";

/** A manual clock + timer queue. advance(ms) runs due timers in order. */
export class FakeTime implements TimerApi {
  t = 0;
  private nextId = 1;
  private tasks = new Map<number, { at: number; fn: () => void; every: number | null }>();

  readonly clock: SessionClock = {
    now: () => this.t,
    wallNow: () => new Date(Date.UTC(2026, 11, 4, 12, 0, 0) + this.t),
  };

  setTimeout(fn: () => void, ms: number): unknown {
    const id = this.nextId++;
    this.tasks.set(id, { at: this.t + Math.max(0, ms), fn, every: null });
    return id;
  }
  clearTimeout(h: unknown): void {
    this.tasks.delete(h as number);
  }
  setInterval(fn: () => void, ms: number): unknown {
    const id = this.nextId++;
    this.tasks.set(id, { at: this.t + ms, fn, every: ms });
    return id;
  }
  clearInterval(h: unknown): void {
    this.tasks.delete(h as number);
  }

  advance(ms: number): void {
    const end = this.t + ms;
    for (;;) {
      let next: [number, { at: number; fn: () => void; every: number | null }] | null = null;
      for (const entry of this.tasks) if (entry[1].at <= end && (!next || entry[1].at < next[1].at)) next = entry;
      if (!next) break;
      const [id, task] = next;
      this.t = Math.max(this.t, task.at);
      if (task.every !== null) task.at += task.every;
      else this.tasks.delete(id);
      task.fn();
    }
    this.t = end;
  }
}

/** Activity platform driven by the test. */
export class FakePlatform implements ActivityPlatform {
  visible = true;
  focused = true;
  private inputFns = new Set<() => void>();
  private visFns = new Set<() => void>();
  private focusFns = new Set<(f: boolean) => void>();

  constructor(readonly time: FakeTime) {}

  get timers(): TimerApi {
    return this.time;
  }
  now(): number {
    return this.time.t;
  }
  isVisible(): boolean {
    return this.visible;
  }
  hasFocus(): boolean {
    return this.focused;
  }
  onInput(fn: () => void) {
    this.inputFns.add(fn);
    return () => this.inputFns.delete(fn);
  }
  onVisibilityChange(fn: () => void) {
    this.visFns.add(fn);
    return () => this.visFns.delete(fn);
  }
  onFocusChange(fn: (f: boolean) => void) {
    this.focusFns.add(fn);
    return () => this.focusFns.delete(fn);
  }

  input(): void {
    for (const f of this.inputFns) f();
  }
  setVisible(v: boolean): void {
    this.visible = v;
    for (const f of this.visFns) f();
  }
  setFocused(f: boolean): void {
    this.focused = f;
    for (const fn of this.focusFns) fn(f);
  }
}

/** Animation frames driven by the test: `frame(t)` runs the pending callback at time t. */
export class FakeFrames {
  private pending: ((t: number) => void) | null = null;
  private nextId = 1;
  request(fn: (t: number) => void): unknown {
    this.pending = fn;
    return this.nextId++;
  }
  cancel(): void {
    this.pending = null;
  }
  get waiting(): boolean {
    return this.pending !== null;
  }
  frame(t: number): void {
    const fn = this.pending;
    this.pending = null;
    fn?.(t);
  }
  /** Frames every `dt` ms from `from` (exclusive) to `to` (inclusive); returns the last time. */
  run(from: number, to: number, dt: number): number {
    let t = from;
    while (t + dt <= to + 1e-9) {
      t += dt;
      this.frame(t);
    }
    return t;
  }
}
