import { OpportunityTracker } from "@little-worlds/measurement";
import { GameEventSchema, type AnyGameEvent, type KiteConfig, type KiteVersion, type SequenceId } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { startedSession } from "../../test/fixtures.ts";
import { sequence } from "../data.ts";
import { createTrip, TRAVEL_MS, type Trip } from "./trip.ts";
import { aimFor, bestInFrame } from "../camera/camera.ts";
import { WONDERS, subjectsOf, wondersOf } from "../camera/subjects.ts";

interface Policy {
  version?: KiteVersion;
  seq?: SequenceId;
  config?: Partial<KiteConfig>;
  /** Sky click every n seconds (0: never). */
  clickEvery?: number;
  /** Open and close the weather card every n seconds (0: never). */
  checkEvery?: number;
  /** Version B: answer a check-in after this many ms. */
  checkinMs?: number;
  /** Called every second of session time. */
  each?: (sec: number, trip: Trip, input: () => void) => void;
  /** Input every second (stays active). */
  input?: boolean;
  /** The two wonders of each landscape: at once (default), once the time is up, or never. */
  photos?: "immediately" | "late" | "never";
}

/** One step toward photographing a wonder: the viewpoint, then the kite, then Snap. */
function shootStep(trip: Trip, id: string, now: number) {
  const w = WONDERS.find((x) => x.id === id)!;
  const aim = aimFor(w)!;
  const s = trip.store.getState();
  const f = s.flight.getState();
  if (f.moving || f.glide) return;
  if (f.viewpoint !== aim.viewpoint) return s.flight.moveTo(aim.viewpoint);
  const framed = bestInFrame(subjectsOf(s.landscape), f.position(now), f.viewAt(now), trip.hidden());
  if (framed?.subject.id === id) return trip.snap();
  s.flight.target(aim.kite);
}

/** Plays a whole trip in 1 s steps; travels on as soon as it may. */
function play(p: Policy = {}) {
  const { session, time, platform, events } = startedSession({
    version: p.version ?? "A",
    sequencePolicy: p.seq ?? "S1",
    ...p.config,
  });
  const card: { t: number; id: string }[] = [];
  let done = false;
  const trip = createTrip({
    logger: session.logger,
    opportunities: new OpportunityTracker(session.logger, () => () => {}),
    now: () => session.now(),
    timers: time,
    watch: () => session.activity.watch(),
    activeMsBetween: (a, b) => session.activity.activeMsBetween(a, b),
    setIdleThreshold: (ms) => session.activity.setIdleThreshold(ms),
    config: session.config,
    version: session.version,
    sequence: sequence(session.sequence),
    enterPhase: (phase) => session.enterPhase(phase),
    onDone: () => {
      done = true;
    },
  });
  trip.start();
  const watchCard = () => {
    const w = trip.store.getState().weather;
    card.push({ t: session.now(), id: w.store.getState().card });
    return w.store.subscribe((s, prev) => {
      if (s.card !== prev.card) card.push({ t: session.now(), id: s.card });
    });
  };
  let unwatch = watchCard();
  let landscape = trip.store.getState().landscape;
  let checkinSince: number | null = null;
  for (let sec = 1; sec < 3_000 && !done; sec++) {
    time.advance(1_000);
    if (p.input !== false) platform.input();
    const s = trip.store.getState();
    if (s.landscape !== landscape && s.stage === "fly") {
      landscape = s.landscape;
      unwatch();
      unwatch = watchCard();
    }
    p.each?.(sec, trip, () => platform.input());
    if (s.checkin) {
      checkinSince ??= session.now();
      if (session.now() - checkinSince >= (p.checkinMs ?? 0)) {
        trip.answerCheckin(3, 2);
        checkinSince = null;
      }
      continue;
    }
    if (s.travelReady) {
      trip.travelOn();
      continue;
    }
    const photos = p.photos ?? "immediately";
    if (s.stage === "fly" && photos !== "never" && (photos === "immediately" || s.timeUp)) {
      const missing = wondersOf(s.landscape).find((w) => !trip.album.store.getState().photos[w.id]);
      if (missing) {
        shootStep(trip, missing.id, session.now());
        continue;
      }
    }
    if (s.stage === "fly" && p.clickEvery && sec % p.clickEvery === 0) s.flight.target({ x: 0.2 + (sec % 7) / 10, y: 0.3 });
    if (s.stage === "fly" && p.checkEvery && sec % p.checkEvery === 0) {
      session.logger.log("weather_card_open", { textId: s.weather.store.getState().card });
      session.logger.log("weather_card_close", { textId: s.weather.store.getState().card, openMs: 500 });
    }
  }
  unwatch();
  const all = events() as AnyGameEvent[];
  const of = <T extends AnyGameEvent["type"]>(type: T) =>
    all.filter((e) => e.type === type) as Extract<AnyGameEvent, { type: T }>[];
  return { done, all, of, card, session, trip };
}

