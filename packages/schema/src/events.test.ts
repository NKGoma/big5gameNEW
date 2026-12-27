import { describe, expect, it } from "vitest";
import { GameEventSchema, EVENT_TYPES, SHARED_EVENT_TYPES, WORKSHOP_EVENT_TYPES, moduleOfEventType } from "./events.ts";
import { TOOL_IDS } from "./workshop.ts";

const env = (mode: string, type: string, payload: unknown) => ({
  v: 1,
  studyId: "dev",
  participantId: "p1",
  sessionId: "00000000-0000-4000-8000-000000000001",
  mode,
  seq: 0,
  t: 0,
  wall: "2026-12-05T10:00:00.000Z",
  type,
  payload,
});

const workshopConfig = {
  mode: "W",
  studyId: "dev",
  consentVersion: "TO_VERIFY",
  showConsent: true,
  idleThresholdMs: 15000,
  seedPolicy: "participant",
  modules: { commitments: true, sanding: true, trainSet: true, planningAids: false },
  disciplineWindowMs: 180000,
  allowedDevices: ["desktop"],
  logEndpoint: "",
  allowedOrigins: [],
  completionRedirectUrl: "",
};

const museumConfig = {
  mode: "C",
  studyId: "dev",
  consentVersion: "TO_VERIFY",
  showConsent: true,
  idleThresholdMs: 15000,
  seedPolicy: "participant",
  ratingScale: { points: 7, question: "Q?", anchors: { "1": "a", "7": "b" }, showCounter: true },
  showPlaquesInWalkthrough: true,
  allowedDevices: ["desktop"],
  logEndpoint: "",
  allowedOrigins: [],
  completionRedirectUrl: "",
};

const snapshot = {
  stationId: 1,
  trigger: "leave",
  toolsRequired: 4,
  requiredToolsStored: 2,
  requiredToolsOnHomeHook: 1,
  extraToolsOut: 0,
  toolLocations: Object.fromEntries(TOOL_IDS.map((t) => [t, "hook"])),
  tinsOpen: 1,
  scrapsSpawned: 6,
  scrapsRemaining: 3,
  clutterItems: 6,
  sandingScrapsSpawned: 0,
  sandingScrapsRemaining: 0,
  sandingBlockOut: false,
  msSinceTestPressed: null,
};

const ok = (e: unknown) => GameEventSchema.safeParse(e).success;

describe("session_start.module", () => {
  it("museum sessions with module, and older ones without it, are valid", () => {
    const base = { seed: 1, appVersion: "0", manifestVersion: "m", config: museumConfig };
    expect(ok(env("C", "session_start", { module: "museum", ...base }))).toBe(true);
    expect(ok(env("C", "session_start", base))).toBe(true);
  });

  it("a workshop session_start needs mode W and the workshop config", () => {
    const p = { module: "workshop", seed: 1, appVersion: "0", config: workshopConfig };
    expect(ok(env("W", "session_start", p))).toBe(true);
    expect(ok(env("C", "session_start", p))).toBe(false);
    expect(ok(env("W", "session_start", { ...p, config: museumConfig }))).toBe(false);
    expect(ok(env("W", "session_start", { seed: 1, appVersion: "0", manifestVersion: "m", config: museumConfig }))).toBe(false);
  });
});

describe("mode and event type belong to the same location", () => {
  it("workshop events need mode W; museum events need A, B or C", () => {
    expect(ok(env("W", "test_pressed", { stationId: 1 }))).toBe(true);
    expect(ok(env("C", "test_pressed", { stationId: 1 }))).toBe(false);
    expect(ok(env("C", "archive_toggle", { open: true }))).toBe(true);
    expect(ok(env("W", "archive_toggle", { open: true }))).toBe(false);
    expect(ok(env("W", "idle_start", {}))).toBe(true);
  });

  it("phases are checked per location", () => {
    expect(ok(env("W", "phase_enter", { phase: "station" }))).toBe(true);
    expect(ok(env("W", "phase_enter", { phase: "intro" }))).toBe(true);
    expect(ok(env("W", "phase_enter", { phase: "rating" }))).toBe(false);
    expect(ok(env("A", "phase_enter", { phase: "station" }))).toBe(false);
  });

  it("every event type has exactly one owner", () => {
    const shared = EVENT_TYPES.filter((t) => moduleOfEventType(t) === "shared");
    const workshop = EVENT_TYPES.filter((t) => moduleOfEventType(t) === "workshop");
    expect(shared).toEqual([...SHARED_EVENT_TYPES].sort((a, b) => EVENT_TYPES.indexOf(a) - EVENT_TYPES.indexOf(b)));
    expect(new Set(workshop)).toEqual(new Set(WORKSHOP_EVENT_TYPES));
  });
});

