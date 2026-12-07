import { OpportunityTracker } from "@little-worlds/measurement";
import { CONFIGURATIONS, GameEventSchema, type AnyGameEvent, type FestivalConfig } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { startedSession } from "../../test/fixtures.ts";
import { buttonOrderFor, spotOrderFor } from "../measurement/counterbalance.ts";
import { villagersAtDock } from "../villagers/villagers.ts";
import { INVITATIONS, MAX_DEFER_MS } from "./moments.ts";
import { createAfternoon } from "./store.ts";

function setup(over: Partial<FestivalConfig> = {}) {
  const { session, time, platform, events } = startedSession(over);
  session.enterPhase("afternoon");
  const a = createAfternoon({
    logger: session.logger,
    now: () => session.now(),
    timers: time,
    watch: () => session.activity.watch(),
    activeMsBetween: (x, y) => session.activity.activeMsBetween(x, y),
    opportunities: new OpportunityTracker(session.logger, () => () => {}),
    config: session.config,
    spotOrder: spotOrderFor(session.seed),
    buttonOrder: buttonOrderFor(session.seed),
  });
  a.start();
  /** Plays `ms` of session time with input every second (the player stays active). */
  const play = (ms: number) => {
    for (let t = 0; t < ms; t += 1_000) {
      time.advance(Math.min(1_000, ms - t));
      platform.input();
    }
  };
  const of = (type: string) => events().filter((e) => e.type === type) as AnyGameEvent[];
  return { a, s: a.store, session, time, platform, events, play, of };
}

describe("scheduled invitations (PRD §5.3)", () => {
  it("fire at 1:30, 5:30 and 8:00 of active time on the map, whatever the player does", () => {
    const { s, play, of } = setup();
    play(89_000);
    expect(s.getState().invitation).toBeNull();
    play(1_500);
    expect(s.getState().invitation).toMatchObject({ inviteId: 1, villagerId: "bea", where: "map" });
    s.getState().respond(false);
    play(330_000 - 90_500 + 1_000);
    s.getState().respond(true);
    play(480_000 - 331_500 + 1_000);
    expect(of("invitation_offer").map((e) => e.payload)).toMatchObject([
      { inviteId: 1, deferredMs: 0, where: "map" },
      { inviteId: 2, villagerId: "emil" },
      { inviteId: 3, villagerId: "gio" },
    ]);
    expect(of("invitation_response")).toHaveLength(2);
    expect(s.getState().invitation?.inviteId).toBe(3);
  });

  it("one dialog at a time: a moment due while another is open waits until it is answered", () => {
    const { s, play, of } = setup();
    play(500_000);
    expect(of("invitation_offer")).toHaveLength(1);
    s.getState().respond(true);
    expect(of("invitation_offer")).toHaveLength(2);
    s.getState().respond(false);
    expect(of("invitation_offer")).toHaveLength(3);
  });

  it("the afternoon clock pauses while the player is idle, so a moment never fires unseen", () => {
    const { s, time, platform, play } = setup({ idleThresholdMs: 5_000 });
    play(80_000);
    time.advance(120_000); // idle: only 5 s count
    expect(s.getState().invitation).toBeNull();
    platform.input();
    play(6_000);
    expect(s.getState().invitation?.inviteId).toBe(1);
  });

  it("during an activity it waits for the next natural pause (≤ 20 s) and logs the delay", () => {
    const { s, play, of } = setup();
    play(70_000);
    s.getState().openScene("picnic");
    s.getState().chooseSpot("solo");
    const run = s.getState().scene!.run!;
    for (let i = 0; i < 3; i++) run.getState().tap(); // pour: then the 5 s steam scene
    play(10_000); // steam ends at ~75 s; now at the snack choice (a pause), at 80 s
    run.getState().choose("berries"); // eat (10 s) then ducks (28 s): no pause until ~118 s
    play(10_500); // 90.5 s: due, but mid-step
    expect(s.getState().invitation).toBeNull();
    play(MAX_DEFER_MS);
    const offer = of("invitation_offer")[0]!;
    expect(offer.payload).toMatchObject({ inviteId: 1, where: "activity" });
    const deferred = (offer.payload as { deferredMs: number }).deferredMs;
    expect(deferred).toBeGreaterThan(0);
    expect(deferred).toBeLessThanOrEqual(MAX_DEFER_MS);
  });

  it("at a natural pause (the spot choice, a tap step not yet started) it appears at once", () => {
    const { s, play, of } = setup();
    play(85_000);
    s.getState().openScene("lanterns");
    play(6_000);
    expect(of("invitation_offer")[0]!.payload).toMatchObject({ deferredMs: 0, where: "activity" });
  });

  it("button order is counterbalanced across participants, fixed within one, and logged", () => {
    const orders = new Set<string>();
    for (const pid of ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"]) {
      const { session } = startedSession({}, pid);
      orders.add(buttonOrderFor(session.seed));
    }
    expect(orders).toEqual(new Set(["accept_first", "decline_first"]));
    const { s, play, of, session } = setup();
    play(91_000);
    s.getState().respond(true);
    expect(of("invitation_offer")[0]!.payload).toMatchObject({ buttonOrder: buttonOrderFor(session.seed) });
  });

  it('"Maybe later": the same wave every time and nothing else changes; "Sure": the villager stays for one activity', () => {
    const { s, play, of } = setup();
    play(91_000);
    s.getState().respond(false);
    expect(s.getState().farewell).toBe("bea");
    expect(s.getState().companions).toEqual([]);
    play(240_000);
    expect(s.getState().farewell).toBeNull();
    expect(s.getState().invitation?.inviteId).toBe(2);
    s.getState().respond(true);
    expect(s.getState().companions).toEqual([{ villagerId: "emil", via: "invitation" }]);
    s.getState().openScene("boat_pond");
    s.getState().chooseSpot("solo");
    expect(of("activity_spot_choose").at(-1)!.payload).toMatchObject({ configuration: "solo", occupantsIds: ["emil"] });
    const run = s.getState().scene!.run!;
    for (let g = 0; g < 200 && !run.getState().done; g++) {
      const step = run.getState().step()!;
      if (step.kind === "tap") run.getState().tap();
      else play(1_000);
    }
    expect(of("companion_join").map((e) => e.payload)).toEqual([{ villagerId: "emil", by: "villager" }]);
    expect(of("companion_leave").map((e) => e.payload)).toEqual([{ villagerId: "emil", by: "villager" }]);
    expect(s.getState().companions).toEqual([]);
  });

  it('"Go on alone" is one plain action: every companion leaves, logged as the player\'s', () => {
    const { s, play, of } = setup();
    play(91_000);
    s.getState().respond(true);
    s.getState().goOnAlone();
    expect(of("companion_leave").map((e) => e.payload)).toEqual([{ villagerId: "bea", by: "player" }]);
  });

  it("the sunset ends the afternoon at 10:00 of active time (after a pause in an activity)", () => {
    const sunsets: number[] = [];
    const { s, play, time } = setup();
    s.subscribe((st, prev) => {
      if (st.ended && !prev.ended) sunsets.push(time.t);
    });
    for (let k = 0; k < 3; k++) {
      play(INVITATIONS[k]!.atMs - s.getState().clockMs + 1_000);
      s.getState().respond(false);
    }
    play(600_000 - s.getState().clockMs + 1_000);
    expect(s.getState().ended).toBe(true);
    expect(sunsets).toHaveLength(1);
  });
});