const windowAt = (r: ReturnType<typeof play>, eventId: string, window: string, edge: string) =>
  r.of("window_mark").find((e) => e.payload.eventId === eventId && e.payload.window === window && e.payload.edge === edge)?.t;

describe("a whole trip", () => {
  for (const seq of ["S1", "S2"] as const) {
    it(`${seq}, version A: 10 windows, 8 cues, 4 interruptions (2 announced), no check-ins, valid events`, () => {
      const r = play({ seq, clickEvery: 3 });
      expect(r.done).toBe(true);
      expect(r.of("event_cue")).toHaveLength(8);
      expect(r.of("event_resolve")).toHaveLength(8);
      const starts = r.of("interruption_start");
      expect(starts).toHaveLength(4);
      expect(starts.filter((e) => e.payload.announced)).toHaveLength(2);
      expect(r.of("interruption_end")).toHaveLength(4);
      expect(r.of("checkin_shown")).toHaveLength(0);
      expect(r.of("opportunity_encountered")).toHaveLength(10);
      expect(r.of("landscape_enter").map((e) => e.payload.landscape)).toEqual(["meadow", "coast", "summit"]);
      for (const e of r.all) expect(GameEventSchema.safeParse(e).success, e.type).toBe(true);
      // every window opens and closes once
      const marks = r.of("window_mark");
      const ids = [...new Set(marks.map((m) => m.payload.eventId))];
      expect(ids).toHaveLength(10);
      for (const id of ids)
        for (const w of ["baseline", "recovery"])
          for (const edge of ["start", "end"]) expect(windowAt(r, id, w, edge), `${id} ${w} ${edge}`).toBeDefined();
    });
  }

  it("window lengths in active time are exactly the configured ones; an interruption lasts interruptionMs", () => {
    const r = play({ seq: "S1", clickEvery: 2 });
    const c = r.session.config;
    for (const e of r.of("event_cue")) {
      const id = e.payload.eventId;
      expect(windowAt(r, id, "baseline", "end")! - windowAt(r, id, "baseline", "start")!).toBe(c.baselineMs);
      expect(windowAt(r, id, "cue", "end")! - windowAt(r, id, "cue", "start")!).toBe(c.resolutionMs);
      expect(windowAt(r, id, "recovery", "end")! - windowAt(r, id, "recovery", "start")!).toBe(c.recoveryMs);
    }
    for (const e of r.of("interruption_start")) {
      const id = e.payload.eventId;
      expect(windowAt(r, id, "interruption", "end")! - windowAt(r, id, "interruption", "start")!).toBe(c.interruptionMs);
    }
  });

  it("each landscape lasts landscapeMs or until its last window ends; travel is calm and short", () => {
    const r = play({ seq: "S1" });
    const enter = r.of("landscape_enter").map((e) => e.t);
    const leave = r.of("landscape_leave").map((e) => e.t);
    // S1: the summit's last window ends at 361 s
    expect(leave.map((t, k) => t - enter[k]!)).toEqual([300_000, 300_000, 361_000]);
    expect(enter[1]! - leave[0]!).toBe(TRAVEL_MS);
  });

  it("the same schedule for a player who checks constantly and one who never checks (no escalation)", () => {
    const strip = (r: ReturnType<typeof play>) =>
      r.all
        .filter((e) => ["event_cue", "event_resolve", "interruption_start", "interruption_end", "window_mark"].includes(e.type))
        // the target follows the player's camera and album (spec §5.1); the schedule must not
        .map((e) => {
          const { target: _t, targetPhotographed: _p, ...rest } = e.payload as Record<string, unknown>;
          return `${e.t} ${e.type} ${JSON.stringify(rest)}`;
        });
    const constant = play({ seq: "S2", checkEvery: 1, clickEvery: 1 });
    const never = play({ seq: "S2" });
    expect(strip(constant)).toEqual(strip(never));
    expect(constant.of("weather_card_open").length).toBeGreaterThan(900);
  });

  it("the weather card's line changes only at the scripted moments", () => {
    const r = play({ seq: "S1", checkEvery: 1 });
    const scripted = new Set(
      r.all
        .filter(
          (e) =>
            e.type === "landscape_enter" || e.type === "event_cue" || e.type === "event_resolve" || e.type === "interruption_end",
        )
        .map((e) => e.t),
    );
    expect(r.card.length).toBeGreaterThan(10);
    for (const c of r.card) expect(scripted.has(c.t), `${c.id} at ${c.t}`).toBe(true);
  });

  it("during an interruption sky clicks change nothing and are counted, at most once a second", () => {
    const r = play({ seq: "S1", clickEvery: 1 });
    for (const s of r.of("interruption_start")) {
      const end = r.of("interruption_end").find((e) => e.payload.eventId === s.payload.eventId)!;
      const targets = r.of("kite_target").filter((e) => e.t > s.t && e.t < end.t);
      expect(targets, s.payload.eventId).toEqual([]);
      const inputs = r.of("interruption_input").filter((e) => e.payload.eventId === s.payload.eventId);
      expect(inputs.reduce((n, e) => n + e.payload.count, 0)).toBeGreaterThanOrEqual(7);
    }
  });

  it("an event due during a move between viewpoints waits for the move; later events keep their spacing", () => {
    const base = play({ seq: "S1" });
    const firstCue = base.of("event_cue")[0]!.t;
    const delayed = play({
      seq: "S1",
      each: (sec, trip) => {
        // start a move just before the first cue (35 s into the meadow)
        if (sec * 1000 === firstCue - 1000 + 0) trip.store.getState().flight.moveTo(2);
      },
    });
    const cue = delayed.of("event_cue")[0]!;
    expect(cue.payload.delayMs).toBeGreaterThan(0);
    expect(cue.payload.delayMs).toBeLessThanOrEqual(10_000);
    const shift = cue.t - firstCue;
    const second = (r: ReturnType<typeof play>) => r.all.find((e) => e.type === "interruption_start")!.t;
    expect(second(delayed) - second(base)).toBe(shift);
  });

  it("Pause stops the clock and every event; resuming continues the same schedule later", () => {
    const base = play({ seq: "S2" });
    const paused = play({
      seq: "S2",
      each: (sec, trip) => {
        if (sec === 20) trip.pause();
        if (sec === 80) trip.resume();
      },
    });
    expect(paused.of("pause_open")).toHaveLength(1);
    expect(paused.of("pause_close")[0]!.payload.pausedMs).toBe(60_000);
    const cues = (r: ReturnType<typeof play>) => r.of("interruption_start").map((e) => e.t);
    expect(cues(paused)).toEqual(cues(base).map((t) => t + 60_000));
  });

  it("the landscapes use kiteIdleMs (45 s), and the default threshold comes back after the summit", () => {
    const r = play({
      seq: "S1",
      input: false,
      each: (sec, trip, input) => {
        if (sec % 40 !== 0) return;
        input(); // a click every 40 s
        trip.store.getState().flight.target({ x: 0.5, y: 0.5 });
      },
    });
    expect(r.done).toBe(true);
    expect(r.of("idle_start")).toHaveLength(0);
    expect(r.session.activity.idleThresholdMs).toBe(r.session.config.idleThresholdMs);
  });
});

