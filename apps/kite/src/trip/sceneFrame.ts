import type { Landscape } from "@little-worlds/schema";
import type { SkyPoint } from "../flight/flight.ts";
import { VIEW_MOVE_MS, ease } from "../flight/flight.ts";
import type { TripState } from "./trip.ts";
import type { CueVisual } from "../weather/engine.ts";

/** What the renderer draws at one moment: computed from the trip's state, never logged. */
export interface SceneFrame {
  landscape: Landscape;
  view: number;
  kite: SkyPoint;
  hang: number;
  /** The cue's change in the sky: how far in (0..1), its size, and how it looks. */
  clouds: { amount: number; size: number; visual: CueVisual };
  glow: number;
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
export function createFramer() {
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

    let view: number = f.viewpoint;
    if (f.moving) {
      const k = ease(1 - (f.moving.until - now) / VIEW_MOVE_MS);
      view = f.viewpoint + (f.moving.to - f.viewpoint) * k;
    }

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

    return { landscape: s.landscape, view, kite: f.position(now), hang: Math.max(0, hang), clouds, glow };
  };
}
