import type { ActivityId, ButtonOrder, Configuration, DockId, FestivalConfig, VillagerId } from "@little-worlds/schema";
import { ActiveClock, type Logger, type OpportunityTracker } from "@little-worlds/measurement";
import { createStore, type StoreApi } from "zustand/vanilla";
import { SPOT_OCCUPANTS, isOpenActivity } from "../activities/activities.ts";
import { createRun, type RunStore } from "../activities/run.ts";
import { createBoatStore, type BoatStore } from "../canals/boat.ts";
import { dist, type Point } from "../canals/graph.ts";
import { VILLAGERS, villagerAt, villagersAtDock } from "../villagers/villagers.ts";
import { INVITATIONS, createMomentQueue, type Moment } from "./moments.ts";

export interface AfternoonDeps {
  logger: Logger;
  /** Session time. */
  now: () => number;
  timers: {
    setTimeout(fn: () => void, ms: number): unknown;
    clearTimeout(h: unknown): void;
    setInterval(fn: () => void, ms: number): unknown;
    clearInterval(h: unknown): void;
  };
  watch: () => () => void;
  activeMsBetween: (t0: number, t1: number) => number;
  opportunities: OpportunityTracker;
  config: Pick<FestivalConfig, "afternoonMs" | "timeScale" | "proximityRadius">;
  spotOrder: readonly Configuration[];
  buttonOrder: ButtonOrder;
  /** The afternoon is over (sunset reached and shown). */
  onSunset?: () => void;
}

export interface Companion {
  villagerId: VillagerId;
  /** How they came: they asked ("Want some company?") or the player invited them in an activity. */
  via: "invitation" | "contact";
}

export interface Scene {
  dock: ActivityId;
  /** Increases each time the spot choice is shown (arrival or "Again"): one opportunity each. */
  choiceN: number;
  run: RunStore | null;
  /** Increases with each run: contact opportunities are per run. */
  runN: number;
}

export interface OpenInvitation {
  inviteId: number;
  villagerId: VillagerId;
  where: "map" | "activity";
  shownAt: number;
}

export interface AfternoonState {
  /** Afternoon clock (active ms × timeScale), refreshed 4 times a second for the view. */
  clockMs: number;
  scene: Scene | null;
  companions: Companion[];
  invitation: OpenInvitation | null;
  /** The villager waving after "Maybe later" (the same smile and wave every time). */
  farewell: VillagerId | null;
  ended: boolean;
  /** Sky: 0 at the start of the afternoon, 1 at sunset. */
  daylight(): number;
  /** Named villagers moored at the scene's dock who can be invited now (solo, mid-activity). */
  nearby(): VillagerId[];
  /** Positions of the other boats for the map. */
  others(): { id: string; at: Point; color: string }[];
  openScene(dock: DockId): void;
  closeScene(): void;
  chooseSpot(c: Configuration): void;
  moveToSolo(): void;
  again(): void;
  inviteNearby(id: VillagerId): void;
  goOnAlone(): void;
  respond(accepted: boolean): void;
  /** Debug only: jump to sunset. */
  endNow(): void;
}

export const FAREWELL_MS = 1_800;
export const POSITION_SAMPLE_MS = 1_000;

/**
 * Day 1's free afternoon (PRD §5): the boat, the attraction scenes, the scheduled invitations and
 * the companions. All logging happens in actions (called from handlers) and in timers they start.
 * The afternoon clock runs on active time (ActiveClock); villagers follow it.
 */
