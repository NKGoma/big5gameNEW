import type {
  CuePresentation,
  KiteOutcome,
  Landscape,
  SequenceEvent,
  SequenceFile,
  SequenceId,
  WonderId,
} from "@little-worlds/schema";
import { wondersOf } from "../camera/subjects.ts";

export type CueVisual = CuePresentation["visual"];
import type { Logger, OpportunityTracker } from "@little-worlds/measurement";
import { createStore, type StoreApi } from "zustand/vanilla";

/**
 * The environmental event system for one landscape (wind traveller PRD §6). Deterministic: every
 * moment comes from the sequence file and the landscape's active-time clock, never from the
 * player's behavior (no escalation, §12.4). Windows (§6.2), in clock time:
 *
 *   [ baseline ][ cue → resolution ][ (interruption) ][ recovery ]
 *
 * NU and SU cues are shown the same way (the sequence's one `presentation`); only the caption
 * differs. An interruption makes the kite hang for `interruptionMs`, then it recovers on its own;
 * sky clicks during it are counted (logged once per second) and change nothing. The weather card's
 * line changes only at the scripted moments below. If the player is moving between viewpoints when
 * an event is due, it waits for the move to end (at most 10 s, logged as `delayMs`), and every later
 * event of the landscape moves by the same amount.
 */

/** The clock of one landscape: active ms (× timeScale) since the landscape began; pausable. */
export interface LandscapeClock {
  elapsed(): number;
  /** Runs fn once the clock reaches ms; returns a cancel function. `late`: after the others due then. */
  at(ms: number, fn: () => void, opts?: { late?: boolean }): () => void;
}

export interface WeatherState {
  /** The weather card's current line (a text id). */
  card: string;
  /** A caption on screen, with the clock time it goes away. */
  caption: { textId: string; until: number } | null;
  /** The cue's visible change (clouds or mist), from the cue to the resolution. */
  cue: { eventId: string; visual: CueVisual; size: number; fadeInMs: number; since: number } | null;
  /** A pleasant change after a resolution (golden light, on the target wonder too), until the clock time given. */
  glow: { until: number; target: WonderId } | null;
  /** The kite hangs (string tangled or wind paused); a soft mist covers the event's target wonder. */
  interruption: { eventId: string; announced: boolean; since: number; until: number; target: WonderId } | null;
  /** The wonder the current (or last) event is about: captions and card lines name it (photo journey spec §5.1). */
  target: WonderId | null;
  /** The analysis window the landscape is in now (photo snaps log it as `windowContext`). */
  window: { eventId: string; window: "baseline" | "cue" | "interruption" | "recovery" } | null;
  /** Every window of this landscape has ended. */
  done: boolean;
}

export interface WeatherDeps {
  logger: Logger;
  opportunities: OpportunityTracker;
  clock: LandscapeClock;
  sequence: SequenceFile;
  landscape: Landscape;
  config: { baselineMs: number; resolutionMs: number; interruptionMs: number; recoveryMs: number };
  /** The player is moving between viewpoints: an event waits (max MAX_EVENT_DELAY_MS). */
  busy: () => boolean;
  /** Session time (ms), for the once-per-second interruption inputs. */
  now: () => number;
  timers: { setTimeout(fn: () => void, ms: number): unknown; clearTimeout(h: unknown): void };
  /** A recovery window ended (version B shows a check-in here). */
  onRecoveryEnd?: (eventId: string) => void;
  /** The event's target wonder, chosen when the event begins (photo journey spec §5.1). */
  target?: () => { target: WonderId; targetPhotographed: boolean };
  /** Whether a wonder is in the album now (logged at an announced interruption's start). */
  photographed?: (id: string) => boolean;
}

export const MAX_EVENT_DELAY_MS = 10_000;
const BUSY_POLL_MS = 200;
/** A pleasant change stays this long (clock ms). */
export const GLOW_MS = 15_000;

export type Weather = ReturnType<typeof createWeather>;

