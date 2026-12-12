/**
 * Rendering quality as a session covariate (not a measured behavior). A game that stutters on a
 * slow laptop changes how people play (fewer activities, slower choices), which could look like
 * personality, so every session logs how smoothly it ran and the analysis flags sessions that ran
 * badly (`low_fps`).
 *
 * The sampler watches animation frames and, for every `windowMs` of active play (frames while the
 * player is idle or the tab is hidden do not count), logs the median frame rate of that window.
 * The median of the per-frame rates is 1000 / the median frame interval. A gap longer than
 * `maxGapMs` between two frames is treated as a pause (a hidden tab, a sleeping laptop), not as a
 * slow frame. A window still open when the session ends is dropped. Deterministic: frames and
 * activity are injected.
 */
export interface FrameSource {
  /** Calls fn on the next animation frame with a timestamp in ms. Returns a handle. */
  request(fn: (t: number) => void): unknown;
  cancel(handle: unknown): void;
}

export interface PerfSample {
  /** Median frame rate over the window (frames per second, one decimal). */
  medianFps: number;
  /** Frames counted in the window. */
  frames: number;
  /** Active ms the window covered (≥ windowMs). */
  windowMs: number;
}

export interface PerfSamplerOptions {
  frames: FrameSource;
  /** True while the player is active (the shared ActivityTracker). */
  isActive: () => boolean;
  onSample: (s: PerfSample) => void;
  /** Active ms per sample. Default 10 000. */
  windowMs?: number;
  /** A longer gap between frames is a pause, not a frame. Default 1 000. */
  maxGapMs?: number;
}

export const PERF_WINDOW_MS = 10_000;
export const PERF_MAX_GAP_MS = 1_000;

export class PerfSampler {
  private handle: unknown = null;
  private running = false;
  private last: number | null = null;
  private intervals: number[] = [];
  private covered = 0;
  private readonly windowMs: number;
  private readonly maxGapMs: number;

  constructor(private readonly opts: PerfSamplerOptions) {
    this.windowMs = opts.windowMs ?? PERF_WINDOW_MS;
    this.maxGapMs = opts.maxGapMs ?? PERF_MAX_GAP_MS;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = null;
    this.handle = this.opts.frames.request(this.onFrame);
  }

  /** Stops sampling; the open window is dropped. */
  stop(): void {
    if (!this.running) return;
    this.running = false;
    this.opts.frames.cancel(this.handle);
    this.handle = null;
    this.last = null;
    this.intervals = [];
    this.covered = 0;
  }

  private readonly onFrame = (t: number) => {
    if (!this.running) return;
    const prev = this.last;
    this.last = t;
    if (!this.opts.isActive()) {
      this.last = null; // the next active frame starts a new interval
    } else if (prev !== null) {
      const dt = t - prev;
      if (dt > 0 && dt <= this.maxGapMs) {
        this.intervals.push(dt);
        this.covered += dt;
        if (this.covered >= this.windowMs - 1e-6) this.emit(); // frame times are floats
      }
    }
    this.handle = this.opts.frames.request(this.onFrame);
  };

  private emit() {
    const sorted = [...this.intervals].sort((a, b) => a - b);
    const n = sorted.length;
    const mid = n % 2 === 1 ? sorted[(n - 1) / 2]! : (sorted[n / 2 - 1]! + sorted[n / 2]!) / 2;
    this.opts.onSample({
      medianFps: Math.round((1000 / mid) * 10) / 10,
      frames: n,
      windowMs: Math.round(this.covered),
    });
    this.intervals = [];
    this.covered = 0;
  }
}

/** The browser's animation frames, or null where there are none (node tests). */
export function browserFrameSource(): FrameSource | null {
  const g = globalThis as {
    requestAnimationFrame?: (fn: (t: number) => void) => number;
    cancelAnimationFrame?: (h: number) => void;
  };
  if (typeof g.requestAnimationFrame !== "function" || typeof g.cancelAnimationFrame !== "function") return null;
  const raf = g.requestAnimationFrame.bind(globalThis);
  const caf = g.cancelAnimationFrame.bind(globalThis);
  return { request: (fn) => raf(fn), cancel: (h) => caf(h as number) };
}
