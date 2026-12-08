import type { Landscape, Viewpoint } from "@little-worlds/schema";
import type { Logger } from "@little-worlds/measurement";
import { createStore, type StoreApi } from "zustand/vanilla";

/**
 * Flying the kite (wind traveller PRD §5.2–5.3). The player picks a point in the sky; the kite
 * glides there along a fixed curve whose duration depends only on the distance (no steering, no
 * skill, no crash). A glide is watched: it holds the activity tracker, so watching the kite is
 * never idle. Between viewpoints the view pans for VIEW_MOVE_MS (also watched). Pictures go into
 * the journal. Nothing here depends on the weather except that a hanging kite (an interruption)
 * ignores new targets: the weather engine counts those clicks.
 */

/** Sky coordinates: x 0..1 across, y 0..1 down the sky (the sky is the upper part of the view). */
export interface SkyPoint {
  x: number;
  y: number;
}

/** Where a target may be: inside the sky, away from its edges. */
export const SKY_MIN = { x: 0.06, y: 0.08 };
export const SKY_MAX = { x: 0.94, y: 0.9 };
export const START_POINT: SkyPoint = { x: 0.5, y: 0.45 };
/** Moving between viewpoints: a short, calm pan. */
export const VIEW_MOVE_MS = 1_200;

/** Glide duration from distance only: 900 ms plus 2.2 s per sky width. */
export function glideMs(from: SkyPoint, to: SkyPoint): number {
  return Math.round(900 + 2200 * Math.hypot(to.x - from.x, to.y - from.y));
}

/** Smooth start and stop (the same curve for every glide). */
export function ease(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
}

export function clampSky(p: SkyPoint): SkyPoint {
  return {
    x: Math.min(SKY_MAX.x, Math.max(SKY_MIN.x, p.x)),
    y: Math.min(SKY_MAX.y, Math.max(SKY_MIN.y, p.y)),
  };
}

export interface Picture {
  landscape: Landscape;
  viewpoint: Viewpoint;
  /** Where the kite was, to draw it on the journal page. */
  kite: SkyPoint;
}

export interface FlightState {
  landscape: Landscape;
  viewpoint: Viewpoint;
  /** The kite's resting point (the target of the last glide). */
  at: SkyPoint;
  glide: { from: SkyPoint; to: SkyPoint; startedAt: number; ms: number } | null;
  /** Moving to another viewpoint until this session time. */
  moving: { to: Viewpoint; until: number } | null;
  pictures: Picture[];
  /** The kite's position now (session time). */
  position: (now: number) => SkyPoint;
}

export interface FlightDeps {
  logger: Logger;
  now: () => number;
  timers: { setTimeout(fn: () => void, ms: number): unknown; clearTimeout(h: unknown): void };
  /** Starts a watching hold; returns the function that ends it. */
  watch: () => () => void;
  /** A sky click while the kite hangs: true if the weather took it (nothing happens). */
  hanging: () => boolean;
  landscape: Landscape;
  pictures?: Picture[];
}

export type FlightStore = StoreApi<FlightState> & {
  /** The player chose a point in the sky (pointer or keyboard). */
  target(p: SkyPoint): void;
  /** The interruption began: the kite stops where it is. */
  hang(): void;
  moveTo(v: Viewpoint): void;
  picture(): void;
  /** Leaving the landscape: ends any hold. */
  stop(): void;
};

export function createFlight(deps: FlightDeps): FlightStore {
  let endGlideHold: (() => void) | null = null;
  let glideTimer: unknown = null;
  let endMoveHold: (() => void) | null = null;
  let moveTimer: unknown = null;

  const store = createStore<FlightState>()((_set, get) => ({
    landscape: deps.landscape,
    viewpoint: 0,
    at: START_POINT,
    glide: null,
    moving: null,
    pictures: deps.pictures ?? [],
    position: (now) => {
      const g = get().glide;
      if (!g) return get().at;
      const k = ease((now - g.startedAt) / g.ms);
      return { x: g.from.x + (g.to.x - g.from.x) * k, y: g.from.y + (g.to.y - g.from.y) * k };
    },
  }));

  const endGlide = () => {
    if (glideTimer !== null) deps.timers.clearTimeout(glideTimer);
    glideTimer = null;
    endGlideHold?.();
    endGlideHold = null;
  };

  const flight = store as FlightStore;
  flight.target = (raw) => {
    if (deps.hanging()) return;
    const now = deps.now();
    const s = store.getState();
    const from = s.position(now);
    const to = clampSky(raw);
    const ms = glideMs(from, to);
    endGlide();
    deps.logger.log("kite_target", { x: round4(to.x), y: round4(to.y), glideMs: ms });
    store.setState({ at: to, glide: { from, to, startedAt: now, ms } });
    endGlideHold = deps.watch();
    glideTimer = deps.timers.setTimeout(() => {
      endGlide();
      store.setState({ glide: null });
    }, ms);
  };
  flight.hang = () => {
    const now = deps.now();
    const here = store.getState().position(now);
    endGlide();
    store.setState({ at: here, glide: null });
  };
  flight.moveTo = (v) => {
    const s = store.getState();
    if (v === s.viewpoint || s.moving) return;
    deps.logger.log("viewpoint_move", { from: s.viewpoint, to: v });
    store.setState({ moving: { to: v, until: deps.now() + VIEW_MOVE_MS } });
    endMoveHold = deps.watch();
    moveTimer = deps.timers.setTimeout(() => {
      moveTimer = null;
      endMoveHold?.();
      endMoveHold = null;
      store.setState({ viewpoint: v, moving: null });
    }, VIEW_MOVE_MS);
  };
  flight.picture = () => {
    const s = store.getState();
    deps.logger.log("picture_capture", { landscape: s.landscape, viewpoint: s.viewpoint });
    store.setState({
      pictures: [...s.pictures, { landscape: s.landscape, viewpoint: s.viewpoint, kite: s.position(deps.now()) }],
    });
  };
  flight.stop = () => {
    endGlide();
    if (moveTimer !== null) deps.timers.clearTimeout(moveTimer);
    endMoveHold?.();
    endMoveHold = null;
  };
  return flight;
}

const round4 = (v: number) => Math.round(v * 10_000) / 10_000;
