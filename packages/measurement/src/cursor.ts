import type { TimerApi } from "./env.ts";

/**
 * Cursor sampler (wind traveller PRD §9; exploratory). Samples the pointer position at `hz` while
 * the game tab is visible and focused and the pointer is inside the game canvas, normalized to the
 * canvas size, and hands the samples on in compressed batches at most once per `batchMs`:
 * the first sample of a batch is absolute, the others are differences, as whole numbers of
 * 1/10 000 of the canvas width or height, and of milliseconds. Deterministic: timers, clock and
 * pointer are injected. Nothing is sampled unless the player consented to cursor tracking (the
 * app does not start the sampler otherwise).
 */
export interface CursorPoint {
  /** 0..1 across the canvas. */
  x: number;
  /** 0..1 down the canvas. */
  y: number;
}

export interface CursorBatch {
  /** Session time of the first sample (ms). */
  t0: number;
  /** Nominal rate (samples per second). */
  hz: number;
  /** ms since the previous sample (the first is 0). */
  dt: number[];
  /** First value absolute, then differences, in 1/10 000 of the canvas width. */
  x: number[];
  /** First value absolute, then differences, in 1/10 000 of the canvas height. */
  y: number[];
}

export const CURSOR_SCALE = 10_000;
export const CURSOR_BATCH_MS = 5_000;

export interface CursorSamplerOptions {
  hz: number;
  timers: TimerApi;
  /** Session time (ms). */
  now: () => number;
  /** The pointer inside the canvas (normalized), or null when it is outside. */
  position: () => CursorPoint | null;
  /** True while the tab is visible and focused. */
  active: () => boolean;
  onBatch: (batch: CursorBatch) => void;
  batchMs?: number;
}

export class CursorSampler {
  private handle: unknown = null;
  private samples: { t: number; x: number; y: number }[] = [];
  private batchStart: number | null = null;
  private readonly batchMs: number;

  constructor(private readonly opts: CursorSamplerOptions) {
    this.batchMs = opts.batchMs ?? CURSOR_BATCH_MS;
  }

  get running(): boolean {
    return this.handle !== null;
  }

  start(): void {
    if (this.handle !== null) return;
    this.handle = this.opts.timers.setInterval(() => this.tick(), 1000 / this.opts.hz);
  }

  /** Stops sampling and sends what is buffered. */
  stop(): void {
    if (this.handle === null) return;
    this.opts.timers.clearInterval(this.handle);
    this.handle = null;
    this.flush();
  }

  /** Sends the buffered samples now (if any). */
  flush(): void {
    if (this.samples.length === 0) return;
    const s = this.samples;
    this.samples = [];
    this.batchStart = null;
    const dt: number[] = [];
    const x: number[] = [];
    const y: number[] = [];
    s.forEach((p, k) => {
      const prev = k > 0 ? s[k - 1]! : null;
      dt.push(prev ? p.t - prev.t : 0);
      x.push(prev ? p.x - prev.x : p.x);
      y.push(prev ? p.y - prev.y : p.y);
    });
    this.opts.onBatch({ t0: s[0]!.t, hz: this.opts.hz, dt, x, y });
  }

  private tick() {
    const now = Math.round(this.opts.now());
    if (this.opts.active()) {
      const p = this.opts.position();
      if (p && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) {
        if (this.batchStart === null) this.batchStart = now;
        this.samples.push({ t: now, x: Math.round(p.x * CURSOR_SCALE), y: Math.round(p.y * CURSOR_SCALE) });
      }
    }
    if (this.batchStart !== null && now - this.batchStart >= this.batchMs) this.flush();
  }
}

/** Decodes a batch back into samples (tests and analysis). */
export function decodeCursorBatch(b: CursorBatch): { t: number; x: number; y: number }[] {
  const out: { t: number; x: number; y: number }[] = [];
  let t = b.t0;
  let x = 0;
  let y = 0;
  for (let k = 0; k < b.dt.length; k++) {
    t += b.dt[k]!;
    x = k === 0 ? b.x[0]! : x + b.x[k]!;
    y = k === 0 ? b.y[0]! : y + b.y[k]!;
    out.push({ t, x: x / CURSOR_SCALE, y: y / CURSOR_SCALE });
  }
  return out;
}

/**
 * The pointer over an element, normalized to its box; null when the pointer is outside it. Returns
 * the reader and a function that removes the listeners.
 */
export function trackPointer(el: HTMLElement): { position: () => CursorPoint | null; dispose: () => void } {
  let last: CursorPoint | null = null;
  const move = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    last = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const leave = () => {
    last = null;
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerdown", move);
  el.addEventListener("pointerleave", leave);
  return {
    position: () => last,
    dispose: () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerdown", move);
      el.removeEventListener("pointerleave", leave);
    },
  };
}
