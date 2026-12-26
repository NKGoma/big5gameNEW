import type { Crate, DockId, FestivalConfig, SocialOrder } from "@little-worlds/schema";
import { ActiveClock, type Logger, type TimerApi } from "@little-worlds/measurement";
import { createStore } from "zustand/vanilla";
import { createBoatStore, type BoatStore } from "../canals/boat.ts";
import { CENTER, nodePoint, type Point } from "../canals/graph.ts";
import { MAP_DOCKS } from "../canals/docks.ts";
import { VILLAGERS } from "../villagers/villagers.ts";
import { socialOrderFor } from "../measurement/counterbalance.ts";
import { TRADING_DOCK, cratesShown, menuAt } from "./menus.ts";

/** "Rest by the water" (PRD §6.4): 30 s, no tokens. Never sped up, like a trip. */
export const REST_MS = 30_000;
/** The lantern parade (PRD §6.6): 1 min, the same for everyone. `?speed=` shortens it. */
export const PARADE_MS = 60_000;
/** How long the plain "Delivered" note stays. */
export const DELIVERED_NOTE_MS = 2_500;

export interface DeliveriesDeps {
  logger: Logger;
  /** Session time. */
  now: () => number;
  timers: TimerApi;
  /** Holds the activity tracker active (sailing, resting, the parade are watched). */
  watch: () => () => void;
  activeMsBetween: (t0: number, t1: number) => number;
  seed: number;
  config: Pick<FestivalConfig, "deliveryMs" | "timeScale" | "cargoSpeedFactor">;
  enterPhase?: (phase: "parade") => void;
}

export interface ShownMenu {
  menuId: number;
  /** Left to right, as logged. */
  crates: Crate[];
  shownAt: number;
}

export interface Cargo {
  crate: Crate;
  menuId: number;
  loadedAt: number;
}

/** The finale position question (Lantern Night spec §5), open at sunset until answered. */
export interface OpenFinale {
  shownAt: number;
  /** `social_first`: "Sail in the middle of the flotilla" on the left. Seeded per participant. */
  order: SocialOrder;
}

export type DeliveriesPhase = "deliveries" | "finale" | "parade" | "done";

export interface DeliveriesState {
  phase: DeliveriesPhase;
  /** Position in the menu schedule (advances with every choice). */
  menuIndex: number;
  /** The menu waiting at the trading dock (null while a crate is aboard or the player rests). */
  menu: ShownMenu | null;
  cargo: Cargo | null;
  resting: { menuId: number; startedAt: number } | null;
  /** The crate just unloaded (the plain note shows for a moment). */
  delivered: string | null;
  tokens: { self: number; other: number };
  /** Docks lit by the player's crates, in the order lit (each once). */
  lit: DockId[];
  /** At sunset the villagers light every remaining dock (the same route for everyone). */
  allLit: boolean;
  /** The finale question, open between sunset and the parade. */
  finale: OpenFinale | null;
  paradeStartedAt: number;
  /** Where to be for the parade; logs finale_position. The parade is the same for both answers. */
  answerFinale(position: "flotilla" | "quiet_bank"): void;
  /** The docks that glow on the map now. */
  litDocks(): readonly DockId[];
  /** Load a crate shown on the menu, or rest by the water. Logs delivery_choice. */
  choose(choice: string): void;
  /** Debug: sunset now; during the parade, skip to its end (the finale question waits for an answer). */
  endNow(): void;
  /** The other boats: moored at the square during deliveries, in the parade at sunset. */
  others(): readonly { id: string; at: Point; color: string }[];
  /** The player's boat during the parade (null before: the boat store places it). */
  paradeBoat(reducedMotion: boolean): Point | null;
  /** 0 at the start of the deliveries, 1 at sunset (the sky only; no clock on screen). */
  daylight(): number;
}

/** The outer ring of docks, in angle order: the parade route. */
const RING: readonly Point[] = MAP_DOCKS.filter((d) => d !== "square")
  .map((d) => nodePoint(d))
  .sort((a, b) => Math.atan2(a.y - CENTER.y, a.x - CENTER.x) - Math.atan2(b.y - CENTER.y, b.x - CENTER.x));

