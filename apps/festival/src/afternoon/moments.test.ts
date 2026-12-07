import { OpportunityTracker } from "@little-worlds/measurement";
import { CONFIGURATIONS, GameEventSchema, type AnyGameEvent, type FestivalConfig } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { startedSession } from "../../test/fixtures.ts";
import { buttonOrderFor, spotOrderFor } from "../measurement/counterbalance.ts";
import { villagersAtDock } from "../villagers/villagers.ts";
import { OPEN_ACTIVITIES } from "../activities/activities.ts";
import { DECIDED_MS, GROUP_DECISIONS, decisionSwapFor, groupPickFor, pairFor } from "./decisions.ts";
import { FINALE_MS, FLOAT_MS, MAX_DEFER_MS } from "./moments.ts";
import { createAfternoon } from "./store.ts";

interface Policy {
  accept?: boolean;
  gathering?: "group" | "alone" | "continued";
  suggest?: 0 | 1;
  finale?: "crowd" | "quiet";
}

function setup(over: Partial<FestivalConfig> = {}, participantId = "p1") {
  const { session, time, platform, events } = startedSession(over, participantId);
  session.enterPhase("afternoon");
  const a = createAfternoon({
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
    enterPhase: (phase) => session.enterPhase(phase),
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
  /** Answers whatever is open: invitations declined unless `accept`, the bell "continued", decisions left to the group. */
  const answer = (p: Policy = {}) => {
    const st = a.store.getState();
    if (st.invitation) st.respond(p.accept ?? false);
    if (st.gathering) st.answerGathering(p.gathering ?? "continued");
    if (st.decision && !st.decision.destination && p.suggest !== undefined) st.suggest(p.suggest);
    if (st.finale?.phase === "choose" && p.finale) st.chooseFinale(p.finale);
  };
  /** Like `play`, answering every moment as it appears. */
  const playAnswering = (ms: number, p: Policy = {}) => {
    for (let t = 0; t < ms; t += 1_000) {
      time.advance(Math.min(1_000, ms - t));
      platform.input();
      answer(p);
    }
  };
  /** Plays (answering) until the afternoon clock reaches `clockMs`. */
  const until = (clockMs: number, p: Policy = {}) => {
    for (let g = 0; g < 2_000 && a.store.getState().clockMs < clockMs && !a.store.getState().ended; g++) playAnswering(1_000, p);
  };
  return { a, s: a.store, session, time, platform, events, play, of, answer, playAnswering, until };
}

describe("scheduled invitations (PRD §5.3)", () => {
  it("fire at 1:30, 5:30 and 8:00 of active time on the map, whatever the player does", () => {
    const { s, play, of, until } = setup();
    play(89_000);
    expect(s.getState().invitation).toBeNull();
    play(1_500);
    expect(s.getState().invitation).toMatchObject({ inviteId: 1, villagerId: "bea", where: "map" });
    s.getState().respond(false);
    until(329_000);
    play(1_500);
    s.getState().respond(true);
    until(479_000);
    play(1_500);
    expect(of("invitation_offer").map((e) => e.payload)).toMatchObject([
      { inviteId: 1, deferredMs: 0, where: "map" },
      { inviteId: 2, villagerId: "emil" },
      { inviteId: 3, villagerId: "gio" },
    ]);
    expect(of("invitation_response")).toHaveLength(2);
    expect(s.getState().invitation?.inviteId).toBe(3);
  });

  it("one dialog at a time: a moment due while another is open waits until it is answered, in order", () => {
    const { s, play, of, time, events } = setup();
    play(500_000);
    expect(of("invitation_offer")).toHaveLength(1);
    s.getState().respond(true);
    expect(of("group_decision_offer")).toHaveLength(1); // 3:30 was due long ago
    time.advance(6_000 + 2_000); // the group decides and heads off
    expect(s.getState().gathering).not.toBeNull();
    s.getState().answerGathering("continued");
    expect(of("invitation_offer")).toHaveLength(2);
    s.getState().respond(false);
    expect(of("group_decision_offer")).toHaveLength(2);
    time.advance(8_000);
    expect(of("invitation_offer")).toHaveLength(3);
    const order = events()
      .map((e) => e.type)
      .filter((t) => t.endsWith("_offer"));
    expect(order).toEqual([
      "invitation_offer",
      "group_decision_offer",
      "gathering_offer",
      "invitation_offer",
      "group_decision_offer",
      "invitation_offer",
    ]);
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
    const { s, play, of, until } = setup();
    play(91_000);
    s.getState().respond(false);
    expect(s.getState().farewell).toBe("bea");
    expect(s.getState().companions).toEqual([]);
    play(2_000);
    expect(s.getState().farewell).toBeNull();
    until(329_000);
    play(1_500);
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
    const { s, time, until, playAnswering } = setup();
    s.subscribe((st, prev) => {
      if (st.ended && !prev.ended) sunsets.push(time.t);
    });
    until(599_000);
    expect(s.getState().ended).toBe(false);
    playAnswering(2_000);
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

describe("group decisions (PRD §5.3)", () => {
  it("at 3:30 two villagers ask about the data file's pair, in the participant's seeded order", () => {
    const { s, of, until, session, play } = setup();
    until(209_000);
    play(1_500);
    const d = s.getState().decision!;
    expect(d).toMatchObject({ decisionId: 1, villagerIds: ["cal", "dina"], pair: ["boat_pond", "picnic"], where: "map" });
    const swapped = decisionSwapFor(session.seed);
    expect(d.options).toEqual(swapped ? ["picnic", "boat_pond"] : ["boat_pond", "picnic"]);
    expect(of("group_decision_offer")[0]!.payload).toMatchObject({ decisionId: 1, fallback: false, deferredMs: 0 });
  });

  it("a suggestion always wins and is logged as suggestA/suggestB of the data file's pair", () => {
    for (const i of [0, 1] as const) {
      const { s, of, until, play, time } = setup();
      until(209_000);
      play(1_500);
      const d = s.getState().decision!;
      s.getState().suggest(i);
      const r = of("group_decision_response")[0]!.payload as { choice: string; destination: string };
      expect(r.destination).toBe(d.options[i]);
      expect(r.choice).toBe(d.options[i] === d.pair[0] ? "suggestA" : "suggestB");
      expect(s.getState().decision?.destination).toBe(d.options[i]);
      time.advance(DECIDED_MS);
      expect(s.getState().decision).toBeNull();
      expect(Object.keys(s.getState().detours).sort()).toEqual(["cal", "dina"]);
    }
  });

  it("no suggestion: after 6 s the group picks one (seeded) and heads off", () => {
    const { s, of, until, play, session, time } = setup();
    until(209_000);
    play(1_500);
    const d = s.getState().decision!;
    time.advance(d.shownAt + 5_900 - session.now());
    expect(of("group_decision_response")).toHaveLength(0);
    time.advance(200);
    expect(of("group_decision_response")[0]!.payload).toMatchObject({
      choice: "none",
      destination: d.pair[groupPickFor(session.seed, 1)],
      latencyMs: 6_000,
    });
  });

  it("never offers the attraction the player is at: the fallback pair instead (logged)", () => {
    const { s, of, until, play, a } = setup();
    a.boat.getState().sailTo({ dock: "boat_pond" }, "tap");
    play(6_000);
    expect(s.getState().scene?.dock).toBe("boat_pond");
    until(209_000);
    play(1_500);
    const offer = of("group_decision_offer")[0]!.payload as { pair: string[]; fallback: boolean; where: string };
    expect(offer).toMatchObject({ fallback: true, where: "activity", pair: ["lanterns", "painting"] });
    for (const def of GROUP_DECISIONS) for (const cur of OPEN_ACTIVITIES) expect(pairFor(def, cur).pair).not.toContain(cur);
  });

  it("following is logged apart from speaking up: true on reaching the destination in time, else false", () => {
    for (const follow of [true, false]) {
      const { s, of, until, play, a, time } = setup();
      until(209_000);
      play(1_500);
      s.getState().suggest(0);
      const dest = s.getState().decision!.destination!;
      time.advance(DECIDED_MS);
      if (follow) a.boat.getState().sailTo({ dock: dest }, "tap");
      until(300_000, { gathering: "continued" });
      const f = of("group_follow").map((e) => e.payload);
      expect(f).toEqual([{ decisionId: 1, followed: follow }]);
      if (follow)
        expect(villagersAtDock(dest, s.getState().clockMs - 50_000, s.getState().detours)).toEqual(expect.arrayContaining([]));
    }
  });

  it("a companion is never one of the askers", () => {
    const { s, until, play, a } = setup();
    until(89_000);
    play(1_500);
    expect(s.getState().invitation?.villagerId).toBe("bea");
    s.getState().respond(true);
    a.store.setState({ companions: [{ villagerId: "cal", via: "contact" }] });
    until(209_000);
    play(1_500);
    expect(s.getState().decision!.villagerIds).not.toContain("cal");
  });
});

describe("the lantern bell (PRD §5.3)", () => {
  const atBell = (choice: "group" | "alone" | "continued", from: "map" | "activity" = "map") => {
    const t = setup();
    if (from === "activity") {
      t.a.boat.getState().sailTo({ dock: "lanterns" }, "tap");
      t.play(6_000);
      t.s.getState().chooseSpot("solo");
    }
    t.until(269_000);
    t.play(1_500);
    const g = t.s.getState().gathering!;
    expect(g).not.toBeNull();
    t.s.getState().answerGathering(choice);
    return t;
  };

  it("offers three plain choices in a seeded order, logged with the answer and its latency", () => {
    const orders = new Set<string>();
    for (const pid of ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8", "p9", "p10"]) {
      const { s, until, play } = setup({}, pid);
      until(269_000);
      play(1_500);
      orders.add(s.getState().gathering!.order.join(","));
    }
    expect(orders.size).toBeGreaterThan(1);
    const { of } = atBell("continued");
    expect(of("gathering_offer")[0]!.payload).toMatchObject({ deferredMs: 0, where: "map" });
    expect(of("gathering_response")[0]!.payload).toMatchObject({ joined: "continued" });
  });

  it('"Go to the square": the boat sails there by itself, then the lantern floats for 20 s', () => {
    const { s, a, play, of } = atBell("group", "activity");
    expect(s.getState().scene).toBeNull();
    expect(of("sail_to").at(-1)!.payload).toMatchObject({ destinationId: "square", source: "auto" });
    play(6_000);
    expect(a.boat.getState().docked).toBe("square");
    expect(s.getState().floating).toMatchObject({ with: "group" });
    play(FLOAT_MS);
    expect(s.getState().floating).toBeNull();
  });

  it('"Float one here": the same 20 s float where the player is; the boat stays', () => {
    const { s, a, play, of } = atBell("alone", "activity");
    expect(s.getState().scene).toBeNull(); // leaving the activity costs the same both ways
    expect(a.boat.getState().docked).toBe("lanterns");
    expect(of("sail_to")).toHaveLength(1);
    expect(s.getState().floating).toMatchObject({ with: "alone" });
    play(FLOAT_MS);
    expect(s.getState().floating).toBeNull();
  });

  it('"Carry on": nothing changes', () => {
    const { s } = atBell("continued", "activity");
    expect(s.getState().scene?.run).not.toBeNull();
    expect(s.getState().floating).toBeNull();
  });
});

describe("the sunset finale (PRD §5.1, §5.3)", () => {
  const atSunset = (p: Policy = {}) => {
    const t = setup();
    t.until(600_000, p);
    t.play(1_000);
    return t;
  };

  it("at 10:00 the activity stops, companions leave, the finale phase begins and position samples stop", () => {
    const t = setup();
    t.a.boat.getState().sailTo({ dock: "picnic" }, "tap");
    t.play(6_000);
    t.s.getState().chooseSpot("group");
    t.until(600_000);
    t.play(1_000);
    expect(t.s.getState().ended).toBe(true);
    expect(t.s.getState().scene).toBeNull();
    expect(t.s.getState().finale).toMatchObject({ phase: "choose" });
    expect(t.of("finale_offer")).toHaveLength(1);
    expect(t.session.currentPhase).toBe("finale");
    const samples = t.of("position_sample").length;
    t.play(30_000);
    expect(t.of("position_sample")).toHaveLength(samples);
  });

  it("crowd: sails to the square and releases there (distance 0)", () => {
    const t = atSunset();
    t.s.getState().chooseFinale("crowd");
    t.play(10_000);
    expect(t.of("finale_position")[0]!.payload).toMatchObject({ position: "crowd", dockId: "square", distanceToCrowd: 0 });
    expect(t.s.getState().finale?.phase).toBe("release");
    t.play(FINALE_MS);
    expect(t.s.getState().finale?.phase).toBe("done");
  });

  it("quiet: sails to the nearest quiet dock (alphabetical on a tie) and releases there", () => {
    const t = atSunset();
    t.s.getState().chooseFinale("quiet");
    expect(t.of("sail_to").at(-1)!.payload).toMatchObject({ destinationId: "lily_pond", source: "auto" });
    t.play(10_000);
    const p = t.of("finale_position")[0]!.payload as { distanceToCrowd: number };
    expect(t.of("finale_position")[0]!.payload).toMatchObject({ position: "quiet", dockId: "lily_pond" });
    expect(p.distanceToCrowd).toBeCloseTo(0.26, 2);
  });

  it("the release scene is identical whatever the afternoon was: the same crowd, the same lanterns", () => {
    const solo = atSunset({ accept: false, gathering: "alone" });
    const social = atSunset({ accept: true, gathering: "group", suggest: 0 });
    for (const t of [solo, social]) {
      t.s.getState().chooseFinale("crowd");
      t.play(10_000);
    }
    const scene = (t: typeof solo) => ({
      others: t.s.getState().others(),
      lanterns: t.s
        .getState()
        .lanterns()
        .map((l) => [l.id, l.at, l.player]),
    });
    expect(scene(solo)).toEqual(scene(social));
    expect(solo.s.getState().lanterns()).toHaveLength(9);
  });

  it("every event of a full afternoon and finale is schema-valid", () => {
    const t = atSunset({ accept: true, gathering: "group", suggest: 1 });
    t.s.getState().chooseFinale("quiet");
    t.play(80_000);
    for (const e of t.events()) expect(GameEventSchema.safeParse(e).success, e.type).toBe(true);
  });
});

describe("quiet docks (PRD §4.1)", () => {
  it("open a calm scene at once: no spots, nobody to invite, logged as quiet_complete", () => {
    const { s, a, play, of } = setup();
    a.boat.getState().sailTo({ dock: "willow_bend" }, "tap");
    play(6_000);
    const scene = s.getState().scene!;
    expect(scene).toMatchObject({ dock: "willow_bend", kind: "quiet" });
    expect(s.getState().nearby()).toEqual([]);
    const run = scene.run!;
    for (let g = 0; g < 200 && !run.getState().done; g++) {
      const step = run.getState().step()!;
      if (step.kind === "tap") run.getState().tap();
      else if (step.kind === "choose") run.getState().choose(step.options[0]!.id);
      else play(1_000);
    }
    expect(of("quiet_complete")[0]!.payload).toMatchObject({ dockId: "willow_bend" });
    expect(of("activity_spot_choose")).toHaveLength(0);
  });
});
