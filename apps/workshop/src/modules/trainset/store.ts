import type { Logger } from "@little-worlds/measurement";
import type { StationId, TrainSetAction } from "@little-worlds/schema";
import { createContext, useContext } from "react";
import { createStore, type StoreApi } from "zustand/vanilla";

/** The two ways round the layout: the big loop, or through the little station on the branch. */
export type Route = "loop" | "branch";

export interface TrainSetView {
  /** The train set has been delivered (station 2, right after the wheels step). */
  arrived: boolean;
  /** The player is at the train set now. */
  open: boolean;
  /** The station the player went to the train set from (while open). */
  openFrom: StationId | null;
  /** Session time when the player went to it (while open). */
  enteredAt: number | null;
  /** The train is driving. */
  running: boolean;
  route: Route;
  /** Increments on every toot (drives the horn puff). */
  toots: number;
}

export interface TrainSetActions {
  /** The delivery (trainset_arrive), once per session. Returns whether it happened now. */
  arrive(): boolean;
  /** Goes to the train set from a station (trainset_enter). */
  enter(stationId: StationId): void;
  /** Back to the bench (trainset_exit with active and wall-clock time). */
  exit(): void;
  /** Plays with it (trainset_action). */
  act(action: TrainSetAction): void;
}

export type TrainSetState = TrainSetView & TrainSetActions;
export type TrainSetStore = StoreApi<TrainSetState>;

export interface TrainSetDeps {
  logger: Logger;
  /** Active (non-idle) ms between two session times (the shared ActivityTracker). */
  activeMsBetween: (t0: number, t1: number) => number;
  /** A scripted passive phase for the activity tracker: the train running in view is watched. */
  watch?: () => () => void;
}

/**
 * The train set module (workshop PRD §7.4) for one session. It arrives at station 2 right after
 * the wheels step, for every player, and stays available for the rest of the session (station 3
 * included). It has no goal, no score and no end. The game never reacts to how long anyone
 * plays: the observation window (`disciplineWindowMs`) only bounds the analysis.
 */
export function createTrainSetStore({ logger, activeMsBetween, watch }: TrainSetDeps): TrainSetStore {
  // while the train drives in view, watching it counts as active without input
  let endWatch: (() => void) | null = null;
  const watching = (on: boolean) => {
    if (on && !endWatch) endWatch = watch?.() ?? null;
    if (!on && endWatch) {
      endWatch();
      endWatch = null;
    }
  };
  return createStore<TrainSetState>()((set, get) => ({
    arrived: false,
    open: false,
    openFrom: null,
    enteredAt: null,
    running: false,
    route: "loop",
    toots: 0,

    arrive() {
      if (get().arrived) return false;
      set({ arrived: true });
      logger.log("trainset_arrive", { stationId: 2, afterStep: "wheels" });
      return true;
    },

    enter(stationId) {
      if (!get().arrived || get().open) return;
      set({ open: true, openFrom: stationId, enteredAt: logger.now() });
      watching(get().running);
      logger.log("trainset_enter", { stationId });
    },

    exit() {
      const { open, openFrom, enteredAt } = get();
      if (!open || openFrom === null || enteredAt === null) return;
      const now = logger.now();
      set({ open: false, openFrom: null, enteredAt: null });
      watching(false);
      logger.log("trainset_exit", {
        stationId: openFrom,
        activeMs: Math.round(activeMsBetween(enteredAt, now)),
        ms: Math.round(now - enteredAt),
      });
    },

    act(action) {
      const s = get();
      if (!s.open || s.openFrom === null) return;
      if (action === "go" && s.running) return;
      if (action === "stop" && !s.running) return;
      if (action === "go") set({ running: true });
      if (action === "stop") set({ running: false });
      if (action === "switch") set({ route: s.route === "loop" ? "branch" : "loop" });
      if (action === "horn") set({ toots: s.toots + 1 });
      watching(get().running);
      logger.log("trainset_action", { stationId: s.openFrom, action });
    },
  }));
}

const NONE: StoreApi<Pick<TrainSetView, "arrived" | "open">> = createStore<Pick<TrainSetView, "arrived" | "open">>()(() => ({
  arrived: false,
  open: false,
}));
/** For hooks that must subscribe whether or not the module is on: never arrives. */
export const noTrainSet = (): StoreApi<Pick<TrainSetView, "arrived" | "open">> => NONE;

/** The session's train set, or null when the module is off. */
export const TrainSetContext = createContext<TrainSetStore | null>(null);
export const useTrainSet = (): TrainSetStore | null => useContext(TrainSetContext);

/** The text of the delivery (PRD §7.4). */
export const TRAINSET_ARRIVAL_TEXT = "Your train set is here!";
/** The step after which it arrives, at station 2. */
export const TRAINSET_AFTER_STEP = "attach_wheels";

/**
 * A station's `onStepComplete`: the train set arrives at station 2 right after the wheels step
 * (PRD §7.4), from the handler that completed the step, whatever else the player did before.
 */
export function arriveAfterWheels(trainset: TrainSetStore | null, stationId: StationId): (step: { id: string }) => void {
  return (step) => {
    if (trainset && stationId === 2 && step.id === TRAINSET_AFTER_STEP) trainset.getState().arrive();
  };
}
