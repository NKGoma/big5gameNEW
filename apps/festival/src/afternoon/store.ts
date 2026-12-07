import type { ActivityId, ButtonOrder, Configuration, DockId, FestivalConfig, VillagerId } from "@little-worlds/schema";
import { ActiveClock, hashString, mulberry32, shuffle, type Logger, type OpportunityTracker } from "@little-worlds/measurement";
import { createStore, type StoreApi } from "zustand/vanilla";
import { SPOT_OCCUPANTS, isOpenActivity, isQuietDock, type SceneId } from "../activities/activities.ts";
import { createRun, type LeaveReason, type RunStore } from "../activities/run.ts";
import { createBoatStore, type BoatStore } from "../canals/boat.ts";
import { QUIET_DOCKS } from "../canals/docks.ts";
import { CENTER, dist, route, type Point } from "../canals/graph.ts";
import { VILLAGERS, detourArrival, villagerPlace, villagersAtDock, type Detour } from "../villagers/villagers.ts";
import { DECIDED_MS, GROUP_DECISIONS, GROUP_STAY_MS, askersFor, decisionSwapFor, groupPickFor, pairFor } from "./decisions.ts";
import { FINALE_MS, FLOAT_MS, GATHERING_AT_MS, INVITATIONS, createMomentQueue, type Moment } from "./moments.ts";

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
  config: Pick<FestivalConfig, "afternoonMs" | "timeScale" | "proximityRadius" | "activityWatchMs" | "groupDecisionWaitMs">;
  seed: number;
  spotOrder: readonly Configuration[];
  buttonOrder: ButtonOrder;
  /** Phase changes (the finale). */
  enterPhase?: (phase: "finale") => void;
}

export interface Companion {
  villagerId: VillagerId;
  /** How they came: they asked ("Want some company?") or the player invited them in an activity. */
  via: "invitation" | "contact";
}

export interface Scene {
  dock: SceneId;
  kind: "attraction" | "quiet";
  /** Increases each time the spot choice is shown (arrival or "Again"): one opportunity each. */
  choiceN: number;
  run: RunStore | null;
  /** Increases with each run: contact opportunities are per run. */
  runN: number;
}

type Where = "map" | "activity";

export interface OpenInvitation {
  inviteId: number;
  villagerId: VillagerId;
  where: Where;
  shownAt: number;
}

export interface OpenDecision {
  decisionId: number;
  villagerIds: [VillagerId, VillagerId];
  /** The data file's order (suggestA = pair[0]). */
  pair: [ActivityId, ActivityId];
  /** As shown, left to right. */
  options: [ActivityId, ActivityId];
  where: Where;
  shownAt: number;
  /** Set once decided: the group then says "Let's try the …!" and heads off. */
  destination: ActivityId | null;
}

export type GatheringChoice = "group" | "alone" | "continued";

export interface OpenGathering {
  order: GatheringChoice[];
  where: Where;
  shownAt: number;
}

export interface Floating {
  with: "group" | "alone";
  startedAt: number;
}

export type FinalePosition = "crowd" | "quiet";

export interface Finale {
  phase: "choose" | "sailing" | "release" | "done";
  order: FinalePosition[];
  where: Where;
  shownAt: number;
  position: FinalePosition | null;
  dock: DockId | null;
  /** From the question to the answer. */
  latencyMs: number | null;
  releasedAt: number | null;
}

/** A lantern on the water or in the sky during the release (map units; `rise` 0..1). */
export interface ReleaseLantern {
  id: string;
  at: Point;
  rise: number;
  player: boolean;
}