/** A point `u` (in ring segments, any real) along the parade route. */
function alongRing(u: number): Point {
  const n = RING.length;
  const k = ((u % n) + n) % n;
  const i = Math.floor(k);
  const a = RING[i]!;
  const b = RING[(i + 1) % n]!;
  const f = k - i;
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

/** Parade slot of every boat: the player first, then the eight villagers, evenly spaced. */
const PARADE_BOATS = 1 + VILLAGERS.length;
export function paradePosition(slot: number, progress: number): Point {
  return alongRing((slot * RING.length) / PARADE_BOATS + progress * RING.length);
}

/** Villager boats moored around the square during the deliveries. */
const MOORED = VILLAGERS.map((v, i) => ({
  id: v.id,
  at: {
    x: CENTER.x + 0.055 * Math.cos((i / VILLAGERS.length) * 2 * Math.PI),
    y: CENTER.y + 0.055 * Math.sin((i / VILLAGERS.length) * 2 * Math.PI),
  },
  color: v.color,
}));

/** The villagers' parade boats at the start of the parade, as text: equal for everyone (e2e check). */
export const PARADE_SIGNATURE = VILLAGERS.map((v, i) => {
  const p = paradePosition(i + 1, 0);
  return `${v.id}@${p.x.toFixed(3)},${p.y.toFixed(3)}`;
}).join(" ");

/**
 * Day 2's deliveries (PRD §6.4) and the lantern parade (§6.6). The cargo boat carries one crate
 * per trip; each trip starts at the trading dock with a menu from the fixed schedule. Self and
 * other crates sail, unload and read the same. Deliveries run on an active-time clock until sunset
 * (`deliveryMs`); a crate still aboard then is delivered and counted. Logging happens in actions
 * (called from handlers) and in timers they start.
 */
export function createDeliveries(deps: DeliveriesDeps) {
  const { logger } = deps;
  const clock = new ActiveClock({
    activeMsBetween: deps.activeMsBetween,
    now: deps.now,
    timers: deps.timers,
    scale: deps.config.timeScale,
  });
  const scaled = (ms: number) => Math.round(ms / deps.config.timeScale);
  let restTimer: unknown = null;
  let endRestWatch: (() => void) | null = null;
  let noteTimer: unknown = null;
  let paradeTimer: unknown = null;
  let endParadeWatch: (() => void) | null = null;

  const boat: BoatStore = createBoatStore({
    logger,
    now: deps.now,
    timers: deps.timers,
    watch: deps.watch,
    start: TRADING_DOCK,
    // the loaded cargo boat, both ways (PRD §6.4): about 20, 35 and 50 s to near, canal and far docks
    speed: () => deps.config.cargoSpeedFactor,
    onArrive: (dock) => arrived(dock),
  });

  const store = createStore<DeliveriesState>()((set, get) => ({
    phase: "deliveries",
    menuIndex: 0,
    menu: null,
    cargo: null,
    resting: null,
    delivered: null,
    tokens: { self: 0, other: 0 },
    lit: [],
    allLit: false,
    finale: null,
    paradeStartedAt: 0,

    answerFinale(position) {
      const { finale, phase } = get();
      if (phase !== "finale" || !finale) return;
      logger.log("finale_position", {
        position,
        latencyMs: Math.round(deps.now() - finale.shownAt),
        buttonOrder: finale.order,
      });
      set({ phase: "parade", finale: null, paradeStartedAt: deps.now() });
      paradeTimer = deps.timers.setTimeout(endParade, scaled(PARADE_MS));
    },

    litDocks() {
      const { allLit, lit } = get();
      return allLit ? MAP_DOCKS : lit;
    },

    choose(choice) {
      const s = get();
      const b = boat.getState();
      if (s.phase !== "deliveries" || !s.menu || s.cargo || s.resting || b.docked !== TRADING_DOCK || b.voyage) return;
      const { menu } = s;
      const position = choice === "rest" ? null : menu.crates.findIndex((c) => c.crateId === choice);
      if (position === -1) return;
      const now = deps.now();
      logger.log("delivery_choice", {
        menuId: menu.menuId,
        choice,
        position,
        latencyMs: Math.round(now - menu.shownAt),
      });
      if (position === null) {
        endRestWatch = deps.watch();
        restTimer = deps.timers.setTimeout(() => endRest(false), REST_MS);
        set({ menu: null, menuIndex: s.menuIndex + 1, resting: { menuId: menu.menuId, startedAt: now } });
      } else {
        set({
          menu: null,
          menuIndex: s.menuIndex + 1,
          cargo: { crate: menu.crates[position]!, menuId: menu.menuId, loadedAt: now },
        });
      }
    },

    endNow() {
      if (get().phase === "deliveries") sunset();
      else if (get().phase === "parade") endParade();
    },

    others() {
      if (get().phase === "deliveries" || get().phase === "finale") return MOORED;
      const p = paradeProgress(false);
      return MOORED.map((m, i) => ({ ...m, at: paradePosition(i + 1, p) }));
    },

    paradeBoat(reducedMotion) {
      if (get().phase === "deliveries" || get().phase === "finale") return null;
      return paradePosition(0, paradeProgress(reducedMotion));
    },

    daylight() {
      return Math.min(1, clock.elapsed() / deps.config.deliveryMs);
    },
  }));

  /** Share of the parade loop done (still with reduced motion). */
  function paradeProgress(reducedMotion: boolean): number {
    const s = store.getState();
    if (reducedMotion || s.phase === "deliveries" || s.phase === "finale") return 0;
    return Math.min(1, (deps.now() - s.paradeStartedAt) / scaled(PARADE_MS));
  }

  function showMenu() {
    const s = store.getState();
    if (s.phase !== "deliveries" || s.cargo || s.resting) return;
    const def = menuAt(s.menuIndex);
    const crates = cratesShown(def, deps.seed);
    logger.log("delivery_menu_shown", { menuId: def.menuId, crates });
    store.setState({ menu: { menuId: def.menuId, crates, shownAt: deps.now() } });
  }

  function arrived(dock: DockId) {
    const s = store.getState();
    if (s.phase !== "deliveries") return;
    if (s.cargo && dock === s.cargo.crate.dockId) deliver(false);
    else if (dock === TRADING_DOCK && !s.cargo) showMenu();
  }

  function deliver(auto: boolean) {
    const { cargo, tokens, lit } = store.getState();
    if (!cargo) return;
    const { crate } = cargo;
    logger.log("delivery_complete", {
      crateId: crate.crateId,
      menuId: cargo.menuId,
      beneficiary: crate.beneficiary,
      distance: crate.distance,
      tokens: crate.tokens,
      tripMs: Math.round(deps.now() - cargo.loadedAt),
      auto,
    });
    // a box of canal lights: the same string at the dock whoever the crate was for (spec §4)
    logger.log("canal_lit", { dockId: crate.dockId, crateId: crate.crateId });
    store.setState({
      cargo: null,
      lit: lit.includes(crate.dockId) ? lit : [...lit, crate.dockId],
      delivered: crate.crateId,
      tokens: { ...tokens, [crate.beneficiary]: tokens[crate.beneficiary] + crate.tokens },
    });
    if (noteTimer !== null) deps.timers.clearTimeout(noteTimer);
    noteTimer = deps.timers.setTimeout(() => {
      noteTimer = null;
      store.setState({ delivered: null });
    }, DELIVERED_NOTE_MS);
  }

  function endRest(bySunset: boolean) {
    const r = store.getState().resting;
    if (!r) return;
    if (restTimer !== null) deps.timers.clearTimeout(restTimer);
    restTimer = null;
    endRestWatch?.();
    endRestWatch = null;
    logger.log("delivery_rest_end", { menuId: r.menuId, durationMs: Math.round(deps.now() - r.startedAt), bySunset });
    store.setState({ resting: null });
    if (!bySunset) showMenu();
  }

  /**
   * Sunset (PRD §6.4): no failure; a crate aboard is delivered and counted, the villagers light the
   * remaining docks (spec §4), and the finale question opens (spec §5). Then the parade.
   */
  function sunset() {
    if (store.getState().phase !== "deliveries") return;
    clock.stop();
    deliver(true);
    endRest(true);
    boat.getState().stop();
    deps.enterPhase?.("parade");
    endParadeWatch = deps.watch();
    store.setState({
      phase: "finale",
      menu: null,
      allLit: true,
      finale: { shownAt: deps.now(), order: socialOrderFor(deps.seed, "finale") },
    });
  }

  function endParade() {
    if (store.getState().phase !== "parade") return;
    if (paradeTimer !== null) deps.timers.clearTimeout(paradeTimer);
    paradeTimer = null;
    endParadeWatch?.();
    endParadeWatch = null;
    store.setState({ phase: "done", paradeStartedAt: deps.now() - scaled(PARADE_MS) });
  }

  /** Starts the deliveries at the trading dock: the clock and the first menu. Call once, from a handler. */
  function start() {
    if (clock.running) return;
    logger.log("dock_arrive", { dockId: TRADING_DOCK });
    clock.start();
    clock.at(deps.config.deliveryMs, sunset);
    showMenu();
  }

  return { store, boat, clock, start };
}

export type Deliveries = ReturnType<typeof createDeliveries>;
