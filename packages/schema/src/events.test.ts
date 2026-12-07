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
