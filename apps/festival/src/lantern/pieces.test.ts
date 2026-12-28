import { OpportunityTracker } from "@little-worlds/measurement";
import { GameEventSchema, type AnyGameEvent, type Configuration, type FestivalConfig } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { startedSession } from "../../test/fixtures.ts";
import type { SceneId } from "../activities/activities.ts";
import { buttonOrderFor, spotOrderFor } from "../measurement/counterbalance.ts";
import { MAX_DEFER_MS } from "../making/moments.ts";
import { createMaking } from "../making/store.ts";
import { PIECE_NAMES, PIECE_SOURCES, missingAtBell } from "./pieces.ts";

function setup(over: Partial<FestivalConfig> = {}) {
  const { session, time, platform, events } = startedSession({ activityWatchMs: 5_000, ...over });
  session.enterPhase("making");
  const a = createMaking({
    logger: session.logger,
    now: () => session.now(),
    timers: time,
    watch: () => session.activity.watch(),
    activeMsBetween: (x, y) => session.activity.activeMsBetween(x, y),
    opportunities: new OpportunityTracker(session.logger, () => () => {}),
    config: session.config,
    seed: session.seed,
    spotOrder: spotOrderFor(session.seed),
    buttonOrder: buttonOrderFor(session.seed),
  });
  a.start();
  const s = a.store;
  /** Session time with input every second; any dialog is declined or left to the group. */
  const play = (ms: number) => {
    for (let t = 0; t < ms; t += 1_000) {
      time.advance(Math.min(1_000, ms - t));
      platform.input();
      if (s.getState().invitation) s.getState().respond(false);
    }
  };
  const of = (type: string) => events().filter((e) => e.type === type) as AnyGameEvent[];
  /** Sails to `dock`, sits at `spot` (attractions) and plays the activity to its end. */
  const visit = (dock: SceneId, spot: Configuration = "solo") => {
    if (s.getState().scene?.dock !== dock) {
      s.getState().closeScene();
      a.boat.getState().sailTo({ dock }, "tap");
      for (let g = 0; g < 60 && s.getState().scene?.dock !== dock; g++) play(1_000);
    } else s.getState().again();
    if (s.getState().scene!.kind === "attraction") s.getState().chooseSpot(spot);
    const run = s.getState().scene!.run!;
    for (let g = 0; g < 300 && !run.getState().done; g++) {
      const step = run.getState().step()!;
      if (step.kind === "tap") run.getState().tap();
      else if (step.kind === "choose") run.getState().choose(step.options[0]!.id);
      else play(1_000);
    }
    expect(run.getState().done, dock).toBe(true);
  };
  return { a, s, session, time, play, of, visit, events };
}

describe("lantern pieces (Lantern Night spec §2.1–2.2)", () => {
  it("eight sources, eight different pieces", () => {
    expect(PIECE_SOURCES).toHaveLength(8);
    expect(new Set(Object.values(PIECE_NAMES)).size).toBe(8);
  });

  it("every source gives its piece once; a repeat logs isNew false and only says so", () => {
    const { s, of, visit } = setup();
    visit("lanterns");
    visit("lily_pond");
    expect(s.getState().pieces).toEqual(["lanterns", "lily_pond"]);
    expect(of("lantern_piece").map((e) => e.payload)).toEqual([
      { sourceId: "lanterns", sourceType: "attraction", configuration: "solo", pieceIndex: 1, isNew: true },
      { sourceId: "lily_pond", sourceType: "quiet", configuration: "solo", pieceIndex: 2, isNew: true },
    ]);
    expect(s.getState().pieceNote).toMatchObject({ source: "lily_pond", isNew: true });
    visit("lily_pond"); // "Again"
    expect(s.getState().pieces).toEqual(["lanterns", "lily_pond"]);
    expect(of("lantern_piece").at(-1)!.payload).toEqual({
      sourceId: "lily_pond",
      sourceType: "quiet",
      configuration: "solo",
      pieceIndex: 2,
      isNew: false,
    });
    expect(s.getState().pieceNote).toMatchObject({ source: "lily_pond", isNew: false });
  });

  it("the same piece and note at every spot: only the logged configuration differs", () => {
    const states = (["solo", "companion", "group"] as const).map((spot) => {
      const t = setup();
      t.visit("picnic", spot);
      const { pieces, pieceNote } = t.s.getState();
      return { pieces, pieceNote, logged: t.of("lantern_piece")[0]!.payload as { configuration: string } };
    });
    for (const st of states.slice(1)) {
      expect(st.pieces).toEqual(states[0]!.pieces);
      expect(st.pieceNote).toEqual(states[0]!.pieceNote);
    }
    expect(states.map((st) => st.logged.configuration)).toEqual(["solo", "companion", "group"]);
  });

  it("an activity left before its end gives nothing", () => {
    const { s, a, play, of } = setup();
    a.boat.getState().sailTo({ dock: "music" }, "tap");
    play(6_000);
    s.getState().chooseSpot("solo");
    s.getState().closeScene();
    expect(of("lantern_piece")).toHaveLength(0);
    expect(s.getState().pieces).toEqual([]);
  });

  it("the fourth piece completes the lantern (logged once); pieces 5 to 8 are decorations", () => {
    const { s, of, visit } = setup({ makingMs: 3_000_000 });
    for (const dock of ["lanterns", "willow_bend", "painting", "lily_pond", "music"] as const) visit(dock);
    expect(s.getState().pieces).toHaveLength(5);
    expect(of("lantern_complete").map((e) => e.payload)).toEqual([{ pieces: 4, autoCompleted: 0 }]);
  });
});

describe("no failure at the bell (Lantern Night spec §2.4, guardrail LN 4)", () => {
  it("fewer than 4 pieces: the lantern makers add the rest, logged as autoCompleted", () => {
    const { s, of, visit, play } = setup();
    visit("boat_pond");
    s.getState().closeScene();
    s.getState().endNow();
    play(MAX_DEFER_MS);
    expect(s.getState().autoCompleted).toBe(3);
    expect(of("lantern_complete").map((e) => e.payload)).toEqual([{ pieces: 4, autoCompleted: 3 }]);
    expect(of("lantern_piece")).toHaveLength(1); // added pieces are not pieces the player made
  });

  it("a complete lantern needs no help; no pieces at all: four are added", () => {
    expect(missingAtBell(6, 4)).toBe(0);
    expect(missingAtBell(4, 4)).toBe(0);
    expect(missingAtBell(0, 4)).toBe(4);
    const { s, of } = setup();
    s.getState().endNow();
    expect(of("lantern_complete").map((e) => e.payload)).toEqual([{ pieces: 4, autoCompleted: 4 }]);
    expect(s.getState().autoCompleted).toBe(4);
  });

  it("every event is schema-valid", () => {
    const { s, visit, events } = setup();
    visit("railway", "group");
    visit("willow_bend");
    s.getState().endNow();
    for (const e of events()) expect(GameEventSchema.safeParse(e).success, e.type).toBe(true);
  });
});
