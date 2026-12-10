import type { Landscape } from "@little-worlds/schema";
import { KEY_STEP, START_POINT, clampSky, type SkyPoint } from "../flight/sky.ts";
import { SKY_SHARE } from "../landscape/geometry.ts";

/**
 * The kite's camera (photo journey spec §3). Pure geometry, shared by the renderer (which draws
 * the subjects and the viewfinder) and the game (which decides whether Snap takes a photo), so
 * what the player sees in the frame is exactly what counts.
 *
 * View units: x 0..1 across the visible scene, y 0..1 down the whole view (the sky is the upper
 * SKY_SHARE of it). A subject's box is given at the middle viewpoint; at viewpoint v it shifts by
 * -(v - 1) × PARALLAX × depth, as the ground layers do.
 */

/** How far the ground shifts between neighboring viewpoints, for a subject at depth 1. */
export const PARALLAX = 0.16;
/** The viewfinder: a fixed rectangle beneath the kite (view units). */
export const FRAME_W = 0.26;
export const FRAME_H = 0.3;
export const FRAME_GAP = 0.03;
/** Snap takes a photo when a subject is at least this share inside the frame (spec §3; TO VERIFY). */
export const IN_FRAME_MIN = 0.6;

export type SubjectType = "wonder" | "bonus";

export interface Subject {
  id: string;
  type: SubjectType;
  landscape: Landscape;
  /** Box at the middle viewpoint, view units. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Parallax depth of the layer it stands on (0 far … 1 near). */
  depth: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The subject's box on screen at a (possibly fractional) viewpoint. */
export function subjectBox(s: Subject, view: number): Box {
  return { x: s.x - (view - 1) * PARALLAX * s.depth, y: s.y, w: s.w, h: s.h };
}

/** The viewfinder for a kite at a sky point: centered under it, clamped inside the view. */
export function frameBox(kite: SkyPoint): Box {
  const cx = kite.x;
  const top = kite.y * SKY_SHARE + FRAME_GAP;
  const x = Math.min(1 - FRAME_W, Math.max(0, cx - FRAME_W / 2));
  const y = Math.min(1 - FRAME_H, top);
  return { x, y, w: FRAME_W, h: FRAME_H };
}

/** Share of the subject's box inside the frame (0..1). */
export function inFramePct(subject: Box, frame: Box): number {
  const ox = Math.max(0, Math.min(subject.x + subject.w, frame.x + frame.w) - Math.max(subject.x, frame.x));
  const oy = Math.max(0, Math.min(subject.y + subject.h, frame.y + frame.h) - Math.max(subject.y, frame.y));
  return (ox * oy) / (subject.w * subject.h);
}

export interface InFrame {
  subject: Subject;
  pct: number;
}

/**
 * The subject Snap would photograph: the one most inside the frame, if at least IN_FRAME_MIN.
 * Ties go to the wonder, then to the first listed. `hidden`: subjects that cannot be photographed
 * now (a wonder under the interruption's mist).
 */
export function bestInFrame(
  subjects: readonly Subject[],
  kite: SkyPoint,
  view: number,
  hidden: ReadonlySet<string> = new Set(),
): InFrame | null {
  const frame = frameBox(kite);
  let best: InFrame | null = null;
  for (const s of subjects) {
    if (hidden.has(s.id)) continue;
    const pct = inFramePct(subjectBox(s, view), frame);
    if (pct < IN_FRAME_MIN) continue;
    if (
      !best ||
      pct > best.pct + 1e-9 ||
      (Math.abs(pct - best.pct) <= 1e-9 && s.type === "wonder" && best.subject.type !== "wonder")
    )
      best = { subject: s, pct };
  }
  return best;
}

/** The most-inside subject whatever its share (for logging a snap that took no photo). */
export function nearestInFrame(subjects: readonly Subject[], kite: SkyPoint, view: number): InFrame | null {
  const frame = frameBox(kite);
  let best: InFrame | null = null;
  for (const s of subjects) {
    const pct = inFramePct(subjectBox(s, view), frame);
    if (pct > 0 && (!best || pct > best.pct)) best = { subject: s, pct };
  }
  return best;
}

/**
 * A sky point and viewpoint that frame the subject fully (used by the test bots and the keyboard
 * help; the player frames by eye). The kite sits above the subject's middle.
 */
export function aimFor(s: Subject): { viewpoint: 0 | 1 | 2; kite: SkyPoint } | null {
  for (const v of [1, 0, 2] as const) {
    const b = subjectBox(s, v);
    const cx = b.x + b.w / 2;
    if (cx < FRAME_W / 2 || cx > 1 - FRAME_W / 2) continue;
    // the frame's top just above the subject (or as low as the kite can go)
    const top = Math.max(0, b.y + b.h / 2 - FRAME_H / 2);
    const ky = (top - FRAME_GAP) / SKY_SHARE;
    const kite = { x: cx, y: Math.min(0.9, Math.max(0.08, ky)) };
    if (inFramePct(b, frameBox(kite)) >= 0.95) return { viewpoint: v, kite };
  }
  return null;
}

/**
 * The same aim on the keyboard marker's grid (arrow keys move it by KEY_STEP from START_POINT,
 * clamped to the sky): how many presses right and down, and where the kite ends up. Keyboard-only
 * players can frame every wonder this way (camera.test.ts).
 */
export function keyboardAim(s: Subject): { viewpoint: 0 | 1 | 2; right: number; down: number; kite: SkyPoint } | null {
  const aim = aimFor(s);
  if (!aim) return null;
  const right = Math.round((aim.kite.x - START_POINT.x) / KEY_STEP);
  const down = Math.round((aim.kite.y - START_POINT.y) / KEY_STEP);
  const kite = clampSky({ x: START_POINT.x + right * KEY_STEP, y: START_POINT.y + down * KEY_STEP });
  return { viewpoint: aim.viewpoint, right, down, kite };
}
