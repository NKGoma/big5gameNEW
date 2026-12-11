import { LANDSCAPES, type KiteConfig, type KiteVersion, type Landscape, type SequenceFile } from "@little-worlds/schema";
import { ActiveClock, type Logger, type OpportunityTracker, type TimerApi } from "@little-worlds/measurement";
import { createStore, type StoreApi } from "zustand/vanilla";
import { createFlight, type FlightStore } from "../flight/flight.ts";
import { createWeather, type Weather } from "../weather/engine.ts";
import { createAlbum, type Album } from "../camera/album.ts";
import { subjectsOf } from "../camera/subjects.ts";
import type { Subject } from "../camera/camera.ts";
import { chooseTarget } from "../camera/targeting.ts";
import { wondersOf } from "../camera/subjects.ts";

/**
 * The journey across the island (wind traveller PRD §4): meadow → coast → summit, in this order.
 * Each landscape has its own active-time clock (× timeScale in development: every window and the
 * landscape's time shrink together), the weather engine running on it, and
 * the kite. The landscape's time is up once `landscapeMs` has passed and its last event window has
 * ended (a window is never cut short); no event comes after that. "Travel on" then appears as soon
 * as the landscape's two wonders are in the album (photo journey spec §6): until then a gentle line
 * says how many are left, with no time limit (`landscape_overtime`). The pause menu stops the clock and with it every
 * event (§12.6); so does a version B check-in (§7), which comes only after an event's recovery
 * window, never during its cue, resolution or interruption.
 */
export interface TripState {
  landscape: Landscape;
  /** "fly": in the landscape; "travel": the short calm transition to the next one. */
  stage: "fly" | "travel";
  /** Travel on is available. */
  travelReady: boolean;
  /** The landscape's time is up (clock ms) and how many wonders were missing then. */
  timeUp: { at: number; missing: number } | null;
  paused: { since: number } | null;
  /** A version B check-in after an event (eventId). */
  checkin: { at: string; shownAt: number } | null;
  weather: Weather;
  flight: FlightStore;
  clock: ActiveClock;
}

export interface TripDeps {
  logger: Logger;
  opportunities: OpportunityTracker;
  now: () => number;
  timers: TimerApi;
  watch: () => () => void;
  activeMsBetween: (t0: number, t1: number) => number;
  /** Idle threshold in the landscapes (kiteIdleMs) and back to the default afterwards. */
  setIdleThreshold: (ms: number) => void;
  config: KiteConfig;
  version: KiteVersion;
  sequence: SequenceFile;
  enterPhase: (phase: Landscape) => void;
  /** After the summit: the album is sent to grandma. */
  onDone: (album: Album) => void;
  /** The wind pauses / comes back (sound only). */
  onWindResting?: (resting: boolean) => void;
  /** A photo was taken (sound only: the same shutter for every photo). */
  onPhoto?: () => void;
}

/** The calm transition between landscapes (watched). */
export const TRAVEL_MS = 3_000;

export type Trip = ReturnType<typeof createTrip>;