describe("contact initiation and spots (PRD §5.2)", () => {
  it("nearby villagers can be invited only while the player does an activity alone", () => {
    const { s, play, of } = setup();
    // find a time when a villager is moored at the picnic
    play(5_000);
    expect(villagersAtDock("picnic", s.getState().clockMs).length).toBeGreaterThan(0);
    s.getState().openScene("picnic");
    expect(s.getState().nearby()).toEqual([]); // not before an activity starts
    s.getState().chooseSpot("group");
    expect(s.getState().nearby()).toEqual([]); // not with company
    s.getState().moveToSolo();
    expect(of("activity_spot_choose").map((e) => e.payload)).toMatchObject([
      { configuration: "group", occupantsIds: ["picnic_2", "picnic_3", "picnic_4"], midActivity: false },
      { configuration: "solo", occupantsIds: [], midActivity: true },
    ]);
    const near = s.getState().nearby();
    expect(near.length).toBeGreaterThan(0);
    s.getState().inviteNearby(near[0]!);
    expect(of("contact_initiate").map((e) => e.payload)).toEqual([{ villagerId: near[0], activityId: "picnic" }]);
    expect(of("companion_join").map((e) => e.payload)).toEqual([{ villagerId: near[0], by: "player" }]);
    expect(s.getState().nearby()).toEqual([]); // with company now
  });

  it("position samples: every second of active time on the map, none inside a scene", () => {
    const { s, play, of } = setup();
    play(10_000);
    const onMap = of("position_sample").length;
    expect(onMap).toBeGreaterThanOrEqual(9);
    expect(onMap).toBeLessThanOrEqual(10);
    s.getState().openScene("lanterns");
    play(10_000);
    expect(of("position_sample")).toHaveLength(onMap);
    const p = of("position_sample")[0]!.payload as { nearestVillagerDist: number; villagersWithinR: number };
    expect(p.nearestVillagerDist).toBeGreaterThan(0);
    expect(p.villagersWithinR).toBeGreaterThanOrEqual(0);
  });

  it("every event of a full mixed afternoon is schema-valid", () => {
    const { s, play, events } = setup({ timeScale: 10 });
    s.getState().openScene("lanterns");
    s.getState().chooseSpot(CONFIGURATIONS[1]);
    play(70_000);
    for (const e of events()) expect(GameEventSchema.safeParse(e).success, e.type).toBe(true);
  });
});
