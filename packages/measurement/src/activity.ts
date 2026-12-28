import type { TimerApi } from "./env.ts";

/** Platform hooks the tracker needs; injected so tests can drive it. */
export interface ActivityPlatform {
  /** ms since session start, the same clock as event `t`. */
  now(): number;
  isVisible(): boolean;
  hasFocus(): boolean;
  /** Subscribe to platform signals; returns an unsubscribe function. */
  onInput(fn: () => void): () => void;
  onVisibilityChange(fn: () => void): () => void;
  onFocusChange(fn: (focused: boolean) => void): () => void;
  timers: TimerApi;
}

export type ActivitySignal = { type: "idle_start" } | { type: "idle_end" } | { type: "visibility_change"; visible: boolean };

export interface ActivityTrackerOptions {
  idleThresholdMs: number;
  onSignal: (signal: ActivitySignal) => void;
}

const INPUT_EVENTS = ["pointerdown", "pointermove", "wheel", "touchstart", "touchmove", "keydown"] as const;

export function browserActivityPlatform(now: () => number, timers: TimerApi): ActivityPlatform {
  return {
    now,
    timers,
    isVisible: () => document.visibilityState === "visible",
    hasFocus: () => document.hasFocus(),
    onInput(fn) {
      const opts: AddEventListenerOptions = { capture: true, passive: true };
      for (const t of INPUT_EVENTS) window.addEventListener(t, fn, opts);
      return () => {
        for (const t of INPUT_EVENTS) window.removeEventListener(t, fn, opts);
      };
    },
    onVisibilityChange(fn) {
      document.addEventListener("visibilitychange", fn);
      return () => document.removeEventListener("visibilitychange", fn);
    },
    onFocusChange(fn) {
      const onFocus = () => fn(true);
      const onBlur = () => fn(false);
      window.addEventListener("focus", onFocus);
      window.addEventListener("blur", onBlur);
      return () => {
        window.removeEventListener("focus", onFocus);
        window.removeEventListener("blur", onBlur);
      };
    },
  };
}

/**
 * Decides whether the player is active:
 *   active <=> page visible AND window focused AND an input event in the last idleThresholdMs.
 *
 * Decisions (see OPEN_QUESTIONS.md):
 * - An input-idle period starts `idleThresholdMs` after the last input (the threshold is a
 *   grace period: looking at a painting without touching anything counts as active).
 * - Regaining window focus counts as an input.
 * - idle_start / idle_end are emitted on every active <-> inactive transition, whatever the
 *   cause; visibility_change is emitted in addition when visibility flips.
 * - While the game holds a scripted passive phase (`watch()`: an animation the player watches,
 *   such as a test or a finale), no input is needed to stay active; a hidden page or an
 *   unfocused window still counts as inactive. When the last hold ends, the grace period starts
 *   again from that moment.
 */
export class ActivityTracker {
  private readonly intervals: [number, number][] = [];
  private activeSince: number | null = null;
  private lastInput = 0;
  private visible = true;
  private focused = true;
  private idleTimer: unknown = null;
  private unsubs: (() => void)[] = [];
  private started = false;
  private holds = 0;
  private idleMs: number;

  constructor(
    private readonly platform: ActivityPlatform,
    private readonly opts: ActivityTrackerOptions,
  ) {
    this.idleMs = opts.idleThresholdMs;
  }

  get idleThresholdMs(): number {
    return this.idleMs;
  }

  /**
   * Changes the input-idle threshold from now on (wind traveller: 45 s in the landscapes, where
   * watching the kite needs no input; PRD §5.2). Past intervals are not rewritten.
   */
  setIdleThreshold(ms: number): void {
    if (!(ms > 0)) throw new Error("idle threshold must be positive");
    if (ms === this.idleMs) return;
    if (this.started) this.settle(this.platform.now());
    this.idleMs = ms;
    if (this.started) this.reevaluate();
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    const now = this.platform.now();
    this.lastInput = now;
    this.visible = this.platform.isVisible();
    this.focused = this.platform.hasFocus();
    if (this.computeActive(now)) {
      this.activeSince = now;
      this.armIdleTimer();
    } else {
      this.opts.onSignal({ type: "idle_start" });
    }
    this.unsubs = [
      this.platform.onInput(() => this.handleInput()),
      this.platform.onVisibilityChange(() => this.handleVisibility()),
      this.platform.onFocusChange((f) => this.handleFocus(f)),
    ];
  }

