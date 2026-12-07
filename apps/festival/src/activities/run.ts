import type { Configuration } from "@little-worlds/schema";
import type { Logger } from "@little-worlds/measurement";
import { createStore } from "zustand/vanilla";
import { activityPlan, isQuietDock, type ActivityPlan, type SceneId, type StepDef } from "./activities.ts";

export interface RunDeps {
  logger: Logger;
  /** Session time. */
  now: () => number;
  timers: { setTimeout(fn: () => void, ms: number): unknown; clearTimeout(h: unknown): void };
  /** Holds the activity tracker active during watch steps. */
  watch: () => () => void;
  activeMsBetween: (t0: number, t1: number) => number;
  /** Length of the closing watch scene (`config.activityWatchMs`); default 30 s. */
  activityWatchMs?: number;
  /** A step just ended: a natural pause where a scheduled moment may appear. */
  onBoundary?: () => void;
  /** The last step ended (after activity_complete is logged). */
  onComplete?: () => void;
}

export type LeaveReason = "back" | "gathering" | "sunset";

export interface RunState {
  plan: ActivityPlan;
  /** The spot the activity started at (logged with activity_complete). */
  startConfiguration: Configuration;
  /** Where the player sits now. */
  configuration: Configuration;
  /** True once the player moved spots during this activity. */
  switched: boolean;
  stepIndex: number;
  tapsDone: number;
  /** Choices made so far, by step id. */
  choices: Record<string, string>;
  startedAt: number;
  done: boolean;
  step(): StepDef | null;
  /** True while a scripted part plays (between natural pauses). */
  inStep(): boolean;
  tap(): void;
  choose(optionId: string): void;
  /** The player moved to another spot (logging is the caller's: it knows who sits there). */
  moveTo(configuration: Configuration): void;
  /** The player left before the end: stops timers and holds; logs activity_leave (once, if not done). */
  abandon(reason: LeaveReason): void;
}

/**
 * One go at an activity (or a quiet dock's calm scene): the same steps whatever the spot. Watch steps run on a timer and hold the
 * activity tracker (the player watches). Logs activity_complete at the end of the last step.
 */
export function createRun(deps: RunDeps, activityId: SceneId, configuration: Configuration) {
  const plan = activityPlan(activityId, configuration, deps.activityWatchMs);
  let timer: unknown = null;
  let endWatch: (() => void) | null = null;
  let left = false;

  const store = createStore<RunState>()((set, get) => ({
    plan,
    startConfiguration: configuration,
    configuration,
    switched: false,
    stepIndex: 0,
    tapsDone: 0,
    choices: {},
    startedAt: deps.now(),
    done: false,

    step: () => (get().done ? null : (plan.steps[get().stepIndex] ?? null)),
    inStep: () => {
      const s = get().step();
      if (!s) return false;
      // a tap step is a pause until its first tap; a watch step is never a pause
      return s.kind === "watch" || (s.kind === "tap" && get().tapsDone > 0);
    },

    tap() {
      const s = get().step();
      if (s?.kind !== "tap") return;
      const tapsDone = get().tapsDone + 1;
      if (tapsDone < s.taps) set({ tapsDone });
      else next();
    },

    choose(optionId) {
      const s = get().step();
      if (s?.kind !== "choose" || !s.options.some((o) => o.id === optionId)) return;
      set({ choices: { ...get().choices, [s.id]: optionId } });
      next();
    },

    moveTo(c) {
      if (get().done || c === get().configuration) return;
      set({ configuration: c, switched: true });
    },

    abandon(reason) {
      stopWatchStep();
      const st = get();
      if (st.done || left) return;
      left = true;
      const end = deps.now();
      deps.logger.log("activity_leave", {
        sceneId: activityId,
        configuration: st.startConfiguration,
        durationMs: Math.round(end - st.startedAt),
        activeMs: Math.round(deps.activeMsBetween(st.startedAt, end)),
        switched: st.switched,
        stepIndex: st.stepIndex,
        reason,
      });
    },
  }));

  function stopWatchStep() {
    if (timer !== null) deps.timers.clearTimeout(timer);
    timer = null;
    endWatch?.();
    endWatch = null;
  }

  function enter(index: number) {
    const s = plan.steps[index];
    if (!s) {
      const { startedAt, startConfiguration, switched } = store.getState();
      const end = deps.now();
      store.setState({ done: true, stepIndex: index, tapsDone: 0 });
      const durationMs = Math.round(end - startedAt);
      const activeMs = Math.round(deps.activeMsBetween(startedAt, end));
      if (isQuietDock(activityId)) deps.logger.log("quiet_complete", { dockId: activityId, durationMs, activeMs });
      else
        deps.logger.log("activity_complete", { activityId, configuration: startConfiguration, durationMs, activeMs, switched });
      deps.onComplete?.();
      return;
    }
    store.setState({ stepIndex: index, tapsDone: 0 });
    if (s.kind === "watch") {
      endWatch = deps.watch();
      timer = deps.timers.setTimeout(() => {
        timer = null;
        next();
      }, s.ms);
    }
  }

  function next() {
    stopWatchStep();
    const i = store.getState().stepIndex + 1;
    enter(i);
    if (!store.getState().done) deps.onBoundary?.();
  }

  enter(0);
  return store;
}

export type RunStore = ReturnType<typeof createRun>;
