import type { Logger } from "@little-worlds/measurement";
import type { PlanningAid, StationId } from "@little-worlds/schema";
import { createContext, useContext } from "react";
import { createStore, type StoreApi } from "zustand/vanilla";

export interface PlanningView {
  /** The aid open now, if any, the station it was opened at and when. */
  open: PlanningAid | null;
  openAt: StationId | null;
  openedAt: number | null;
}

export interface PlanningActions {
  /** Opens an aid (planning_aid_open). One at a time. */
  openAid(aid: PlanningAid, stationId: StationId): void;
  /** Closes it (planning_aid_close with active and wall-clock time). */
  close(): void;
}

export type PlanningState = PlanningView & PlanningActions;
export type PlanningStore = StoreApi<PlanningState>;

/**
 * The planning aids module (workshop PRD §7.3, experimental, default off): at station 3, a plain
 * checklist (dull) and an illustrated blueprint (interesting), each optional, opened and closed by
 * the player. Nothing ever suggests opening them.
 */
export function createPlanningStore({
  logger,
  activeMsBetween,
}: {
  logger: Logger;
  activeMsBetween: (t0: number, t1: number) => number;
}): PlanningStore {
  return createStore<PlanningState>()((set, get) => ({
    open: null,
    openAt: null,
    openedAt: null,

    openAid(aid, stationId) {
      if (get().open) return;
      set({ open: aid, openAt: stationId, openedAt: logger.now() });
      logger.log("planning_aid_open", { aid, stationId });
    },

    close() {
      const { open, openAt, openedAt } = get();
      if (!open || openAt === null || openedAt === null) return;
      const now = logger.now();
      set({ open: null, openAt: null, openedAt: null });
      logger.log("planning_aid_close", {
        aid: open,
        stationId: openAt,
        activeMs: Math.round(activeMsBetween(openedAt, now)),
        ms: Math.round(now - openedAt),
      });
    },
  }));
}

/** The session's planning aids, or null when the module is off. */
export const PlanningContext = createContext<PlanningStore | null>(null);
export const usePlanning = (): PlanningStore | null => useContext(PlanningContext);

/** The station whose project the aids are for (PRD §7.3: before station 3, the birdhouse). */
export const PLANNING_STATION: StationId = 3;

/** The birdhouse plan, the same in both aids (the blueprint draws it, the checklist lists it). */
export const PLAN_STEPS = [
  "Take the ridge piece from the shelf under the window",
  "Saw the walls",
  "Clamp the walls together",
  "Fit the roof with the ridge piece (nails, hammer)",
  "Paint",
] as const;