  stop(): void {
    if (!this.started) return;
    const now = this.platform.now();
    this.settle(now);
    if (this.activeSince !== null) {
      this.intervals.push([this.activeSince, now]);
      this.activeSince = null;
    }
    this.clearIdleTimer();
    for (const u of this.unsubs) u();
    this.unsubs = [];
    this.started = false;
  }

  isActive(): boolean {
    this.settle(this.platform.now());
    return this.activeSince !== null;
  }

  /** Active ms that fall within [t0, t1] (session-clock ms). */
  activeMsBetween(t0: number, t1: number): number {
    const now = this.platform.now();
    this.settle(now);
    let sum = 0;
    const spans: [number, number][] = this.activeSince !== null ? [...this.intervals, [this.activeSince, now]] : this.intervals;
    for (const [a, b] of spans) {
      const lo = Math.max(a, t0);
      const hi = Math.min(b, t1);
      if (hi > lo) sum += hi - lo;
    }
    return sum;
  }

  activeMsTotal(): number {
    return this.activeMsBetween(0, this.platform.now());
  }

  /**
   * Starts a scripted passive phase (the player watches; no input is expected). Returns the
   * function that ends it; calling that more than once does nothing. Holds can overlap.
   */
  watch(): () => void {
    let held = true;
    this.settle(this.platform.now());
    this.holds++;
    this.clearIdleTimer();
    if (this.started) this.reevaluate();
    return () => {
      if (!held) return;
      held = false;
      this.holds--;
      if (this.holds === 0) {
        this.lastInput = this.platform.now(); // the grace period starts again
        if (this.started) this.reevaluate();
      }
    };
  }

  // ----- internals -----

  private computeActive(now: number): boolean {
    return this.visible && this.focused && (this.holds > 0 || now - this.lastInput < this.idleMs);
  }

  /**
   * Timers can be delayed (background tabs throttle them), so every read first applies
   * any idle transition that should already have happened, ending the interval at the exact
   * deadline rather than at the late timer tick.
   */
  private settle(now: number): void {
    if (this.activeSince === null || this.holds > 0) return;
    const deadline = this.lastInput + this.idleMs;
    if (now >= deadline) {
      this.endActive(Math.max(this.activeSince, deadline));
    }
  }

  private endActive(at: number): void {
    if (this.activeSince === null) return;
    if (at > this.activeSince) this.intervals.push([this.activeSince, at]);
    this.activeSince = null;
    this.clearIdleTimer();
    this.opts.onSignal({ type: "idle_start" });
  }

  private beginActive(at: number): void {
    if (this.activeSince !== null) return;
    this.activeSince = at;
    this.opts.onSignal({ type: "idle_end" });
    this.armIdleTimer();
  }

  private reevaluate(): void {
    const now = this.platform.now();
    this.settle(now);
    const shouldBeActive = this.computeActive(now);
    if (shouldBeActive && this.activeSince === null) this.beginActive(now);
    else if (!shouldBeActive && this.activeSince !== null) this.endActive(now);
    else if (shouldBeActive) this.armIdleTimer();
  }

  private handleInput(): void {
    const now = this.platform.now();
    // An overdue idle transition (throttled timer) is applied against the previous input first.
    this.settle(now);
    this.lastInput = now;
    if (this.activeSince !== null) {
      // Hot path (pointermove): only move the deadline. The pending timer re-checks
      // lastInput when it fires and re-arms for the remainder.
      if (this.idleTimer === null) this.armIdleTimer();
      return;
    }
    this.reevaluate();
  }

  private handleVisibility(): void {
    const visible = this.platform.isVisible();
    if (visible === this.visible) return;
    this.visible = visible;
    this.opts.onSignal({ type: "visibility_change", visible });
    this.reevaluate();
  }

  private handleFocus(focused: boolean): void {
    if (focused === this.focused) return;
    this.focused = focused;
    if (focused) this.lastInput = this.platform.now();
    this.reevaluate();
  }

  private armIdleTimer(): void {
    this.clearIdleTimer();
    if (this.holds > 0) return; // no input deadline while the player watches
    const delay = Math.max(0, this.lastInput + this.idleMs - this.platform.now());
    this.idleTimer = this.platform.timers.setTimeout(() => {
      this.idleTimer = null;
      this.reevaluate();
    }, delay);
  }

  private clearIdleTimer(): void {
    if (this.idleTimer !== null) {
      this.platform.timers.clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }
}