describe("version B check-ins (PRD §7, guardrail 5)", () => {
  for (const seq of ["S1", "S2"] as const) {
    it(`${seq}: one after every event's recovery window, never inside a cue, resolution or interruption`, () => {
      const r = play({ seq, version: "B", checkinMs: 7_000, clickEvery: 2 });
      expect(r.done).toBe(true);
      const shown = r.of("checkin_shown");
      expect(shown).toHaveLength(10);
      for (const s of shown) {
        const id = s.payload.at;
        expect(windowAt(r, id, "recovery", "end")).toBe(s.t);
        // nothing of any event is open at that moment
        const open = new Map<string, number>();
        for (const m of r.of("window_mark").filter((m) => m.t <= s.t)) {
          const k = `${m.payload.eventId}:${m.payload.window}`;
          open.set(k, (open.get(k) ?? 0) + (m.payload.edge === "start" ? 1 : -1));
        }
        for (const [k, n] of open) if (!k.endsWith(":recovery") || !k.startsWith(id)) expect(n, `${k} at check-in ${id}`).toBe(0);
      }
      const responses = r.of("checkin_response");
      expect(responses).toHaveLength(10);
      expect(responses.every((e) => e.payload.latencyMs === 7_000 && !e.payload.skipped)).toBe(true);
    });
  }

  it("a check-in pauses the clock: its time is left out of every window", () => {
    const a = play({ seq: "S1", version: "A" });
    const b = play({ seq: "S1", version: "B", checkinMs: 5_000 });
    const starts = (r: ReturnType<typeof play>) => r.of("interruption_start").map((e) => e.t);
    const before = (t: number) => b.of("checkin_response").filter((e) => e.t <= t).length * 5_000;
    // each B event is later by the check-ins answered before it (and its landscape's travel)
    for (const [k, t] of starts(b).entries()) expect(t - starts(a)[k]!).toBe(before(t));
  });

  it("version A never shows a check-in", () => {
    const r = play({ seq: "S2", version: "A", checkinMs: 1_000 });
    expect(r.of("checkin_shown")).toHaveLength(0);
  });
});

