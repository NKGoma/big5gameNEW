import { OpportunityTracker } from "@little-worlds/measurement";
import { CONFIGURATIONS, GameEventSchema, type AnyGameEvent, type FestivalConfig } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { startedSession } from "../../test/fixtures.ts";
import { buttonOrderFor, socialOrderFor, spotOrderFor } from "../measurement/counterbalance.ts";
import { villagersAtDock } from "../villagers/villagers.ts";
import { OPEN_ACTIVITIES } from "../activities/activities.ts";
import { DECIDED_MS, GROUP_DECISIONS, decisionSwapFor, groupPickFor, pairFor } from "./decisions.ts";
import { MAX_DEFER_MS } from "./moments.ts";
import { createMaking } from "./store.ts";
import { TRADING_DOCK } from "../evening/menus.ts";

interface Policy {
  accept?: boolean;
  suggest?: 0 | 1;
  float?: "group" | "alone";
}

function setup(over: Partial<FestivalConfig> = {}, participantId = "p1") {
  const { session, time, platform, events } = startedSession(over, participantId);
  session.enterPhase("making");
  let ended = 0;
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
    onEnd: () => ended++,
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
  /** Answers whatever is open: invitations declined unless `accept`, the float test alone unless `float`, decisions left to the group unless `suggest`. */
  const answer = (p: Policy = {}) => {
    const st = a.store.getState();
    if (st.invitation) st.respond(p.accept ?? false);
    if (st.floatTest) st.answerFloatTest(p.float ?? "alone");
    if (st.decision && !st.decision.destination && p.suggest !== undefined) st.suggest(p.suggest);
  };
  /** Like `play`, answering every moment as it appears. */
  const playAnswering = (ms: number, p: Policy = {}) => {
    for (let t = 0; t < ms; t += 1_000) {
      time.advance(Math.min(1_000, ms - t));
      platform.input();
      answer(p);
    }
  };
  /** Plays (answering) until the phase clock reaches `clockMs`. */
  const until = (clockMs: number, p: Policy = {}) => {
    for (let g = 0; g < 2_000 && a.store.getState().clockMs < clockMs && !a.store.getState().ended; g++) playAnswering(1_000, p);
  };
  return { a, s: a.store, session, time, platform, events, play, of, answer, playAnswering, until, ended: () => ended };
}

