import type { Point } from "../../stations/types.ts";

/**
 * Optional sanding (workshop PRD §7.2): drag strokes over the finished toy. Pure and
 * deterministic: the station store counts strokes, the screen feeds it pointer positions.
 */

/** Strokes after which the surface stops changing (PRD §7.2: "saturating after about 30 strokes"). */
export const SANDING_SATURATION = 30;
/** A stroke is one pass in one direction across the toy of at least this length (scene % of width). */
export const STROKE_MIN = 3;
/** Sanding leaves scraps: this many every `SCRAPS_EVERY` strokes, until saturation (6 in all, like one sawing step). */
export const SANDING_SCRAPS = 2;
export const SCRAPS_EVERY = 10;
/** At most one sanding_stroke event per this many ms (PRD §9: debounced per 500 ms). */
export const STROKE_LOG_MS = 500;

/** How smooth the toy looks after `strokes` strokes: 0 (as built) to 1 (saturated). Linear, then flat. */
export function smoothness(strokes: number): number {
  return Math.min(strokes, SANDING_SATURATION) / SANDING_SATURATION;
}

/** Scraps that sanding has put down after `strokes` strokes in all. */
export function sandingScrapsAfter(strokes: number): number {
  return Math.floor(Math.min(strokes, SANDING_SATURATION) / SCRAPS_EVERY) * SANDING_SCRAPS;
}

/** Movement back of less than this (scene %) is hand jitter, not a turn. */
const TURN_MIN = 0.6;

/**
 * Turns pointer positions into strokes: back and forth across the toy, horizontally. A pass
 * counts once it has gone `STROKE_MIN` in one direction; turning back (by more than jitter)
 * starts the next pass at the turning point. Positions outside `area` end the current pass (it
 * already counted if it was long enough).
 */
export class StrokeCounter {
  /** Where the current pass started, and its furthest point so far. */
  private anchor: number | null = null;
  private extreme = 0;
  private dir: -1 | 0 | 1 = 0;
  private counted = false;

  constructor(private readonly area: { x: number; y: number; w: number; h: number }) {}

  /** Feeds one pointer position; returns how many new strokes it completed (0 or 1). */
  feed(p: Point): number {
    const a = this.area;
    if (p.x < a.x || p.x > a.x + a.w || p.y < a.y || p.y > a.y + a.h) {
      this.reset();
      return 0;
    }
    if (this.anchor === null) {
      this.anchor = this.extreme = p.x;
      return 0;
    }
    if (this.dir === 0) {
      const d = p.x - this.anchor;
      if (Math.abs(d) < TURN_MIN) return 0;
      this.dir = d > 0 ? 1 : -1;
      this.extreme = p.x;
    } else if ((p.x - this.extreme) * this.dir > 0) {
      this.extreme = p.x;
    } else if ((this.extreme - p.x) * this.dir >= TURN_MIN) {
      // turned back: the next pass starts at the turning point
      this.anchor = this.extreme;
      this.dir = this.dir === 1 ? -1 : 1;
      this.extreme = p.x;
      this.counted = false;
    }
    if (!this.counted && Math.abs(this.extreme - this.anchor) >= STROKE_MIN) {
      this.counted = true;
      return 1;
    }
    return 0;
  }

  reset(): void {
    this.anchor = null;
    this.dir = 0;
    this.counted = false;
  }
}
