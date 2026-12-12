import type { Landscape } from "@little-worlds/schema";
import type { SkyPoint } from "../flight/flight.ts";
import { ease } from "../flight/flight.ts";
import type { TripState } from "./trip.ts";
import type { CueVisual } from "../weather/engine.ts";
import { bestInFrame } from "../camera/camera.ts";
import { subjectsOf } from "../camera/subjects.ts";

/** What the renderer draws at one moment: computed from the trip's state, never logged. */
export interface SceneFrame {
  landscape: Landscape;
  view: number;
  kite: SkyPoint;
  hang: number;
  /** The cue's change in the sky: how far in (0..1), its size, and how it looks. */
  clouds: { amount: number; size: number; visual: CueVisual };
  glow: number;
  /** A subject is in the viewfinder (Snap would take a photo). */
  framed: boolean;
  /** Subjects under the interruption's mist, 0..1 (photo journey spec §5.2). */
  covered: Record<string, number>;
  /** Golden light on a wonder after a pleasant resolution, 0..1. */
  spotlight: { id: string; amount: number } | null;
}

/** Cloud bank fade-out after the resolution (landscape clock ms). */
export const CLOUD_FADE_OUT_MS = 3_000;
/** The kite drops gently into its resting place and lifts out of it (clock ms). */
export const HANG_IN_MS = 700;
export const HANG_OUT_MS = 1_200;
const GLOW_RAMP_MS = 3_000;

/**
 * Keeps the little memory the picture needs (when the cloud bank or the hang ended) and turns the
 * trip's state into a SceneFrame. All times are the landscape clock's, so pausing freezes the sky.
 */
export function createFramer(hidden: () => ReadonlySet<string> = () => new Set()) {
  let lastCue: { size: number; visual: CueVisual; endedAt: number; amount: number } | null = null;
  let lastHang: { endedAt: number } | null = null;
  let seenLandscape: Landscape | null = null;

  return (s: TripState, now: number): SceneFrame => {
    if (s.landscape !== seenLandscape) {
      seenLandscape = s.landscape;
      lastCue = null;
      lastHang = null;
    }
    const f = s.flight.getState();
    const w = s.weather.store.getState();
    const t = s.clock.elapsed();
    const scale = Math.max(1, s.clock.scale);

    const view = f.viewAt(now);

    let clouds: SceneFrame["clouds"] = { amount: 0, size: 0, visual: "clouds" };
    if (w.cue) {
      const amount = Math.min(1, (t - w.cue.since) / w.cue.fadeInMs);
      clouds = { amount, size: w.cue.size, visual: w.cue.visual };
      lastCue = { size: w.cue.size, visual: w.cue.visual, endedAt: -1, amount };
    } else if (lastCue) {
      if (lastCue.endedAt < 0) lastCue.endedAt = t;
      const left = lastCue.amount * (1 - (t - lastCue.endedAt) / (CLOUD_FADE_OUT_MS * scale));
      if (left > 0) clouds = { amount: left, size: lastCue.size, visual: lastCue.visual };
      else lastCue = null;
    }

    let hang = 0;
    if (w.interruption) {
      hang = ease((t - w.interruption.since) / (HANG_IN_MS * scale));
      lastHang = { endedAt: -1 };
    } else if (lastHang) {
      if (lastHang.endedAt < 0) lastHang.endedAt = t;
      hang = 1 - ease((t - lastHang.endedAt) / (HANG_OUT_MS * scale));
      if (hang <= 0) lastHang = null;
    }

    let glow = 0;
    if (w.glow && w.glow.until > t) glow = Math.min(1, (w.glow.until - t) / (GLOW_RAMP_MS * scale));
    const spotlight = w.glow && glow > 0 ? { id: w.glow.target, amount: glow } : null;

    const kite = f.position(now);
    const gone = hidden();
    // the mist drifts over the target as the kite drops (snap is blocked from the first moment) and
    // lifts at once when the wind is back
    const covered: Record<string, number> = {};
    for (const id of gone)
      covered[id] = w.interruption ? Math.max(0.35, ease((t - w.interruption.since) / (HANG_IN_MS * scale))) : 1;
    const framed = bestInFrame(subjectsOf(s.landscape), kite, view, gone) !== null;
    return { landscape: s.landscape, view, kite, hang: Math.max(0, hang), clouds, glow, framed, covered, spotlight };
  };
}
