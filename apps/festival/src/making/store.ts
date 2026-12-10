import type {
  ActivityId,
  ButtonOrder,
  Configuration,
  DockId,
  FestivalConfig,
  SocialOrder,
  VillagerId,
} from "@little-worlds/schema";
import { TRADING_DOCK } from "../evening/menus.ts";
import { ActiveClock, type Logger, type OpportunityTracker } from "@little-worlds/measurement";
import { createStore, type StoreApi } from "zustand/vanilla";
import { SPOT_OCCUPANTS, isOpenActivity, isQuietDock, type SceneId } from "../activities/activities.ts";
import { createRun, type LeaveReason, type RunStore } from "../activities/run.ts";
import { createBoatStore, type BoatStore } from "../canals/boat.ts";
import { dist, type Point } from "../canals/graph.ts";
import { VILLAGERS, detourArrival, villagerPlace, villagersAtDock, type Detour } from "../villagers/villagers.ts";
import { DECIDED_MS, GROUP_DECISIONS, GROUP_STAY_MS, askersFor, decisionSwapFor, groupPickFor, pairFor } from "./decisions.ts";
import { FLOAT_TEST_AT_MS, INVITATIONS, createMomentQueue, type Moment } from "./moments.ts";
import { socialOrderFor } from "../measurement/counterbalance.ts";
import { missingAtBell, sourceType } from "../lantern/pieces.ts";

export interface MakingDeps {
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
  config: Pick<
    FestivalConfig,
    "makingMs" | "timeScale" | "proximityRadius" | "activityWatchMs" | "groupDecisionWaitMs" | "piecesRequired" | "floatTestMs"
  >;
  seed: number;
  spotOrder: readonly Configuration[];
  buttonOrder: ButtonOrder;
  /** The boat reached the treasurer's boat after the bell: phase A is over. */
  onEnd?: () => void;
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

/** The line under a finished activity: a new piece, or the one the player already has. */
export interface PieceNote {
  source: SceneId;
  isNew: boolean;
  /** Counts every completion, so the same note shown twice still animates. */
  n: number;
}

/** The float test's question (spec §2.3), open until answered. */
export interface OpenFloatTest {
  where: Where;
  shownAt: number;
  order: SocialOrder;
}

export interface MakingState {
  /** Phase A clock (active ms × timeScale), refreshed 4 times a second for the view. */
  clockMs: number;
  scene: Scene | null;
  companions: Companion[];
  invitation: OpenInvitation | null;
  /** The villager waving after "Maybe later" (the same smile and wave every time). */
  farewell: VillagerId | null;
  decision: OpenDecision | null;
  /** Groups heading off after a decision. */
  detours: Partial<Record<VillagerId, Detour>>;
  /** The treasurer's bell has rung: the boat sails there by itself (no other destination). */
  ended: boolean;
  /** Sources of the lantern's pieces, in the order received (one piece per source; spec §2.2). */
  pieces: SceneId[];
  /** The note for the activity just finished. */
  pieceNote: PieceNote | null;
  /** Pieces the lantern makers added at the bell (spec §2.4); 0 if the lantern was complete. */
  autoCompleted: number;
  /** The float test's question, while open. */
  floatTest: OpenFloatTest | null;
  /** The lantern on the water: the same hold (`floatTestMs`) for both answers, where the boat is. */
  floating: { with: "group" | "alone" } | null;
  /** The float test is done: the HUD shows the "Lantern floats" stamp (the same for both answers). */
  floated: boolean;
  /** Sky: 0 at the start of phase A, 1 at the bell (evening falls; no clock on screen). */
  daylight(): number;
  /** Named villagers moored at the scene's dock who can be invited now (solo, mid-activity). */
  nearby(): VillagerId[];
  /** Positions of the other boats for the map. */
  others(): readonly { id: string; at: Point; color: string }[];
  openScene(dock: DockId): void;
  closeScene(reason?: LeaveReason): void;
  chooseSpot(c: Configuration): void;
  moveToSolo(): void;
  again(): void;
  inviteNearby(id: VillagerId): void;
  goOnAlone(): void;
  respond(accepted: boolean): void;
  /** The float test: with everyone at the square, or alone at a quiet spot (no travel either way). */
  answerFloatTest(choice: "group" | "alone"): void;
  /** Group decision: suggest one of the two (index into `options` as shown). */
  suggest(optionIndex: 0 | 1): void;
  /** Debug only: ring the treasurer's bell now. */
  endNow(): void;
}

export const FAREWELL_MS = 1_800;
export const POSITION_SAMPLE_MS = 1_000;

/**
 * Phase A, making the lantern (Lantern Night spec §2; festival PRD §5): the boat, the attraction
 * and quiet scenes, the scheduled moments and the companions, until the treasurer's bell. All
 * logging happens in actions (called from handlers) and in timers they start. The phase clock
 * runs on active time (ActiveClock); villagers follow it.
 */
export function createMaking(deps: MakingDeps) {
  const { logger } = deps;
  const clock = new ActiveClock({
    activeMsBetween: deps.activeMsBetween,
    now: deps.now,
    timers: deps.timers,
    scale: deps.config.timeScale,
  });
  // position samples: every 1 s of active time on the map, never sped up
  const sampleClock = new ActiveClock({ activeMsBetween: deps.activeMsBetween, now: deps.now, timers: deps.timers });
  const swapDecisions = decisionSwapFor(deps.seed);
  const floatOrder = socialOrderFor(deps.seed, "float_test");
  let floatTimer: unknown = null;
  let floatWatch: (() => void) | null = null;
  let farewellTimer: unknown = null;
  let uiTimer: unknown = null;
  let decisionTimer: unknown = null;
  let endBellWatch: (() => void) | null = null;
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
      return !!(s.invitation || s.decision || s.floatTest || s.floating || s.ended);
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
    if (s.ended) {
      if (dock === TRADING_DOCK) finish();
      return;
    }
    if (isOpenActivity(dock) || isQuietDock(dock)) s.openScene(dock);
  }

