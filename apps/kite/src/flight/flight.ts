import type { Landscape, Viewpoint } from "@little-worlds/schema";
import type { Logger } from "@little-worlds/measurement";
import { createStore, type StoreApi } from "zustand/vanilla";

/**
 * Flying the kite (wind traveller PRD §5.2–5.3). The player picks a point in the sky; the kite
 * glides there along a fixed curve whose duration depends only on the distance (no steering, no
 * skill, no crash). A glide is watched: it holds the activity tracker, so watching the kite is
 * never idle. Between viewpoints the view pans for VIEW_MOVE_MS (also watched). Photos are the
 * camera's (camera/album.ts). Nothing here depends on the weather except that a hanging kite (an interruption)
 * ignores new targets: the weather engine counts those clicks.
 */

export { KEY_STEP, SKY_MAX, SKY_MIN, START_POINT, clampSky, type SkyPoint } from "./sky.ts";
import { START_POINT, clampSky, type SkyPoint } from "./sky.ts";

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

export interface FlightState {
  landscape: Landscape;
  viewpoint: Viewpoint;
  /** The kite's resting point (the target of the last glide). */
  at: SkyPoint;
  glide: { from: SkyPoint; to: SkyPoint; startedAt: number; ms: number } | null;
  /** Moving to another viewpoint until this session time. */
  moving: { to: Viewpoint; until: number } | null;
  /** The kite's position now (session time). */
  position: (now: number) => SkyPoint;
  /** The view now: the viewpoint, or between two while the view pans (0..2). */
  viewAt: (now: number) => number;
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
}

export type FlightStore = StoreApi<FlightState> & {
  /** The player chose a point in the sky (pointer or keyboard). */
  target(p: SkyPoint): void;
  /** The interruption began: the kite stops where it is. */
  hang(): void;
  moveTo(v: Viewpoint): void;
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
    viewAt: (now) => {
      const { viewpoint, moving } = get();
      if (!moving) return viewpoint;
      return viewpoint + (moving.to - viewpoint) * ease(1 - (moving.until - now) / VIEW_MOVE_MS);
    },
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
  flight.stop = () => {
    endGlide();
    if (moveTimer !== null) deps.timers.clearTimeout(moveTimer);
    endMoveHold?.();
    endMoveHold = null;
  };
  return flight;
}

const round4 = (v: number) => Math.round(v * 10_000) / 10_000;