describe("workshop payloads", () => {
  it("accepts the PRD §9 shapes", () => {
    const W = (type: string, payload: unknown) => ok(env("W", type, payload));
    expect(W("station_enter", { stationId: 1 })).toBe(true);
    expect(W("step_complete", { stationId: 1, step: "saw_hull", toolId: "saw" })).toBe(true);
    expect(W("tool_pickup", { toolId: "hammer", stationId: 1, from: "hook" })).toBe(true);
    expect(W("tool_drop", { toolId: "hammer", stationId: 1, to: "floor", homeHook: false })).toBe(true);
    expect(W("tin_toggle", { tin: "paint", stationId: 1, open: true })).toBe(true);
    expect(W("scrap_spawn", { stationId: 1, count: 6 })).toBe(true);
    expect(W("scrap_clear", { stationId: 1, count: 2, method: "sweep" })).toBe(true);
    expect(W("scrap_clear", { stationId: 1, count: 2, method: "sweep", sanding: 1 })).toBe(true);
    expect(W("paint_choice", { stationId: 1, part: "hull", color: "red" })).toBe(true);
    expect(W("snapshot", snapshot)).toBe(true);
  });

  it("rejects out-of-range values", () => {
    const W = (type: string, payload: unknown) => ok(env("W", type, payload));
    expect(W("station_enter", { stationId: 4 })).toBe(false);
    expect(W("tool_drop", { toolId: "wrench", stationId: 1, to: "hook", homeHook: true })).toBe(false);
    expect(W("scrap_clear", { stationId: 1, count: 1, method: "vacuum" })).toBe(false);
    expect(W("snapshot", { ...snapshot, toolsRequired: 3 })).toBe(false);
    expect(W("snapshot", { ...snapshot, tinsOpen: 3 })).toBe(false);
    expect(W("snapshot", { ...snapshot, toolLocations: { ...snapshot.toolLocations, saw: "pocket" } })).toBe(false);
    expect(W("snapshot", { ...snapshot, extra: 1 })).toBe(false);
    expect(W("festival_start", { fulfilledRequests: [] })).toBe(true);
    expect(W("festival_start", { fulfilledRequests: ["kite"] })).toBe(true);
    expect(W("festival_start", {})).toBe(false);
    expect(ok(env("C", "festival_start", { fulfilledRequests: [] }))).toBe(false);
    // commitments (M3)
    expect(W("commitment_offer", { requestId: "top", answerOrder: "accept_first" })).toBe(true);
    expect(W("commitment_offer", { requestId: "kite", answerOrder: "accept_first" })).toBe(false);
    expect(W("commitment_offer", { requestId: "top", answerOrder: "decline_first" })).toBe(true);
    expect(W("commitment_offer", { requestId: "top", answerOrder: "random" })).toBe(false);
    expect(W("commitment_offer", { requestId: "top" })).toBe(false);
    expect(W("commitment_response", { requestId: "whistle", accepted: false })).toBe(true);
    expect(W("commitment_response", { requestId: "whistle" })).toBe(false);
    expect(W("commitment_step", { requestId: "yoyo", stationId: 2, step: 2, toolId: "hammer" })).toBe(true);
    expect(W("commitment_step", { requestId: "yoyo", stationId: 2, step: 3, toolId: "hammer" })).toBe(false);
    expect(W("commitment_fulfilled", { requestId: "top", stationId: 3 })).toBe(true);
    expect(W("commitment_fulfilled", { requestId: "top", stationId: 4 })).toBe(false);
    expect(ok(env("C", "commitment_offer", { requestId: "top", answerOrder: "accept_first" }))).toBe(false);
  });
});

