/** The sky the kite flies in, with no other dependencies (the e2e helpers import it). */

/** Sky coordinates: x 0..1 across, y 0..1 down the sky (the sky is the upper part of the view). */
export interface SkyPoint {
  x: number;
  y: number;
}

/** Where a target may be: inside the sky, away from its edges. */
export const SKY_MIN = { x: 0.06, y: 0.08 };
export const SKY_MAX = { x: 0.94, y: 0.9 };
export const START_POINT: SkyPoint = { x: 0.5, y: 0.45 };
/** Arrow keys move the keyboard target marker this far (a share of the sky). */
export const KEY_STEP = 0.05;

export function clampSky(p: SkyPoint): SkyPoint {
  return {
    x: Math.min(SKY_MAX.x, Math.max(SKY_MIN.x, p.x)),
    y: Math.min(SKY_MAX.y, Math.max(SKY_MIN.y, p.y)),
  };
}