describe("the photo journey's events (photo journey spec §5–6)", () => {
  it("every event targets a wonder of its landscape; an unphotographed one while there is one", () => {
    const r = play({ seq: "S1", photos: "late" });
    expect(r.done).toBe(true);
    const cues = r.of("event_cue");
    expect(cues).toHaveLength(8);
    for (const c of cues) {
      expect(wondersOf(c.payload.landscape).map((w) => w.id)).toContain(c.payload.target);
      // the late bot photographs nothing before the time is up: every target is still missing
      expect(c.payload.targetPhotographed).toBe(false);
    }
    for (const i of r.of("interruption_start")) expect(i.payload.targetPhotographed).toBe(false);
  });

  it("a bot that photographs at once gets targets already in the album", () => {
    const r = play({ seq: "S1", photos: "immediately" });
    expect(r.of("event_cue").every((c) => c.payload.targetPhotographed)).toBe(true);
  });

  it("during an interruption, and only then, a mist covers exactly its target (Snap cannot take it)", () => {
    const seen: { int: string | null; target: string | null; hidden: string[] }[] = [];
    const r = play({
      seq: "S2",
      photos: "late",
      each: (_sec, trip) => {
        const i = trip.store.getState().weather.store.getState().interruption;
        seen.push({ int: i?.eventId ?? null, target: i?.target ?? null, hidden: [...trip.hidden()] });
      },
    });
    const starts = r.of("interruption_start");
    expect(starts).toHaveLength(4);
    for (const s of starts) {
      const end = r.of("interruption_end").find((e) => e.payload.eventId === s.payload.eventId)!;
      expect(end.t - s.t).toBe(r.session.config.interruptionMs);
      const during = seen.filter((x) => x.int === s.payload.eventId);
      expect(during.length).toBeGreaterThanOrEqual(7);
      for (const x of during) expect(x.hidden).toEqual([s.payload.target]);
    }
    for (const x of seen.filter((x) => x.int === null)) expect(x.hidden).toEqual([]);
  });

  it("overtime: no travel until both wonders are in the album; then one landscape_overtime per landscape", () => {
    const late = play({ seq: "S1", photos: "late" });
    expect(late.done).toBe(true);
    const over = late.of("landscape_overtime");
    expect(over.map((e) => e.payload.landscape)).toEqual(["meadow", "coast", "summit"]);
    for (const o of over) {
      expect(o.payload.missing).toBe(2);
      expect(o.payload.overtimeMs).toBeGreaterThan(0);
    }
    const early = play({ seq: "S1", photos: "immediately" });
    expect(early.of("landscape_overtime").map((e) => [e.payload.missing, e.payload.overtimeMs])).toEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
    // the same schedule for both: no event comes after the time is up, and photos never change it
    const strip = (r: ReturnType<typeof play>) =>
      r.of("window_mark").map((e) => `${e.payload.eventId} ${e.payload.window} ${e.payload.edge}`);
    expect(strip(late)).toEqual(strip(early));
  });

  it("a bot that never photographs never travels on (and is never pushed: no event after the time is up)", () => {
    const r = play({ seq: "S1", photos: "never" });
    expect(r.done).toBe(false);
    expect(r.of("landscape_leave")).toHaveLength(0);
    // only the meadow's events, all of them, and nothing after its time
    expect(r.of("event_cue").every((e) => e.payload.landscape === "meadow")).toBe(true);
    expect(r.of("opportunity_encountered")).toHaveLength(3);
    expect(r.trip.store.getState().timeUp).toMatchObject({ missing: 2 });
  });
});