describe("wind traveller payloads (PRD §10)", () => {
  const K = (type: string, payload: unknown) => ok(env("K", type, payload));
  it("accepts the PRD shapes", () => {
    expect(
      K("kite_design", { shape: "delta", colors: ["sky", "rose"], tail: "bows", pattern: "dots", designActiveMs: 41_000 }),
    ).toBe(true);
    expect(K("landscape_enter", { landscape: "coast" })).toBe(true);
    expect(K("viewpoint_move", { from: 0, to: 2 })).toBe(true);
    expect(K("kite_target", { x: 0.5, y: 0.2, glideMs: 1500 })).toBe(true);
    const snap = {
      subjectId: "lighthouse",
      subjectType: "wonder",
      landscape: "coast",
      inFramePct: 0.82,
      isRetake: false,
      windowContext: "cue",
      covered: false,
      movementType: "snap",
    };
    expect(K("photo_snap", snap)).toBe(true);
    expect(K("photo_snap", { ...snap, subjectId: "none", subjectType: "none", inFramePct: 0, windowContext: "none" })).toBe(true);
    expect(K("album_open", { wondersDone: 2 })).toBe(true);
    expect(K("album_close", { openMs: 3_000, wondersDone: 2 })).toBe(true);
    expect(K("postcard_shown", {})).toBe(true);
    expect(K("phase_enter", { phase: "postcard" })).toBe(true);
    expect(K("weather_card_open", { textId: "card_meadow" })).toBe(true);
    expect(K("weather_card_close", { textId: "card_meadow", openMs: 2400 })).toBe(true);
    const aim = { target: "lighthouse", targetPhotographed: false };
    expect(K("event_cue", { eventId: "e01", type: "SU", landscape: "meadow", sequence: "S1", delayMs: 0, ...aim })).toBe(true);
    // photo journey R-K2: every event names its target wonder
    expect(K("event_cue", { eventId: "e01", type: "SU", landscape: "meadow", sequence: "S1", delayMs: 0 })).toBe(false);
    expect(
      K("event_cue", { eventId: "e01", type: "SU", landscape: "meadow", sequence: "S1", delayMs: 0, ...aim, target: "dog" }),
    ).toBe(false);
    expect(K("landscape_overtime", { landscape: "coast", overtimeMs: 12_000, missing: 1 })).toBe(true);
    expect(K("landscape_overtime", { landscape: "coast", overtimeMs: 0, missing: 3 })).toBe(false);
    expect(K("event_resolve", { eventId: "e01", outcome: "calm" })).toBe(true);
    expect(K("interruption_start", { eventId: "e08", announced: false, delayMs: 0, ...aim })).toBe(true);
    expect(K("interruption_start", { eventId: "e08", announced: false, delayMs: 0 })).toBe(false);
    expect(K("interruption_end", { eventId: "e08", announced: false })).toBe(true);
    expect(K("interruption_input", { eventId: "e08", count: 3 })).toBe(true);
    expect(K("window_mark", { eventId: "e08", window: "recovery", edge: "end" })).toBe(true);
    expect(K("checkin_shown", { at: "start" })).toBe(true);
    expect(K("checkin_response", { at: "e03", worry: 2, irritation: 1, skipped: false, latencyMs: 4000 })).toBe(true);
    expect(K("checkin_response", { at: "end", worry: null, irritation: null, skipped: true, latencyMs: 900 })).toBe(true);
    expect(K("cursor_batch", { t0: 1000, hz: 30, dt: [0, 33], x: [5000, 12], y: [4000, -3] })).toBe(true);
    expect(K("cursor_consent", { given: false })).toBe(true);
    expect(K("pointer_hint", { pointerType: "mouse" })).toBe(true);
    expect(K("pointer_hint", { wheelDeltaMode: 0, pinch: true })).toBe(true);
    expect(K("pause_open", {})).toBe(true);
    expect(K("pause_close", { pausedMs: 12_000 })).toBe(true);
    expect(K("session_end", { reason: "stopped", totalMs: 1, activeMs: 1 })).toBe(true);
    expect(K("phase_enter", { phase: "meadow" })).toBe(true);
    expect(K("opportunity_encountered", { opportunityId: "weather:e01", kind: "weather_event", context: { type: "NU" } })).toBe(
      true,
    );
  });

  it("rejects out-of-range values and other locations' modes", () => {
    expect(K("kite_design", { shape: "round", colors: ["sky", "rose"], tail: "bows", pattern: "dots", designActiveMs: 1 })).toBe(
      false,
    );
    expect(K("kite_design", { shape: "delta", colors: ["sky"], tail: "bows", pattern: "dots", designActiveMs: 1 })).toBe(false);
    expect(K("landscape_enter", { landscape: "forest" })).toBe(false);
    expect(K("viewpoint_move", { from: 0, to: 3 })).toBe(false);
    expect(K("kite_target", { x: 1.2, y: 0.2, glideMs: 1500 })).toBe(false);
    expect(K("event_cue", { eventId: "e01", type: "BI", landscape: "meadow", sequence: "S1", delayMs: 0 })).toBe(false);
    expect(K("event_resolve", { eventId: "e01", outcome: "storm" })).toBe(false);
    expect(K("checkin_response", { at: "e03", worry: 6, irritation: 1, skipped: false, latencyMs: 1 })).toBe(false);
    expect(K("checkin_response", { at: "middle", worry: 1, irritation: 1, skipped: false, latencyMs: 1 })).toBe(false);
    expect(K("cursor_batch", { t0: 0, hz: 30, dt: [0, 33], x: [1], y: [1, 2] })).toBe(false);
    expect(K("journal_view", { pages: 3, pictures: 0, where: "end" })).toBe(false);
    expect(K("picture_capture", { landscape: "summit", viewpoint: 1 })).toBe(false);
    expect(
      K("photo_snap", {
        subjectId: "lighthouse",
        subjectType: "wonder",
        landscape: "coast",
        inFramePct: 1.2,
        isRetake: false,
        windowContext: "cue",
        covered: false,
        movementType: "snap",
      }),
    ).toBe(false);
    expect(K("album_close", { openMs: 3_000, wondersDone: 7 })).toBe(false);
    expect(K("phase_enter", { phase: "afternoon" })).toBe(false);
    expect(ok(env("F", "kite_target", { x: 0.5, y: 0.2, glideMs: 1500 }))).toBe(false);
    expect(ok(env("K", "sail_to", { from: "square", to: "market" }))).toBe(false);
  });
});