  function showMoment(m: Moment, deferredMs: number) {
    const s = store.getState();
    if (s.ended) return;
    if (m.kind === "bell") return bell(deferredMs);
    if (m.kind === "float_test") {
      logger.log("float_test_offer", { deferredMs, where: where(), buttonOrder: floatOrder });
      store.setState({ floatTest: { where: where(), shownAt: deps.now(), order: floatOrder }, farewell: null });
      return;
    }
    if (m.kind === "decision") {
      const def = GROUP_DECISIONS.find((d) => d.decisionId === m.decisionId)!;
      const { pair, fallback, bothUseful } = pairFor(def, currentAttraction(), s.pieces);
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
        bothUseful,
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

  /**
   * The treasurer's bell (spec §2.4): the activity ends at its natural pause (the queue waited for
   * it, ≤ 20 s), companions part, and the boat sails to the treasurer's boat by itself.
   */
  function bell(deferredMs: number) {
    const s = store.getState();
    logger.log("making_end", { deferredMs, where: where() });
    s.scene?.run?.getState().abandon("bell");
    clock.stop();
    sampleClock.stop();
    for (const [id] of follows) logger.log("group_follow", { decisionId: id, followed: false });
    follows.clear();
    leaveAll("villager");
    deps.timers.clearInterval(uiTimer);
    if (decisionTimer !== null) deps.timers.clearTimeout(decisionTimer); // debug end only: the queue waits otherwise
    decisionTimer = null;
    if (floatTimer !== null) deps.timers.clearTimeout(floatTimer);
    floatTimer = null;
    floatWatch?.();
    floatWatch = null;
    // no failure (spec §2.4): the lantern makers add the missing pieces
    const missing = missingAtBell(s.pieces.length, deps.config.piecesRequired);
    if (missing > 0) logger.log("lantern_complete", { pieces: deps.config.piecesRequired, autoCompleted: missing });
    store.setState({
      autoCompleted: missing,
      pieceNote: null,
      ended: true,
      clockMs: deps.config.makingMs,
      scene: null,
      invitation: null,
      decision: null,
      floatTest: null,
      floating: null,
      farewell: null,
      detours: {},
    });
    const b = boat.getState();
    if (b.docked === TRADING_DOCK && !b.voyage) finish();
    else {
      endBellWatch = deps.watch(); // the sail to the treasurer is watched, like any voyage
      b.sailTo({ dock: TRADING_DOCK }, "auto");
    }
  }

  function finish() {
    endBellWatch?.();
    endBellWatch = null;
    deps.onEnd?.();
  }

  /**
   * A finished activity gives its source's piece, once (spec §2.2): the same piece, note and
   * feedback whatever the spot or company. A repeat logs `isNew: false` and changes nothing.
   */
  function givePiece(source: SceneId, configuration: Configuration) {
    const s = store.getState();
    const known = s.pieces.indexOf(source);
    const isNew = known < 0;
    const pieces = isNew ? [...s.pieces, source] : s.pieces;
    logger.log("lantern_piece", {
      sourceId: source,
      sourceType: sourceType(source),
      configuration,
      pieceIndex: isNew ? pieces.length : known + 1,
      isNew,
    });
    store.setState({ pieces, pieceNote: { source, isNew, n: (s.pieceNote?.n ?? 0) + 1 } });
    if (isNew && pieces.length === deps.config.piecesRequired)
      logger.log("lantern_complete", { pieces: pieces.length, autoCompleted: 0 });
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
          givePiece(dock, c);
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

  const store: StoreApi<MakingState> = createStore<MakingState>()((set, get) => ({
    clockMs: 0,
    scene: null,
    companions: [],
    invitation: null,
    farewell: null,
    decision: null,
    detours: {},
    ended: false,
    pieces: [],
    pieceNote: null,
    autoCompleted: 0,
    floatTest: null,
    floating: null,
    floated: false,

    daylight: () => Math.min(1, get().clockMs / deps.config.makingMs),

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

    openScene(dock) {
      if (get().ended || get().floating || !(isOpenActivity(dock) || isQuietDock(dock))) return;
      const prev = get().scene;
      if (prev?.dock === dock) return;
      set({ pieceNote: null });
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
      set({ pieceNote: null });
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

    answerFloatTest(choice) {
      const ft = get().floatTest;
      if (!ft) return;
      logger.log("float_test_response", { choice, latencyMs: Math.round(deps.now() - ft.shownAt), buttonOrder: ft.order });
      // both answers cost the same: the activity (if any) ends, the boat stays, the scene opens in place
      get().scene?.run?.getState().abandon("float_test");
      set({ floatTest: null, floating: { with: choice }, scene: null });
      floatWatch = deps.watch(); // watching the lantern on the water: no input needed to stay active
      floatTimer = deps.timers.setTimeout(() => {
        floatTimer = null;
        floatWatch?.();
        floatWatch = null;
        set({ floating: null, floated: true });
        queue.pause();
      }, deps.config.floatTestMs);
    },

    suggest(i) {
      const d = get().decision;
      if (!d || d.destination) return;
      const destination = d.options[i];
      decide(destination, destination === d.pair[0] ? "suggestA" : "suggestB");
    },

    endNow() {
      if (!get().ended) bell(0);
    },
  }));

  /** Starts phase A: the clock, the moments, the samples. Call once, from a handler. */
  function start() {
    clock.start();
    sampleClock.start();
    const moments: { atMs: number; m: Moment }[] = [
      ...INVITATIONS.map((inv) => ({
        atMs: inv.atMs,
        m: { kind: "invitation", inviteId: inv.inviteId, villagerId: inv.villagerId } as Moment,
      })),
      ...GROUP_DECISIONS.map((d) => ({ atMs: d.atMs, m: { kind: "decision", decisionId: d.decisionId } as Moment })),
      { atMs: FLOAT_TEST_AT_MS, m: { kind: "float_test" } },
      { atMs: deps.config.makingMs, m: { kind: "bell" } },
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

const round = (v: number) => Math.round(v * 10_000) / 10_000;

export type Making = ReturnType<typeof createMaking>;
