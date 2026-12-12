import type { Landscape } from "@little-worlds/schema";

/**
 * A living island (photo journey spec §4): other kite flyers with their kites, walkers and a
 * picnic in every landscape. Hard rule: stationary over time. Everything here is a pure function of
 * the landscape and the ticker time on fixed loops: the same people, the same density, the same
 * loops at every moment of the session. Nothing here can know about the weather, the events or
 * the player (the function takes neither), so nobody holds their hat in the mist or runs from a
 * cloud, and nothing appears after an event. Positions are view units at the middle viewpoint.
 */

export type FigureKind = "flyer" | "kite" | "walker" | "picnic";

export interface Figure {
  id: string;
  kind: FigureKind;
  x: number;
  y: number;
  /** Parallax depth of the layer it stands on (as the ground layers). */
  depth: number;
  /** Walking step / kite sway phase, 0..1 (drawing only). */
  phase: number;
  /** Walkers: facing right. */
  right?: boolean;
  /** Kites: their color (index) and string anchor (the flyer). */
  color?: number;
  anchor?: { x: number; y: number };
}

interface Flyer {
  x: number;
  y: number;
  kiteX: number;
  kiteY: number;
  depth: number;
  color: number;
}
interface Walker {
  /** Path from x0 to x1 and back, at y, in `loopMs`. */
  x0: number;
  x1: number;
  y: number;
  depth: number;
  loopMs: number;
  offset: number;
}

const PEOPLE: Record<Landscape, { flyers: Flyer[]; walkers: Walker[]; picnic: { x: number; y: number; depth: number } }> = {
  // kites stay out of the sky's middle band at every viewpoint (where the player's kite starts),
  // flyers and the picnic clear of the player's flyer, and everyone stands above the button bar
  meadow: {
    flyers: [
      { x: 0.24, y: 0.86, kiteX: 0.16, kiteY: 0.3, depth: 1, color: 0 },
      { x: 0.68, y: 0.72, kiteX: 0.78, kiteY: 0.24, depth: 0.6, color: 1 },
      { x: 0.92, y: 0.86, kiteX: 0.9, kiteY: 0.36, depth: 1, color: 2 },
    ],
    walkers: [
      { x0: 0.05, x1: 0.33, y: 0.89, depth: 1, loopMs: 90_000, offset: 0 },
      { x0: 0.56, x1: 0.95, y: 0.9, depth: 1, loopMs: 120_000, offset: 0.4 },
    ],
    picnic: { x: 0.76, y: 0.89, depth: 1 },
  },
  coast: {
    flyers: [
      { x: 0.26, y: 0.86, kiteX: 0.22, kiteY: 0.32, depth: 1, color: 3 },
      { x: 0.06, y: 0.87, kiteX: 0.05, kiteY: 0.42, depth: 1, color: 0 },
      { x: 0.8, y: 0.86, kiteX: 0.82, kiteY: 0.26, depth: 1, color: 1 },
      { x: 0.9, y: 0.88, kiteX: 0.93, kiteY: 0.36, depth: 1, color: 2 },
    ],
    walkers: [
      { x0: 0.05, x1: 0.4, y: 0.9, depth: 1, loopMs: 100_000, offset: 0.2 },
      { x0: 0.56, x1: 0.92, y: 0.91, depth: 1, loopMs: 80_000, offset: 0.7 },
    ],
    picnic: { x: 0.15, y: 0.9, depth: 1 },
  },
  summit: {
    flyers: [
      { x: 0.24, y: 0.88, kiteX: 0.12, kiteY: 0.28, depth: 1, color: 1 },
      { x: 0.72, y: 0.86, kiteX: 0.78, kiteY: 0.36, depth: 1, color: 3 },
      { x: 0.9, y: 0.88, kiteX: 0.93, kiteY: 0.26, depth: 1, color: 0 },
    ],
    walkers: [
      { x0: 0.04, x1: 0.28, y: 0.9, depth: 1, loopMs: 90_000, offset: 0.5 },
      { x0: 0.55, x1: 0.85, y: 0.91, depth: 1, loopMs: 120_000, offset: 0.1 },
    ],
    picnic: { x: 0.8, y: 0.9, depth: 1 },
  },
};

/** How fast the kites of the other flyers sway (one loop, ms). */
export const SWAY_LOOP_MS = 7_000;
/** A walker's step cycle (ms). */
export const STEP_MS = 900;

const frac = (v: number) => v - Math.floor(v);

/**
 * Every figure of the landscape at ticker time `t` (ms since the scene started). With reduced
 * motion the figures stand still at their t = 0 places.
 */
export function ambientAt(landscape: Landscape, t: number, reducedMotion = false): Figure[] {
  const tt = reducedMotion ? 0 : t;
  const p = PEOPLE[landscape];
  const out: Figure[] = [];
  p.flyers.forEach((f, k) => {
    const sway = frac(tt / SWAY_LOOP_MS + k * 0.29);
    out.push({ id: `flyer${k}`, kind: "flyer", x: f.x, y: f.y, depth: f.depth, phase: 0 });
    out.push({
      id: `kite${k}`,
      kind: "kite",
      x: f.kiteX + Math.sin(sway * 2 * Math.PI) * 0.012,
      y: f.kiteY + Math.cos(sway * 2 * Math.PI) * 0.008,
      depth: f.depth,
      phase: sway,
      color: f.color,
      anchor: { x: f.x, y: f.y - 0.04 },
    });
  });
  p.walkers.forEach((w, k) => {
    // there and back along the path: a triangle wave
    const u = frac(tt / w.loopMs + w.offset);
    const there = u < 0.5;
    const along = there ? u * 2 : 2 - u * 2;
    out.push({
      id: `walker${k}`,
      kind: "walker",
      x: w.x0 + (w.x1 - w.x0) * along,
      y: w.y,
      depth: w.depth,
      phase: frac(tt / STEP_MS + k * 0.5),
      right: there,
    });
  });
  out.push({ id: "picnic", kind: "picnic", x: p.picnic.x, y: p.picnic.y, depth: p.picnic.depth, phase: 0 });
  return out;
}

/**
 * The wonders' idle animations (spec §4): the windmill's sails turn, a pony grazes, the lighthouse's
 * lamp glows, the seals bob, a bird circles the arch, the lake shimmers. Each on its own fixed loop,
 * never faster or slower with the weather or the player.
 */
export const IDLE_LOOP_MS: Readonly<Record<string, number>> = {
  windmill: 24_000,
  ponies: 9_000,
  lighthouse: 6_000,
  seal_rocks: 5_000,
  stone_arch: 12_000,
  mountain_lake: 8_000,
};

/** A wonder's idle phase (0..1) at ticker time `t`; 0 with reduced motion or without a loop. */
export function idlePhase(id: string, t: number, reducedMotion = false): number {
  const loop = IDLE_LOOP_MS[id];
  return loop && !reducedMotion ? frac(t / loop) : 0;
}

/** The number of other kite flyers in a landscape (spec §4: 3–5). */
export const flyersIn = (l: Landscape) => PEOPLE[l].flyers.length;