describe("First Shift events (first shift PRD §7)", () => {
  const T = (type: string, payload: unknown) => ok(env("T", type, payload));

  it("accepts each type", () => {
    const offer = {
      fare: 4,
      knownRouteId: "f4_known",
      newRouteId: "f4_new",
      highlighted: "new",
      scenic: "new",
      straightAhead: "known",
      knownLength: 9400,
      newLength: 9390.5,
      knownDriven: true,
      newUntouched: true,
    };
    const tracks = { conventional: "jb_pop_1", complex: "jb_jazz_1" };
    const accepted: [string, unknown][] = [
      ["phase_start", { phase: "fare", index: 3 }],
      ["cab_choice", { choice: "mural", position: "left", latencyMs: 4000 }],
      ["dash_choice", { choice: "dice", position: "right", latencyMs: 900 }],
      ["radio_start", { station: "folk" }],
      ["radio_change", { from: "folk", to: "off", source: "key" }],
      ["radio_air", { on: false, station: "off" }],
      ["sound_state", { muted: false, volume: 0.7, audible: null }],
      ["fare_start", { fare: 1, type: "calm", passengerGroup: "solo", pickupId: "depot", destinationId: "station" }],
      [
        "fare_end",
        {
          fare: 10,
          pickupId: "depot",
          destinationId: "station",
          durationMs: 1,
          approachMs: 0,
          newStreetShare: null,
          tokensPaid: 17,
          offRoadMs: { ride: 0, approach: 300 },
          driving: {
            ms: 1,
            wallBounces: 0,
            hardBrakes: 0,
            steeringReversals: 0,
            reversalsPer10s: 0,
            meanSpeed: 0,
            maxSpeed: 0,
          },
        },
      ],
      ["route_offer", offer],
      ["route_choice", { fare: 4, choice: "other", signsShown: true, latencyMs: 3000 }],
      ["dish_offer", { break: 2, knownDish: "a", newDish: "b", newPosition: "left" }],
      ["dish_choice", { break: 2, knownDish: "a", newDish: "b", choice: "new", position: "left", latencyMs: 1 }],
      ["jukebox_offer", { break: 1, tracks, preset: "complex", complexPosition: "right" }],
      [
        "jukebox_choice",
        { break: 1, tracks, preset: "complex", choice: "complex", changed: false, position: "right", latencyMs: 1 },
      ],
      ["paper_click", { break: 1, target: "text", page: "light", source: "pointer", tMs: 800 }],
      ["paper_switch", { break: 1, from: "light", to: "ideas", tMs: 900 }],
      ["logbook_choice", { break: 1, choice: "later", position: "left", latencyMs: 900 }],
      ["logbook_entry", { break: 1, when: "shift_end", fields: 3, ms: 9900 }],
      [
        "logbook_window",
        {
          break: 1,
          choice: null,
          logbookDone: false,
          fieldsConfirmed: 0,
          logbookMs: 0,
          pinballMs: 0,
          nowPosition: "left",
          windowMs: 30_000,
          compressedMs: 0,
        },
      ],
      ["stranded_missed", { fare: 2, id: "stranded_1" }],
      ["paper_view", { break: 1, page: "ideas", ms: 8000 }],
      [
        "paper_choice",
        { break: 1, firstOpened: "ideas", lastViewed: "light", choice: "light", position: "left", latencyMs: 9000 },
      ],
      ["puzzle_choice", { break: 4, puzzle: "slider", choice: "intricate", position: "left", latencyMs: 9000 }],
      ["puzzle_end", { break: 4, solved: false, ms: 60_000, end: "opened_itself" }],
      ["wall_bounce", { fare: 0 }],
      ["tokens_update", { fare: 8, change: 8, reason: "bonus_pickup", total: 148 }],
      ["path_sample", { fare: 1, from: 1200, samples: [[0, 10.5, -3, 212, 90]] }],
      ["traffic_light", { fare: 1, light: "n14", red: true, color: "green", approachSpeed: 300, stopped: true, carsAhead: 2 }],
      ["cutoff_choice", { fare: 6, choice: "none", position: null, latencyMs: null }],
      ["smalltalk_choice", { fare: 1, id: "talk_1", choice: "askBack", position: "left", latencyMs: 10 }],
      ["setback_end", { fare: 5, type: "jam", durationMs: 15000, keyPresses: 2, pressesPerS: [2, 0], recoveryMs: 0 }],
      ["svo_paid_item", { item: 1, self: 10, other: 10 }],
      ["pause_open", {}],
      ["session_end", { reason: "stopped", totalMs: 1, activeMs: 1, tokens: 20, faresCompleted: 1 }],
      ["phase_enter", { phase: "car_lot" }],
      ["opportunity_encountered", { opportunityId: "route:4", kind: "route", context: { fare: 4 } }],
    ];
    for (const [type, payload] of accepted) expect(T(type, payload), type).toBe(true);
  });

  it("phase_start belongs to the festival and the taxi, each with its own phases", () => {
    expect(ok(env("F", "phase_start", { phase: "making", spotOrder: ["a", "b", "c"] }))).toBe(false);
    expect(ok(env("F", "phase_start", { phase: "treasurer" }))).toBe(true);
    expect(ok(env("F", "phase_start", { phase: "fare", index: 1 }))).toBe(false);
    expect(ok(env("F", "phase_start", { phase: "treasurer", index: 1 }))).toBe(false);
    expect(ok(env("K", "phase_start", { phase: "treasurer" }))).toBe(false);
    expect(T("phase_start", { phase: "treasurer", index: 1 })).toBe(false);
    expect(T("phase_start", { phase: "fare" })).toBe(false);
  });

  it("rejects other locations' events, out-of-range fares and breaks, extra fields", () => {
    expect(ok(env("K", "wall_bounce", { fare: 1 }))).toBe(false);
    expect(T("photo_snap", {})).toBe(false);
    expect(ok(env("M", "pause_open", {}))).toBe(false);
    expect(T("tokens_update", { fare: 1, change: -30, reason: "fare", total: -10 })).toBe(false);
    expect(T("route_choice", { fare: 11, choice: "new", signsShown: true, latencyMs: 1 })).toBe(false);
    expect(T("paper_view", { break: 5, page: "ideas", ms: 1 })).toBe(false);
    expect(T("cab_choice", { choice: "mural", position: "left", latencyMs: 1, score: 1 })).toBe(false);
    expect(T("phase_enter", { phase: "meadow" })).toBe(false);
  });
});