export function createTrip(deps: TripDeps) {
  const { logger, config } = deps;
  let unsub: (() => void) | null = null;
  let travelTimer: unknown = null;

  const makeLandscape = (landscape: Landscape) => {
    const clock = new ActiveClock({
      activeMsBetween: deps.activeMsBetween,
      now: deps.now,
      timers: deps.timers,
      scale: config.timeScale,
    });
    // the weather runs on the clock scaled like the landscape, so windows keep their proportions
    const weather = createWeather({
      logger,
      opportunities: deps.opportunities,
      clock,
      sequence: deps.sequence,
      landscape,
      config,
      busy: () => !!flight.getState().moving,
      now: deps.now,
      timers: deps.timers,
      target: () => {
        const f = flight.getState();
        const now = deps.now();
        return chooseTarget(landscape, photographed(), f.position(now), f.viewAt(now));
      },
      photographed: (id) => !!album.store.getState().photos[id],
      onRecoveryEnd: (eventId) => {
        if (deps.version !== "B") return;
        clock.pause();
        logger.log("checkin_shown", { at: eventId });
        store.setState({ checkin: { at: eventId, shownAt: deps.now() } });
      },
    });
    const flight = createFlight({
      logger,
      now: deps.now,
      timers: deps.timers,
      watch: deps.watch,
      hanging: () => weather.skyClick(),
      landscape,
    });
    return { clock, weather, flight };
  };

  const album = createAlbum({ logger, now: deps.now, timers: deps.timers });
  const photographed = () => new Set(Object.keys(album.store.getState().photos));
  const missingHere = (l: Landscape) => wondersOf(l).filter((w) => !album.store.getState().photos[w.id]).length;
  const first = makeLandscape(LANDSCAPES[0]);
  const store: StoreApi<TripState> = createStore<TripState>()(() => ({
    landscape: LANDSCAPES[0],
    stage: "fly",
    travelReady: false,
    timeUp: null,
    paused: null,
    checkin: null,
    ...first,
  }));

  const enter = (landscape: Landscape) => {
    const s = store.getState();
    deps.enterPhase(landscape);
    logger.log("landscape_enter", { landscape });
    deps.setIdleThreshold(config.kiteIdleMs);
    const { clock, weather, flight } = s;
    unsub?.();
    // the kite hangs while the wind rests (an interruption), and recovers on its own
    unsub = weather.store.subscribe((w, prev) => {
      if (w.interruption && !prev.interruption) {
        flight.hang();
        deps.onWindResting?.(true);
      } else if (!w.interruption && prev.interruption) deps.onWindResting?.(false);
      if (w.done && !prev.done) checkTravel();
    });
    clock.start();
    clock.at(config.landscapeMs, () => checkTravel());
    weather.start();
  };

  const checkTravel = (force = false) => {
    const s = store.getState();
    if (s.stage !== "fly" || s.travelReady) return;
    const now = s.clock.elapsed(); // read once: no overtime when the wonders are in at time-up
    let timeUp = s.timeUp;
    if (!timeUp) {
      if (!force && !(now >= config.landscapeMs && s.weather.store.getState().done)) return;
      timeUp = { at: now, missing: missingHere(s.landscape) };
      store.setState({ timeUp });
    }
    if (missingHere(s.landscape) > 0) return;
    logger.log("landscape_overtime", {
      landscape: s.landscape,
      overtimeMs: Math.max(0, Math.round(now - timeUp.at)),
      missing: timeUp.missing,
    });
    store.setState({ travelReady: true });
  };

  const leave = () => {
    const s = store.getState();
    unsub?.();
    unsub = null;
    s.weather.stop();
    s.flight.stop();
    s.clock.stop();
    logger.log("landscape_leave", { landscape: s.landscape });
  };

  /** The subjects that cannot be photographed now: the target under the interruption's mist (spec §5.2). */
  const hidden = (): Set<string> => {
    const i = store.getState().weather.store.getState().interruption;
    return new Set(i ? [i.target] : []);
  };

  return {
    store,
    album,
    hidden,
    /** Snap (button or S): a photo of the subject in the viewfinder, if any. */
    snap(): Subject | null {
      const s = store.getState();
      if (s.stage !== "fly" || s.paused || s.checkin) return null;
      const f = s.flight.getState();
      const now = deps.now();
      const got = album.snap({
        landscape: s.landscape,
        subjects: subjectsOf(s.landscape),
        kite: f.position(now),
        view: f.viewAt(now),
        hidden: hidden(),
        windowContext: s.weather.store.getState().window?.window ?? "none",
      });
      if (got) {
        deps.onPhoto?.();
        checkTravel();
      }
      return got;
    },
    start() {
      enter(LANDSCAPES[0]);
    },
    /** The player pressed "Travel on". */
    travelOn() {
      const s = store.getState();
      if (!s.travelReady || s.stage !== "fly") return;
      leave();
      const i = LANDSCAPES.indexOf(s.landscape);
      const next = LANDSCAPES[i + 1];
      if (!next) {
        deps.setIdleThreshold(config.idleThresholdMs);
        album.stop();
        deps.onDone(album);
        return;
      }
      const endHold = deps.watch();
      store.setState({ stage: "travel", travelReady: false, timeUp: null });
      travelTimer = deps.timers.setTimeout(() => {
        travelTimer = null;
        endHold();
        store.setState({ landscape: next, stage: "fly", ...makeLandscape(next) });
        enter(next);
      }, TRAVEL_MS);
    },
    pause() {
      const s = store.getState();
      if (s.paused) return;
      s.clock.pause();
      logger.log("pause_open", {});
      store.setState({ paused: { since: deps.now() } });
    },
    resume() {
      const s = store.getState();
      if (!s.paused) return;
      logger.log("pause_close", { pausedMs: Math.round(deps.now() - s.paused.since) });
      store.setState({ paused: null });
      if (!s.checkin) s.clock.resume();
    },
    /** Version B: the check-in after an event was answered or skipped. */
    answerCheckin(worry: number | null, irritation: number | null) {
      const s = store.getState();
      if (!s.checkin) return;
      const skipped = worry === null && irritation === null;
      logger.log("checkin_response", {
        at: s.checkin.at,
        worry,
        irritation,
        skipped,
        latencyMs: Math.round(deps.now() - s.checkin.shownAt),
      });
      store.setState({ checkin: null });
      if (!s.paused) s.clock.resume();
    },
    /** Debug only: the landscape's time is up at once (the weather still runs to its end; the wonders are still needed). */
    debugSkip() {
      checkTravel(true);
    },
    /** The game ends here (Stop, or the page is closed): nothing more fires. */
    stop() {
      if (travelTimer !== null) deps.timers.clearTimeout(travelTimer);
      const s = store.getState();
      unsub?.();
      s.weather.stop();
      s.flight.stop();
      s.clock.stop();
      album.stop();
    },
  };
}