export interface AfternoonState {
  /** Afternoon clock (active ms × timeScale), refreshed 4 times a second for the view. */
  clockMs: number;
  scene: Scene | null;
  companions: Companion[];
  invitation: OpenInvitation | null;
  /** The villager waving after "Maybe later" (the same smile and wave every time). */
  farewell: VillagerId | null;
  decision: OpenDecision | null;
  gathering: OpenGathering | null;
  /** The player chose to join the group and is sailing to the square. */
  toGathering: boolean;
  floating: Floating | null;
  finale: Finale | null;
  /** Groups heading off after a decision. */
  detours: Partial<Record<VillagerId, Detour>>;
  /** The afternoon is over (sunset reached). */
  ended: boolean;
  /** Sky: 0 at the start of the afternoon, 1 at sunset. */
  daylight(): number;
  /** Named villagers moored at the scene's dock who can be invited now (solo, mid-activity). */
  nearby(): VillagerId[];
  /** Positions of the other boats for the map. */
  others(): readonly { id: string; at: Point; color: string }[];
  /** Lanterns of the release (empty before it). */
  lanterns(): ReleaseLantern[];
  openScene(dock: DockId): void;
  closeScene(reason?: LeaveReason): void;
  chooseSpot(c: Configuration): void;
  moveToSolo(): void;
  again(): void;
  inviteNearby(id: VillagerId): void;
  goOnAlone(): void;
  respond(accepted: boolean): void;
  /** Group decision: suggest one of the two (index into `options` as shown). */
  suggest(optionIndex: 0 | 1): void;
  answerGathering(choice: GatheringChoice): void;
  chooseFinale(position: FinalePosition): void;
  /** Debug only: jump to sunset; during the release, skip to its end. */
  endNow(): void;
}

export const FAREWELL_MS = 1_800;
export const POSITION_SAMPLE_MS = 1_000;