export function createWeather(deps: WeatherDeps) {
  const { logger, clock, config, sequence, landscape } = deps;
  const events = sequence.events.filter((e) => e.landscape === landscape).sort((a, b) => a.onsetMs - b.onsetMs);
  const pres = sequence.presentation;
  const seqId: SequenceId = sequence.id;
  const store: StoreApi<WeatherState> = createStore<WeatherState>()(() => ({
    card: sequence.landscapeCard[landscape],
    caption: null,
    cue: null,
    glow: null,
    interruption: null,
    target: null,
    window: null,
    done: events.length === 0,
  }));
  const set = (p: Partial<WeatherState>) => store.setState(p);
  const cancels: (() => void)[] = [];
  const at = (ms: number, fn: () => void) => cancels.push(clock.at(ms, fn));
  let shift = 0;
  let stopped = false;
  let pending = events.length;

  // interruption inputs, logged once per second of session time while they come in
  let inputs = 0;
  let inputTimer: unknown = null;
  const flushInputs = (eventId: string) => {
    if (inputs > 0) logger.log("interruption_input", { eventId, count: inputs });
    inputs = 0;
    if (inputTimer !== null) deps.timers.clearTimeout(inputTimer);
    inputTimer = null;
  };

  const mark = (eventId: string, window: "baseline" | "cue" | "interruption" | "recovery", edge: "start" | "end") => {
    logger.log("window_mark", { eventId, window, edge });
    if (edge === "start") set({ window: { eventId, window } });
    else {
      const w = store.getState().window;
      if (w && w.eventId === eventId && w.window === window) set({ window: null });
    }
  };

  const caption = (textId: string | null) => {
    if (textId) set({ caption: { textId, until: clock.elapsed() + pres.captionMs } });
  };

  const recovery = (e: SequenceEvent, from: number) => {
    mark(e.eventId, "recovery", "start");
    at(from + config.recoveryMs, () => {
      mark(e.eventId, "recovery", "end");
      pending--;
      if (pending === 0) set({ done: true });
      deps.onRecoveryEnd?.(e.eventId);
    });
  };

  const interrupt = (e: SequenceEvent, from: number, announced: boolean, delayMs: number, target: WonderId) => {
    flushInputs(e.eventId);
    const targetPhotographed = deps.photographed?.(target) ?? false;
    logger.log("interruption_start", { eventId: e.eventId, announced, delayMs, target, targetPhotographed });
    mark(e.eventId, "interruption", "start");
    set({ interruption: { eventId: e.eventId, announced, since: from, until: from + config.interruptionMs, target } });
    at(from + config.interruptionMs, () => {
      flushInputs(e.eventId);
      set({ interruption: null, ...(e.endCard ? { card: e.endCard } : {}) });
      logger.log("interruption_end", { eventId: e.eventId, announced });
      mark(e.eventId, "interruption", "end");
      recovery(e, from + config.interruptionMs);
    });
  };

  /** `t`: the clock time the event begins (its onset, plus any wait for a move). */
  const begin = (e: SequenceEvent, delayMs: number, t: number) => {
    deps.opportunities.encounter({
      opportunityId: `weather:${e.eventId}`,
      kind: "weather_event",
      context: { type: e.type, landscape, sequence: seqId },
    });
    const { target, targetPhotographed } = deps.target?.() ?? {
      target: wondersOf(landscape)[0]!.id as WonderId,
      targetPhotographed: false,
    };
    set({ target });
    if (e.type === "BI") {
      interrupt(e, t, false, delayMs, target);
      return;
    }
    logger.log("event_cue", {
      eventId: e.eventId,
      type: e.type,
      landscape,
      sequence: seqId,
      delayMs,
      target,
      targetPhotographed,
    });
    mark(e.eventId, "cue", "start");
    set({
      cue: { eventId: e.eventId, visual: pres.visual, size: pres.size, fadeInMs: pres.fadeInMs, since: t },
      ...(e.cueCard ? { card: e.cueCard } : {}),
    });
    caption(e.cueText);
    at(t + config.resolutionMs, () => {
      const outcome: KiteOutcome = e.outcome;
      logger.log("event_resolve", { eventId: e.eventId, outcome });
      mark(e.eventId, "cue", "end");
      set({
        cue: null,
        ...(e.resolveCard ? { card: e.resolveCard } : {}),
        ...(outcome === "pleasant" ? { glow: { until: t + config.resolutionMs + GLOW_MS, target } } : {}),
      });
      caption(e.resolveText);
      if (outcome === "interruption") interrupt(e, t + config.resolutionMs, true, 0, target);
      else recovery(e, t + config.resolutionMs);
    });
  };

  /** The event's onset arrived: start now, or wait for the move between viewpoints to end. */
  const due = (e: SequenceEvent, scheduledAt: number) => {
    mark(e.eventId, "baseline", "end");
    let waitedForMove = false;
    const tryStart = () => {
      if (stopped) return;
      const waited = clock.elapsed() - scheduledAt;
      if (deps.busy() && waited < MAX_EVENT_DELAY_MS) {
        waitedForMove = true;
        at(clock.elapsed() + BUSY_POLL_MS, tryStart);
        return;
      }
      // the clock ticks every 100 ms (later when the browser is busy): an event that did not wait
      // for a move has no delay, and every later moment of it is timed from its scheduled onset,
      // not from the tick that ran it, so a late tick never makes two windows overlap
      const delayMs = waitedForMove ? Math.max(0, Math.round(waited)) : 0;
      // later events of this landscape keep their spacing
      if (delayMs > 0) {
        shift += delayMs;
        reschedule(events.indexOf(e) + 1);
      }
      begin(e, delayMs, scheduledAt + delayMs);
    };
    tryStart();
  };

  const scheduled: (() => void)[] = [];
  const reschedule = (from: number) => {
    for (const c of scheduled.splice(0)) c();
    for (const e of events.slice(from)) {
      const onset = e.onsetMs + shift;
      // late: a baseline that starts where the previous recovery ends starts after it (and after a
      // version B check-in that the recovery's end opens)
      scheduled.push(clock.at(onset - config.baselineMs, () => mark(e.eventId, "baseline", "start"), { late: true }));
      scheduled.push(clock.at(onset, () => due(e, onset)));
    }
  };

  return {
    store,
    /** Schedules every event of the landscape on its clock. */
    start() {
      reschedule(0);
    },
    /** A click in the sky. True while the kite hangs: the click is counted and does nothing. */
    skyClick(): boolean {
      const i = store.getState().interruption;
      if (!i) return false;
      inputs++;
      if (inputTimer === null) inputTimer = deps.timers.setTimeout(() => flushInputs(i.eventId), 1000);
      return true;
    },
    /** The landscape is left: nothing more fires. */
    stop() {
      stopped = true;
      for (const c of scheduled.splice(0)) c();
      for (const c of cancels.splice(0)) c();
      const i = store.getState().interruption;
      if (i) flushInputs(i.eventId);
    },
  };
}
