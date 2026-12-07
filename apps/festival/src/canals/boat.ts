import type { DockId } from "@little-worlds/schema";
import type { Logger } from "@little-worlds/measurement";
import { createStore } from "zustand/vanilla";
import { canalPointId, locAlong, locPoint, pointAlong, route, travelMs, type CanalLoc, type Point, type Route } from "./graph.ts";

export interface Voyage {
  route: Route;
  /** Session time when it started. */
  startedAt: number;
  travelMs: number;
  /** A dock, or null for a canal point. */
  dock: DockId | null;
}

export interface BoatState {
  /** Where the boat is when not sailing. */
  at: CanalLoc;
  /** The dock it is moored at (null while sailing or on open water). */
  docked: DockId | null;
  voyage: Voyage | null;
  /** Sets sail for a dock or a canal point. Logs dock_leave (when moored) and sail_to. */
  sailTo(target: { dock: DockId } | { point: CanalLoc }, source: "tap" | "keyboard"): void;
  /** Where the boat is now (interpolated while sailing). */
  position(): Point;
}

export interface BoatDeps {
  logger: Logger;
  /** Session time. */
  now: () => number;
  timers: { setTimeout(fn: () => void, ms: number): unknown; clearTimeout(h: unknown): void };
  /** Holds the activity tracker active while the boat sails (the player watches; no input needed). */
  watch?: () => () => void;
  /** Called on arrival at a dock (after dock_arrive is logged). */
  onArrive?: (dock: DockId) => void;
  start?: DockId;
}

/**
 * The lantern boat (festival PRD §4.2): point-and-click only. It steers itself along the canals at
 * a fixed speed, so travel time depends only on the path length; no steering, no collisions, no
 * failure. Logs in its actions (called from handlers) and in its own arrival timer.
 */
export function createBoatStore(deps: BoatDeps) {
  const { logger } = deps;
  let arrival: unknown = null;
  let endWatch: (() => void) | null = null;
  const start = deps.start ?? "square";

  return createStore<BoatState>()((set, get) => ({
    at: { node: start },
    docked: start,
    voyage: null,

    position() {
      const v = get().voyage;
      return v ? pointAlong(v.route, deps.now() - v.startedAt) : locPoint(get().at);
    },

    sailTo(target, source) {
      const s = get();
      const now = deps.now();
      const from: CanalLoc = s.voyage ? locAlong(s.voyage.route, now - s.voyage.startedAt) : s.at;
      const to: CanalLoc = "dock" in target ? { node: target.dock } : target.point;
      const dock = "dock" in target ? target.dock : null;
      if (s.docked !== null && dock === s.docked) return; // already there
      const r = route(from, to);
      if (s.docked !== null) logger.log("dock_leave", { dockId: s.docked });
      const ms = travelMs(r.length);
      logger.log("sail_to", {
        destinationId: dock ?? canalPointId(locPoint(to)),
        source,
        pathLength: Math.round(r.length * 1e4) / 1e4,
        travelMs: ms,
      });
      if (arrival !== null) deps.timers.clearTimeout(arrival);
      if (!endWatch) endWatch = deps.watch?.() ?? null;
      set({ voyage: { route: r, startedAt: now, travelMs: ms, dock }, docked: null });
      arrival = deps.timers.setTimeout(() => {
        arrival = null;
        endWatch?.();
        endWatch = null;
        set({ voyage: null, at: to, docked: dock });
        if (dock) {
          logger.log("dock_arrive", { dockId: dock });
          deps.onArrive?.(dock);
        }
      }, ms);
    },
  }));
}

export type BoatStore = ReturnType<typeof createBoatStore>;
