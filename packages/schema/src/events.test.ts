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