/**
 * Day 1's free afternoon (PRD §5): the boat, the attraction and quiet scenes, the eight scheduled
 * moments (invitations, group decisions, the lantern bell, the sunset) and the companions. All
 * logging happens in actions (called from handlers) and in timers they start. The afternoon clock
 * runs on active time (ActiveClock); villagers follow it.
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
  const rng = (salt: string) => mulberry32(hashString(`${salt}:${deps.seed}`));
  const gatheringOrder = shuffle(["group", "alone", "continued"] as GatheringChoice[], rng("gathering-order"));
  const finaleOrder = shuffle(["crowd", "quiet"] as FinalePosition[], rng("finale-order"));
  const swapDecisions = decisionSwapFor(deps.seed);
  let farewellTimer: unknown = null;
  let uiTimer: unknown = null;
  let decisionTimer: unknown = null;
  let endFloatWatch: (() => void) | null = null;
  let endFinaleWatch: (() => void) | null = null;
  let releaseTimer: unknown = null;
  /** Floats and the release are afternoon scenes: `?speed=` (dev, e2e) shortens them too. */
  const scaled = (ms: number) => Math.round(ms / deps.config.timeScale);
  /** Group follow windows still open: decision id → destination and the group's leaving time. */
  const follows = new Map<number, { destination: ActivityId; until: number }>();

  const boat: BoatStore = createBoatStore({
    logger,
    now: deps.now,
    timers: deps.timers,
    watch: deps.watch,
    onArrive: (dock) => arrived(dock),
  });

  const queue = createMomentQueue({
    now: deps.now,
    timers: deps.timers,
    midStep: () => store.getState().scene?.run?.getState().inStep() ?? false,
    blocked: () => {
      const s = store.getState();
      return !!(s.invitation || s.decision || s.gathering || s.toGathering || s.floating || s.finale);
    },
    show: (m, deferredMs) => showMoment(m, deferredMs),
  });

  const companionIds = (): VillagerId[] => store.getState().companions.map((c) => c.villagerId);
  const where = (): Where => (store.getState().scene ? "activity" : "map");
  /** The attraction the player is at: an open scene, or the boat moored at an attraction. */
  const currentAttraction = (): ActivityId | null => {
    const s = store.getState();
    if (s.scene && isOpenActivity(s.scene.dock)) return s.scene.dock;
    const b = boat.getState();
    return !b.voyage && b.docked && isOpenActivity(b.docked) ? b.docked : null;
  };

  function arrived(dock: DockId) {
    const s = store.getState();
    for (const [id, f] of follows)
      if (f.destination === dock && s.clockMs <= f.until) {
        follows.delete(id);
        logger.log("group_follow", { decisionId: id, followed: true });
      }
    if (s.finale?.phase === "sailing") {
      release();
      return;
    }
    if (s.toGathering) {
      store.setState({ toGathering: false });
      if (dock === "square") startFloat("group");
      else queue.pause();
      return;
    }
    if (!s.ended && (isOpenActivity(dock) || isQuietDock(dock))) s.openScene(dock);
  }

  function showMoment(m: Moment, deferredMs: number) {
    const s = store.getState();
    if (s.ended) return;
    if (m.kind === "sunset") return sunset(deferredMs);
    if (m.kind === "gathering") {
      logger.log("gathering_offer", { deferredMs, where: where(), order: gatheringOrder });
      store.setState({ gathering: { order: gatheringOrder, where: where(), shownAt: deps.now() }, farewell: null });
      return;
    }
    if (m.kind === "decision") {
      const def = GROUP_DECISIONS.find((d) => d.decisionId === m.decisionId)!;
      const { pair, fallback } = pairFor(def, currentAttraction());
      const villagerIds = askersFor(
        def,
        companionIds(),
        VILLAGERS.map((v) => v.id),
      );
      const options: [ActivityId, ActivityId] = swapDecisions ? [pair[1], pair[0]] : [pair[0], pair[1]];
      logger.log("group_decision_offer", {
        decisionId: def.decisionId,
        villagerIds,
        pair,
        options,
        fallback,
        deferredMs,
        where: where(),
      });
      store.setState({
        decision: {
          decisionId: def.decisionId,
          villagerIds,
          pair,
          options,
          where: where(),
          shownAt: deps.now(),
          destination: null,
        },
        farewell: null,
      });
      decisionTimer = deps.timers.setTimeout(() => {
        decisionTimer = null;
        decide(pair[groupPickFor(deps.seed, def.decisionId)], "none");
      }, deps.config.groupDecisionWaitMs);
      return;
    }
    // the scheduled villager asks, unless they are already with the player: then the next one free
    const taken = companionIds();
    const villagerId = taken.includes(m.villagerId) ? VILLAGERS.find((v) => !taken.includes(v.id))!.id : m.villagerId;
    logger.log("invitation_offer", {
      inviteId: m.inviteId,
      villagerId,
      buttonOrder: deps.buttonOrder,
      deferredMs,
      where: where(),
    });
    store.setState({ invitation: { inviteId: m.inviteId, villagerId, where: where(), shownAt: deps.now() }, farewell: null });
  }

  function decide(destination: ActivityId, choice: "suggestA" | "suggestB" | "none") {
    const d = store.getState().decision;
    if (!d || d.destination) return;
    if (decisionTimer !== null) deps.timers.clearTimeout(decisionTimer);
    decisionTimer = null;
    logger.log("group_decision_response", {
      decisionId: d.decisionId,
      choice,
      destination,
      latencyMs: Math.round(deps.now() - d.shownAt),
    });
    store.setState({ decision: { ...d, destination } });
    deps.timers.setTimeout(() => {
      // the group heads off: both sail to the destination and stay a while
      const from = store.getState().clockMs;
      const detours = { ...store.getState().detours };
      let until = from;
      for (const id of d.villagerIds) {
        const arrive = detourArrival(id, { from, dock: destination });
        detours[id] = { from, dock: destination, until: arrive + GROUP_STAY_MS };
        until = Math.max(until, arrive + GROUP_STAY_MS);
      }
      follows.set(d.decisionId, { destination, until });
      clock.at(until, () => {
        if (follows.delete(d.decisionId)) logger.log("group_follow", { decisionId: d.decisionId, followed: false });
      });
      store.setState({ decision: null, detours });
      queue.pause();
    }, DECIDED_MS);
  }

  function startFloat(w: "group" | "alone") {
    endFloatWatch = deps.watch();
    store.setState({ floating: { with: w, startedAt: deps.now() } });
    deps.timers.setTimeout(() => {
      endFloatWatch?.();
      endFloatWatch = null;
      store.setState({ floating: null });
      queue.pause();
    }, scaled(FLOAT_MS));
  }

  function sunset(deferredMs: number) {
    const s = store.getState();
    s.scene?.run?.getState().abandon("sunset");
    clock.stop();
    sampleClock.stop();
    for (const [id] of follows) logger.log("group_follow", { decisionId: id, followed: false });
    follows.clear();
    leaveAll("villager"); // the day's activities are over
    deps.timers.clearInterval(uiTimer);
    if (decisionTimer !== null) deps.timers.clearTimeout(decisionTimer); // debug end only: the queue waits otherwise
    decisionTimer = null;
    deps.enterPhase?.("finale");
    logger.log("finale_offer", { deferredMs, where: where(), order: finaleOrder });
    store.setState({
      ended: true,
      clockMs: deps.config.afternoonMs,
      scene: null,
      invitation: null,
      decision: null,
      gathering: null,
      farewell: null,
      detours: {},
      finale: {
        phase: "choose",
        order: finaleOrder,
        where: where(),
        shownAt: deps.now(),
        position: null,
        dock: null,
        latencyMs: null,
        releasedAt: null,
      },
    });
  }

  /** The quiet dock nearest the boat along the canals (alphabetical on a tie). */
  function nearestQuietDock(): DockId {
    const from = boat.getState().here();
    let best: { dock: DockId; len: number } | null = null;
    for (const dock of [...QUIET_DOCKS].sort()) {
      const len = route(from, { node: dock }).length;
      if (!best || len < best.len - 1e-9) best = { dock, len };
    }
    return best!.dock;
  }

  function release() {
    const f = store.getState().finale!;
    const p = boat.getState().position();
    logger.log("finale_position", {
      position: f.position!,
      dockId: f.dock!,
      distanceToCrowd: round(dist(p, CENTER)),
      latencyMs: f.latencyMs ?? 0,
    });
    endFinaleWatch = deps.watch(); // the release is watched
    store.setState({ finale: { ...f, phase: "release", releasedAt: deps.now() } });
    releaseTimer = deps.timers.setTimeout(endRelease, scaled(FINALE_MS));
  }

  function endRelease() {
    deps.timers.clearTimeout(releaseTimer);
    releaseTimer = null;
    endFinaleWatch?.();
    endFinaleWatch = null;
    store.setState({ finale: { ...store.getState().finale!, phase: "done" } });
  }

  function leaveAll(by: "player" | "villager") {
    for (const c of store.getState().companions) logger.log("companion_leave", { villagerId: c.villagerId, by });
    store.setState({ companions: [] });
  }

  function newRun(dock: SceneId, c: Configuration): RunStore {
    return createRun(
      {
        logger,
        now: deps.now,
        timers: deps.timers,
        watch: deps.watch,
        activeMsBetween: deps.activeMsBetween,
        activityWatchMs: deps.config.activityWatchMs,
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
    decision: null,
    gathering: null,
    toGathering: false,
    floating: null,
    finale: null,
    detours: {},
    ended: false,

    daylight: () => Math.min(1, get().clockMs / deps.config.afternoonMs),

    nearby() {
      const { scene, companions, ended } = get();
      const run = scene?.run?.getState();
      if (
        ended ||
        !scene ||
        scene.kind !== "attraction" ||
        !run ||
        run.done ||
        run.configuration !== "solo" ||
        companions.length > 0
      )
        return [];
      return villagersAtDock(scene.dock, get().clockMs, get().detours);
    },

    others() {
      // at sunset every villager's boat waits at the square, the same for everyone
      if (get().finale) return FINALE_RING;
      const t = get().clockMs;
      const ids = companionIds();
      const at = boat.getState().position();
      return VILLAGERS.map((v, i) => ({
        id: v.id,
        // a companion's boat sails alongside the player's
        at: ids.includes(v.id)
          ? { x: at.x - 0.02 - 0.012 * (i % 3), y: at.y + 0.015 }
          : villagerPlace(v.id, t, get().detours[v.id]).at,
        color: v.color,
      }));
    },

    lanterns() {
      const f = get().finale;
      if (!f || f.releasedAt === null || (f.phase !== "release" && f.phase !== "done")) return [];
      const rise = f.phase === "done" ? 1 : Math.min(1, (deps.now() - f.releasedAt) / scaled(FINALE_MS));
      const crowd = FINALE_RING.map((o) => ({ id: o.id, at: o.at, rise, player: false }));
      return [...crowd, { id: "player", at: boat.getState().position(), rise, player: true }];
    },

    openScene(dock) {
      if (get().ended || !(isOpenActivity(dock) || isQuietDock(dock))) return;
      const prev = get().scene;
      if (prev?.dock === dock) return;
      if (isQuietDock(dock)) {
        // a calm scene starts right away: no spots to choose
        set({ scene: { dock, kind: "quiet", choiceN: 0, run: newRun(dock, "solo"), runN: (prev?.runN ?? 0) + 1 } });
      } else {
        set({ scene: { dock, kind: "attraction", choiceN: (prev?.choiceN ?? 0) + 1, run: null, runN: prev?.runN ?? 0 } });
      }
      queue.pause();
    },

    closeScene(reason: LeaveReason = "back") {
      const scene = get().scene;
      if (!scene) return;
      scene.run?.getState().abandon(reason);
      set({ scene: null });
      queue.pause();
    },

    chooseSpot(c) {
      const scene = get().scene;
      if (
        !scene ||
        scene.kind !== "attraction" ||
        !isOpenActivity(scene.dock) ||
        (scene.run && !scene.run.getState().done) ||
        get().ended
      )
        return;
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
      if (!scene || !isOpenActivity(scene.dock) || !run || run.done || run.configuration === "solo") return;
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
      if (scene.kind === "quiet") set({ scene: { ...scene, run: newRun(scene.dock, "solo"), runN: scene.runN + 1 } });
      else set({ scene: { ...scene, run: null, choiceN: scene.choiceN + 1 } });
    },

    inviteNearby(id) {
      const scene = get().scene;
      if (!scene || !isOpenActivity(scene.dock) || !get().nearby().includes(id)) return;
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

    suggest(i) {
      const d = get().decision;
      if (!d || d.destination) return;
      const destination = d.options[i];
      decide(destination, destination === d.pair[0] ? "suggestA" : "suggestB");
    },

    answerGathering(choice) {
      const g = get().gathering;
      if (!g) return;
      logger.log("gathering_response", { joined: choice, latencyMs: Math.round(deps.now() - g.shownAt) });
      set({ gathering: null });
      if (choice === "continued") {
        queue.pause();
        return;
      }
      // both ways of floating a lantern leave the activity scene (OPEN_QUESTIONS F3)
      get().closeScene("gathering");
      if (choice === "alone") return startFloat("alone");
      const b = boat.getState();
      if (b.docked === "square" && !b.voyage) return startFloat("group");
      set({ toGathering: true });
      b.sailTo({ dock: "square" }, "auto");
    },

    chooseFinale(position) {
      const f = get().finale;
      if (!f || f.phase !== "choose") return;
      const dock = position === "crowd" ? "square" : nearestQuietDock();
      set({ finale: { ...f, phase: "sailing", position, dock, latencyMs: Math.round(deps.now() - f.shownAt) } });
      const b = boat.getState();
      if (b.docked === dock && !b.voyage) release();
      else b.sailTo({ dock }, "auto");
    },

    endNow() {
      if (!get().ended) sunset(0);
      else if (get().finale?.phase === "release") endRelease(); // debug: skip the minute of lanterns
    },
  }));

  /** Starts the afternoon: the clock, the moments, the samples. Call once, from a handler. */
  function start() {
    clock.start();
    sampleClock.start();
    const moments: { atMs: number; m: Moment }[] = [
      ...INVITATIONS.map((inv) => ({
        atMs: inv.atMs,
        m: { kind: "invitation", inviteId: inv.inviteId, villagerId: inv.villagerId } as Moment,
      })),
      ...GROUP_DECISIONS.map((d) => ({ atMs: d.atMs, m: { kind: "decision", decisionId: d.decisionId } as Moment })),
      { atMs: GATHERING_AT_MS, m: { kind: "gathering" } },
      { atMs: deps.config.afternoonMs, m: { kind: "sunset" } },
    ];
    for (const { atMs, m } of moments.sort((a, b) => a.atMs - b.atMs)) clock.at(atMs, () => queue.due(m));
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

/** The villagers' boats around the square at sunset (fixed). */
export const FINALE_RING: readonly { id: string; at: Point; color: string }[] = VILLAGERS.map((v, i) => ({
  id: v.id,
  at: {
    x: CENTER.x + 0.055 * Math.cos((i / VILLAGERS.length) * 2 * Math.PI),
    y: CENTER.y + 0.055 * Math.sin((i / VILLAGERS.length) * 2 * Math.PI),
  },
  color: v.color,
}));

const round = (v: number) => Math.round(v * 10_000) / 10_000;

export type Afternoon = ReturnType<typeof createAfternoon>;