export function createAfternoon(deps: AfternoonDeps) {
  const { logger } = deps;
  const clock = new ActiveClock({
    activeMsBetween: deps.activeMsBetween,
    now: deps.now,
    timers: deps.timers,
    scale: deps.config.timeScale,
  });
  // position samples: every 1 s of active time on the map, never sped up
  const sampleClock = new ActiveClock({ activeMsBetween: deps.activeMsBetween, now: deps.now, timers: deps.timers });
  let farewellTimer: unknown = null;
  let uiTimer: unknown = null;

  const boat: BoatStore = createBoatStore({
    logger,
    now: deps.now,
    timers: deps.timers,
    watch: deps.watch,
    onArrive: (dock) => {
      if (!store.getState().ended && isOpenActivity(dock)) store.getState().openScene(dock);
    },
  });

  const queue = createMomentQueue({
    now: deps.now,
    timers: deps.timers,
    midStep: () => store.getState().scene?.run?.getState().inStep() ?? false,
    blocked: () => store.getState().invitation !== null,
    show: (m, deferredMs) => showMoment(m, deferredMs),
  });

  const companionIds = (): VillagerId[] => store.getState().companions.map((c) => c.villagerId);

  function showMoment(m: Moment, deferredMs: number) {
    const s = store.getState();
    if (s.ended) return;
    if (m.kind === "sunset") {
      sunset();
      return;
    }
    // the scheduled villager asks, unless they are already with the player: then the next one free
    const taken = companionIds();
    const villagerId = taken.includes(m.villagerId) ? VILLAGERS.find((v) => !taken.includes(v.id))!.id : m.villagerId;
    const where = s.scene ? "activity" : "map";
    logger.log("invitation_offer", { inviteId: m.inviteId, villagerId, buttonOrder: deps.buttonOrder, deferredMs, where });
    store.setState({ invitation: { inviteId: m.inviteId, villagerId, where, shownAt: deps.now() }, farewell: null });
  }

  function sunset() {
    const run = store.getState().scene?.run;
    run?.getState().abandon();
    clock.stop();
    sampleClock.stop();
    deps.timers.clearInterval(uiTimer);
    store.setState({ ended: true, clockMs: deps.config.afternoonMs, invitation: null, farewell: null });
    deps.onSunset?.();
  }

  function leaveAll(by: "player" | "villager") {
    for (const c of store.getState().companions) logger.log("companion_leave", { villagerId: c.villagerId, by });
    store.setState({ companions: [] });
  }

  function newRun(dock: ActivityId, c: Configuration): RunStore {
    return createRun(
      {
        logger,
        now: deps.now,
        timers: deps.timers,
        watch: deps.watch,
        activeMsBetween: deps.activeMsBetween,
        onBoundary: () => queue.pause(),
        onComplete: () => {
          // companions stay for one activity (PRD §5.3), whoever invited whom
          leaveAll("villager");
          store.setState({ scene: { ...store.getState().scene! } }); // re-render the finished scene
          queue.pause();
        },
      },
      dock,
      c,
    );
  }

  const store: StoreApi<AfternoonState> = createStore<AfternoonState>()((set, get) => ({
    clockMs: 0,
    scene: null,
    companions: [],
    invitation: null,
    farewell: null,
    ended: false,

    daylight: () => Math.min(1, get().clockMs / deps.config.afternoonMs),

    nearby() {
      const { scene, companions, ended } = get();
      const run = scene?.run?.getState();
      if (ended || !scene || !run || run.done || run.configuration !== "solo" || companions.length > 0) return [];
      return villagersAtDock(scene.dock, get().clockMs);
    },

    others() {
      const t = get().clockMs;
      const ids = companionIds();
      const at = boat.getState().position();
      return VILLAGERS.map((v, i) => ({
        id: v.id,
        // a companion's boat sails alongside the player's
        at: ids.includes(v.id) ? { x: at.x - 0.02 - 0.012 * (i % 3), y: at.y + 0.015 } : villagerAt(v.id, t).at,
        color: v.color,
      }));
    },

    openScene(dock) {
      if (get().ended || !isOpenActivity(dock)) return;
      const prev = get().scene;
      if (prev?.dock === dock) return;
      set({ scene: { dock, choiceN: (prev?.choiceN ?? 0) + 1, run: null, runN: prev?.runN ?? 0 } });
      queue.pause();
    },

    closeScene() {
      const scene = get().scene;
      if (!scene) return;
      scene.run?.getState().abandon();
      set({ scene: null });
      queue.pause();
    },

    chooseSpot(c) {
      const scene = get().scene;
      if (!scene || (scene.run && !scene.run.getState().done) || get().ended) return;
      logger.log("activity_spot_choose", {
        activityId: scene.dock,
        configuration: c,
        occupantsIds: [...SPOT_OCCUPANTS[scene.dock][c], ...companionIds()],
        midActivity: false,
      });
      set({ scene: { ...scene, run: newRun(scene.dock, c), runN: scene.runN + 1 } });
    },

    moveToSolo() {
      const scene = get().scene;
      const run = scene?.run?.getState();
      if (!scene || !run || run.done || run.configuration === "solo") return;
      logger.log("activity_spot_choose", {
        activityId: scene.dock,
        configuration: "solo",
        occupantsIds: companionIds(),
        midActivity: true,
      });
      run.moveTo("solo");
      set({ scene: { ...scene } });
    },

    again() {
      const scene = get().scene;
      if (!scene?.run?.getState().done) return;
      set({ scene: { ...scene, run: null, choiceN: scene.choiceN + 1 } });
    },

    inviteNearby(id) {
      const scene = get().scene;
      if (!scene || !get().nearby().includes(id)) return;
      logger.log("contact_initiate", { villagerId: id, activityId: scene.dock });
      logger.log("companion_join", { villagerId: id, by: "player" });
      set({ companions: [...get().companions, { villagerId: id, via: "contact" }] });
    },

    goOnAlone() {
      if (get().companions.length === 0) return;
      leaveAll("player");
    },

    respond(accepted) {
      const inv = get().invitation;
      if (!inv) return;
      logger.log("invitation_response", {
        inviteId: inv.inviteId,
        accepted,
        latencyMs: Math.round(deps.now() - inv.shownAt),
      });
      if (accepted) {
        logger.log("companion_join", { villagerId: inv.villagerId, by: "villager" });
        set({ invitation: null, companions: [...get().companions, { villagerId: inv.villagerId, via: "invitation" }] });
      } else {
        set({ invitation: null, farewell: inv.villagerId });
        deps.timers.clearTimeout(farewellTimer);
        farewellTimer = deps.timers.setTimeout(() => set({ farewell: null }), FAREWELL_MS);
      }
      queue.pause();
    },

    endNow() {
      if (!get().ended) sunset();
    },
  }));

  /** Starts the afternoon: the clock, the moments, the samples. Call once, from a handler. */
  function start() {
    clock.start();
    sampleClock.start();
    for (const inv of INVITATIONS)
      clock.at(inv.atMs, () => queue.due({ kind: "invitation", inviteId: inv.inviteId, villagerId: inv.villagerId }));
    clock.at(deps.config.afternoonMs, () => queue.due({ kind: "sunset" }));
    sampleClock.every(POSITION_SAMPLE_MS, () => {
      const s = store.getState();
      if (s.ended || s.scene) return; // on the canal map only
      const p = boat.getState().position();
      const ds = s.others().map((o) => dist(o.at, p));
      logger.log("position_sample", {
        x: round(p.x),
        y: round(p.y),
        nearestVillagerDist: ds.length ? round(Math.min(...ds)) : null,
        villagersWithinR: ds.filter((d) => d <= deps.config.proximityRadius).length,
      });
    });
    uiTimer = deps.timers.setInterval(() => store.setState({ clockMs: clock.elapsed() }), 250);
  }

  return { store, boat, clock, start, queue };
}

const round = (v: number) => Math.round(v * 10_000) / 10_000;

export type Afternoon = ReturnType<typeof createAfternoon>;