describe("scheduled invitations (PRD §5.3)", () => {
  it("fire at 1:00, 4:15 and 6:30 of active time on the map, whatever the player does", () => {
    const { s, play, of, until } = setup();
    play(59_000);
    expect(s.getState().invitation).toBeNull();
    play(1_500);
    expect(s.getState().invitation).toMatchObject({ inviteId: 1, villagerId: "bea", where: "map" });
    s.getState().respond(false);
    until(254_000);
    play(1_500);
    s.getState().respond(true);
    until(389_000);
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
    play(330_000);
    expect(of("invitation_offer")).toHaveLength(1); // nothing else while it is open
    s.getState().respond(true);
    expect(of("group_decision_offer")).toHaveLength(1); // 2:00 was due long ago
    time.advance(6_000 + 2_000); // the group decides and heads off
    expect(s.getState().floatTest).not.toBeNull(); // 3:15
    s.getState().answerFloatTest("group");
    time.advance(30_000); // the float lasts floatTestMs; nothing else meanwhile
    expect(of("invitation_offer")).toHaveLength(2);
    s.getState().respond(false);
    expect(of("group_decision_offer")).toHaveLength(2);
    const order = events()
      .map((e) => e.type)
      .filter((t) => t.endsWith("_offer"));
    expect(order).toEqual([
      "invitation_offer",
      "group_decision_offer",
      "float_test_offer",
      "invitation_offer",
      "group_decision_offer",
    ]);
  });

  it("the phase clock pauses while the player is idle, so a moment never fires unseen", () => {
    const { s, time, platform, play } = setup({ idleThresholdMs: 5_000 });
    play(50_000);
    time.advance(120_000); // idle: only 5 s count
    expect(s.getState().invitation).toBeNull();
    platform.input();
    play(6_000);
    expect(s.getState().invitation?.inviteId).toBe(1);
  });

  it("during an activity it waits for the next natural pause (≤ 20 s) and logs the delay", () => {
    const { s, play, of } = setup();
    play(40_000);
    s.getState().openScene("picnic");
    s.getState().chooseSpot("solo");
    const run = s.getState().scene!.run!;
    for (let i = 0; i < 3; i++) run.getState().tap(); // pour: then the 5 s steam scene
    play(10_000); // steam ends at ~45 s; now at the snack choice (a pause), at 50 s
    run.getState().choose("berries"); // eat (10 s) then ducks (28 s): no pause until ~88 s
    play(10_500); // 60.5 s: due, but mid-step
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
    play(55_000);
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
    play(61_000);
    s.getState().respond(true);
    expect(of("invitation_offer")[0]!.payload).toMatchObject({ buttonOrder: buttonOrderFor(session.seed) });
  });

  it('"Maybe later": the same wave every time and nothing else changes; "Sure": the villager stays for one activity', () => {
    const { s, play, of, until } = setup();
    play(61_000);
    s.getState().respond(false);
    expect(s.getState().farewell).toBe("bea");
    expect(s.getState().companions).toEqual([]);
    play(2_000);
    expect(s.getState().farewell).toBeNull();
    until(254_000);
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
    play(61_000);
    s.getState().respond(true);
    s.getState().goOnAlone();
    expect(of("companion_leave").map((e) => e.payload)).toEqual([{ villagerId: "bea", by: "player" }]);
  });

  it("the treasurer's bell ends phase A at 9:00 of active time (after a pause in an activity)", () => {
    const bells: number[] = [];
    const { s, time, until, playAnswering } = setup();
    s.subscribe((st, prev) => {
      if (st.ended && !prev.ended) bells.push(time.t);
    });
    until(539_000);
    expect(s.getState().ended).toBe(false);
    playAnswering(MAX_DEFER_MS); // the last decision dialog may still be open: the bell waits for it
    expect(s.getState().ended).toBe(true);
    expect(bells).toHaveLength(1);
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

  it("every event of a full mixed phase A is schema-valid", () => {
    const { s, play, events } = setup({ timeScale: 10 });
    s.getState().openScene("lanterns");
    s.getState().chooseSpot(CONFIGURATIONS[1]);
    play(70_000);
    for (const e of events()) expect(GameEventSchema.safeParse(e).success, e.type).toBe(true);
  });
});

describe("group decisions (PRD §5.3)", () => {
  it("at 2:00 two villagers ask about the first two attractions of the data file's priority, in the participant's seeded order", () => {
    const { s, of, until, session, play } = setup();
    until(119_000);
    play(1_500);
    const d = s.getState().decision!;
    expect(d).toMatchObject({ decisionId: 1, villagerIds: ["cal", "dina"], pair: ["boat_pond", "picnic"], where: "map" });
    const swapped = decisionSwapFor(session.seed);
    expect(d.options).toEqual(swapped ? ["picnic", "boat_pond"] : ["boat_pond", "picnic"]);
    expect(of("group_decision_offer")[0]!.payload).toMatchObject({
      decisionId: 1,
      fallback: false,
      bothUseful: true,
      deferredMs: 0,
    });
  });

  it("a suggestion always wins and is logged as suggestA/suggestB of the data file's pair", () => {
    for (const i of [0, 1] as const) {
      const { s, of, until, play, time } = setup();
      until(119_000);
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
    until(119_000);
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

  it("never offers the attraction the player is at: the next useful one instead", () => {
    const { s, of, until, play, a } = setup();
    a.boat.getState().sailTo({ dock: "boat_pond" }, "tap");
    play(6_000);
    expect(s.getState().scene?.dock).toBe("boat_pond");
    until(119_000);
    play(1_500);
    const offer = of("group_decision_offer")[0]!.payload as { pair: string[]; fallback: boolean; where: string };
    expect(offer).toMatchObject({ fallback: false, bothUseful: true, where: "activity", pair: ["picnic", "lanterns"] });
  });

  it("offers only attractions whose piece the player lacks, in priority order; else the fallback pair, logged", () => {
    const def = GROUP_DECISIONS[0]!;
    expect(pairFor(def, null, [])).toEqual({ pair: ["boat_pond", "picnic"], fallback: false, bothUseful: true });
    expect(pairFor(def, null, ["boat_pond", "lily_pond"])).toEqual({
      pair: ["picnic", "lanterns"],
      fallback: false,
      bothUseful: true,
    });
    expect(pairFor(def, "picnic", ["boat_pond"]).pair).toEqual(["lanterns", "painting"]);
    // one useful attraction left: the fixed fallback, never with the current attraction
    const most = ["boat_pond", "picnic", "lanterns", "painting", "music"];
    expect(pairFor(def, null, most)).toEqual({ pair: ["boat_pond", "picnic"], fallback: true, bothUseful: false });
    expect(pairFor(def, "boat_pond", most)).toEqual({ pair: ["lanterns", "painting"], fallback: true, bothUseful: false });
    // whatever the player has and wherever they are: two different attractions, never the current one
    const all = [...OPEN_ACTIVITIES];
    for (const d of GROUP_DECISIONS)
      for (const cur of [null, ...all])
        for (let mask = 0; mask < 64; mask++) {
          const have = all.filter((_, i) => mask & (1 << i));
          const r = pairFor(d, cur, have);
          expect(new Set(r.pair).size).toBe(2);
          if (cur) expect(r.pair).not.toContain(cur);
          expect(r.bothUseful).toBe(r.pair.every((x) => !have.includes(x)) && !r.fallback);
          if (r.fallback) expect(all.filter((x) => x !== cur && !have.includes(x)).length).toBeLessThan(2);
        }
  });

  it("the offer follows the player's pieces: a stall already done is not suggested", () => {
    const { s, of, until, play, a } = setup({ activityWatchMs: 5_000 });
    a.boat.getState().sailTo({ dock: "boat_pond" }, "tap");
    play(6_000);
    s.getState().chooseSpot("solo");
    const run = s.getState().scene!.run!;
    for (let g = 0; g < 200 && !run.getState().done; g++) {
      const step = run.getState().step()!;
      if (step.kind === "tap") run.getState().tap();
      else if (step.kind === "choose") run.getState().choose(step.options[0]!.id);
      else play(1_000);
    }
    s.getState().closeScene();
    expect(s.getState().pieces).toEqual(["boat_pond"]);
    until(119_000);
    play(1_500);
    expect(of("group_decision_offer")[0]!.payload).toMatchObject({ pair: ["picnic", "lanterns"], bothUseful: true });
  });

  it("following is logged apart from speaking up: true on reaching the destination in time, else false", () => {
    for (const follow of [true, false]) {
      const { s, of, until, play, a, time } = setup();
      until(119_000);
      play(1_500);
      s.getState().suggest(0);
      const dest = s.getState().decision!.destination!;
      time.advance(DECIDED_MS);
      if (follow) a.boat.getState().sailTo({ dock: dest }, "tap");
      until(300_000);
      const f = of("group_follow").map((e) => e.payload);
      expect(f).toEqual([{ decisionId: 1, followed: follow }]);
      if (follow)
        expect(villagersAtDock(dest, s.getState().clockMs - 50_000, s.getState().detours)).toEqual(expect.arrayContaining([]));
    }
  });

  it("a companion is never one of the askers", () => {
    const { s, until, play, a } = setup();
    until(59_000);
    play(1_500);
    expect(s.getState().invitation?.villagerId).toBe("bea");
    s.getState().respond(true);
    a.store.setState({ companions: [{ villagerId: "cal", via: "contact" }] });
    until(119_000);
    play(1_500);
    expect(s.getState().decision!.villagerIds).not.toContain("cal");
  });
});

describe("the treasurer's bell (Lantern Night spec §2.4)", () => {
  const atBell = (p: Policy = {}) => {
    const t = setup();
    t.until(540_000, p);
    t.playAnswering(MAX_DEFER_MS, p);
    return t;
  };

  it("at 9:00 the activity ends at its pause, companions leave, position samples stop and the boat sails to the treasurer", () => {
    const t = setup();
    t.a.boat.getState().sailTo({ dock: "picnic" }, "tap");
    t.play(6_000);
    t.s.getState().chooseSpot("group");
    t.until(540_000);
    t.play(MAX_DEFER_MS);
    expect(t.s.getState().ended).toBe(true);
    expect(t.s.getState().scene).toBeNull();
    const end = t.of("making_end")[0]!.payload as { deferredMs: number };
    expect(end.deferredMs).toBeLessThanOrEqual(MAX_DEFER_MS);
    expect(t.of("sail_to").at(-1)!.payload).toMatchObject({ destinationId: TRADING_DOCK, source: "auto" });
    const samples = t.of("position_sample").length;
    t.play(30_000);
    expect(t.of("position_sample")).toHaveLength(samples);
    expect(t.a.boat.getState().docked).toBe(TRADING_DOCK);
    expect(t.ended()).toBe(1);
  });

  it("already moored at the treasurer's dock: phase A ends at once", () => {
    const t = setup();
    t.a.boat.getState().sailTo({ dock: TRADING_DOCK }, "tap");
    t.play(6_000);
    t.s.getState().closeScene();
    t.until(540_000);
    t.play(MAX_DEFER_MS);
    expect(t.ended()).toBe(1);
  });

  it("every event of a full phase A is schema-valid", () => {
    const t = atBell({ accept: true, suggest: 1 });
    t.play(30_000);
    expect(t.ended()).toBe(1);
    for (const e of t.events()) expect(GameEventSchema.safeParse(e).success, e.type).toBe(true);
  });
});

describe("the float test (Lantern Night spec §2.3, guardrail LN 1)", () => {
  const atFloat = (from: "map" | "activity" = "map", pid = "p1") => {
    const t = setup({}, pid);
    if (from === "activity") {
      t.a.boat.getState().sailTo({ dock: "lanterns" }, "tap");
      t.play(6_000);
      t.s.getState().chooseSpot("solo");
    }
    t.until(194_000);
    t.play(1_500);
    return t;
  };

  it("at 3:15 one question with two plain answers, in a seeded order, logged with the answer and its latency", () => {
    const orders = new Set<string>();
    for (const pid of ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"]) {
      const { session } = startedSession({}, pid);
      orders.add(socialOrderFor(session.seed, "float_test"));
    }
    expect(orders).toEqual(new Set(["social_first", "solo_first"]));
    const { s, of, session, time } = atFloat();
    expect(s.getState().floatTest).toMatchObject({ where: "map", order: socialOrderFor(session.seed, "float_test") });
    time.advance(2_000);
    s.getState().answerFloatTest("group");
    expect(of("float_test_offer")[0]!.payload).toMatchObject({ deferredMs: 0, where: "map" });
    expect(of("float_test_response")[0]!.payload).toEqual({
      choice: "group",
      latencyMs: 2_500, // shown at 3:15, answered 2.5 s later
      buttonOrder: socialOrderFor(session.seed, "float_test"),
    });
  });

  it("both answers: the activity ends the same way, no travel, the same hold and the same stamp", () => {
    const results = (["group", "alone"] as const).map((choice) => {
      const t = atFloat("activity");
      const sails = t.of("sail_to").length;
      const t0 = t.session.now();
      t.s.getState().answerFloatTest(choice);
      expect(t.s.getState().scene).toBeNull();
      expect(t.s.getState().floating).toEqual({ with: choice });
      expect(t.a.boat.getState().docked).toBe("lanterns"); // the scene opens in place
      let ended = 0;
      for (let g = 0; g < 60 && t.s.getState().floating; g++) {
        t.time.advance(1_000); // no input: watching the lantern counts as active
        ended = t.session.now() - t0;
      }
      return {
        sails: t.of("sail_to").length - sails,
        ms: ended,
        active: t.session.activity.activeMsBetween(t0, t0 + ended),
        floated: t.s.getState().floated,
        leave: t.of("activity_leave").map((e) => (e.payload as { reason: string }).reason),
      };
    });
    expect(results[0]).toEqual(results[1]);
    expect(results[0]).toMatchObject({ sails: 0, ms: 30_000, active: 30_000, floated: true, leave: ["float_test"] });
  });

  it("no other moment and no scene while the lantern floats", () => {
    const t = atFloat();
    t.s.getState().answerFloatTest("alone");
    t.s.getState().openScene("picnic");
    expect(t.s.getState().scene).toBeNull();
    expect(t.s.getState().invitation).toBeNull();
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
