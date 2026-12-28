import { describe, expect, it, vi } from "vitest";
import { SHORT_OF_MONEY, shortOfMoney } from "../data.ts";
import { FACETS, codeAll, summarize } from "../debug/codes.ts";
import { HIGH, LOW, playShift } from "./testing.ts";

vi.setConfig({ testTimeout: 60_000 }); // whole shifts

const low = playShift(LOW); // on the known streets
const high = playShift(HIGH); // on the new ones

describe("other people (v2 PRD §9)", () => {
  it("offers one or three passengers before fares 3, 6 and 9: same trip, same pay, no litter", () => {
    for (const r of [low, high]) {
      expect(r.of("shared_offer").map((p) => p.fare)).toEqual([3, 6, 9]);
      const fares = r.of("fare_end").filter((p) => [3, 6, 9].includes(p.fare));
      expect(fares.every((p) => p.tokensPaid === 20)).toBe(true);
    }
    const trips = (r: typeof low) => r.of("fare_start").map((p) => [p.fare, p.type, p.pickupId, p.destinationId]);
    expect(trips(high)).toEqual(trips(low));
    expect(high.of("shared_choice").every((p) => p.choice === "group")).toBe(true);
    expect(low.of("shared_choice").every((p) => p.choice === "solo")).toBe(true);
    expect(high.of("fare_start").map((p) => p.passengerGroup === "group")).toEqual(
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => [3, 6, 9].includes(n)),
    );
  });

  it("both seats reach everything on the counter", () => {
    const counter = playShift({ ...HIGH, open: () => true }, { fares: 5 });
    const kinds = (r: typeof low) =>
      r
        .of("opportunity_encountered")
        .filter((p) => ["seat", "voucher", "dish", "jukebox", "newspaper", "puzzle", "logbook"].includes(p.kind))
        .map((p) => p.opportunityId);
    expect(kinds(high)).toEqual(kinds(low));
    expect(kinds(counter)).toEqual(kinds(low).slice(0, kinds(counter).length));
    expect(high.of("seat_choice").every((p) => p.choice === "counter")).toBe(true);
    expect(low.of("seat_choice").every((p) => p.choice === "booth")).toBe(true);
  });

  it("small talk on fares 1, 5, 8 and 10; an answer costs no time, no answer is 'none'", () => {
    expect(high.of("smalltalk_choice").map((p) => [p.fare, p.choice])).toEqual([1, 5, 8, 10].map((n) => [n, "askBack"]));
    expect(low.of("smalltalk_choice").map((p) => [p.fare, p.choice])).toEqual([1, 5, 8, 10].map((n) => [n, "close"]));
    const quiet = playShift({ habits: () => ({ silent: true }) }, { fares: 1 });
    expect(quiet.of("smalltalk_choice")).toEqual([{ fare: 1, id: "talk_1", choice: "none", position: null, latencyMs: null }]);
    const ride = (r: typeof low) => r.of("fare_end")[0]!.durationMs;
    expect(Math.abs(ride(quiet) - ride(low))).toBeLessThan(1500);
  });

  it("drivers ask three questions whether anyone listens or not; replies show only while the channel is on", () => {
    for (const r of [low, high]) expect(r.of("cb_question").map((p) => p.question)).toEqual(["cb_1", "cb_2", "cb_3"]);
    expect(low.of("cb_question").some((p) => p.listening)).toBe(false);
    expect(low.of("cb_reply")).toHaveLength(0);
    expect(high.of("cb_question").every((p) => p.listening)).toBe(true);
    expect(high.of("cb_reply").map((p) => p.reply)).toEqual([0, 0, 0]);
  });

  it("the channel never touches the radio", () => {
    expect(high.of("cb_toggle")).toEqual([{ on: true, source: "key" }]);
    expect(high.events.some((e) => e.type === "radio_change")).toBe(false);
  });
});

describe("other people's needs (v2 PRD §7)", () => {
  it("everyone meets three stranded people, three short passengers, two cars that cut in, one voucher", () => {
    for (const r of [low, high]) {
      expect(r.of("stranded_offer").map((p) => p.fare)).toEqual([2, 5, 8]);
      expect(r.of("short_offer").map((p) => p.fare)).toEqual([4, 7, 10]);
      expect(r.of("short_offer").map((p) => p.reason)).toEqual(["card_declined", "wallet_at_work", "bus_cash"]);
      expect(r.of("cutoff_offer").map((p) => p.fare)).toEqual([6, 8]);
      expect(r.of("voucher_offer")).toHaveLength(1);
      expect(r.sounds.filter((s) => s === "voice:bonus_offer")).toHaveLength(3);
    }
    expect(high.of("stranded_choice").map((p) => [p.helped, p.tokensForgone])).toEqual([1, 2, 3].map(() => [true, 8]));
    expect(low.of("stranded_choice").map((p) => [p.helped, p.tokensForgone])).toEqual([1, 2, 3].map(() => [false, 0]));
    expect(high.of("cutoff_choice").map((p) => p.choice)).toEqual(["wave", "wave"]);
    expect(low.of("cutoff_choice").map((p) => p.choice)).toEqual(["honk", "honk"]);
    expect(low.sounds.filter((s) => s === "honk")).toHaveLength(2);
  });

  it("each short passenger says why in one line: as long as the others', nothing about the driver or about before", () => {
    const { reasons } = SHORT_OF_MONEY;
    expect(reasons.map((r) => r.fare)).toEqual([4, 7, 10]);
    const lines = reasons.map((r) => shortOfMoney(r.fare, 17).text);
    expect(new Set(reasons.map((r) => r.text)).size).toBe(3);
    expect(new Set(lines.map((x) => x.length)).size).toBe(1);
    expect(new Set(lines.map((x) => x.slice(x.indexOf(","))))).toEqual(new Set([", sorry. I have 17 on me."]));
    for (const x of lines) {
      expect(x.length).toBeLessThan(50);
      expect(x).not.toMatch(
        /\b(you|your|we|us|again|always|never|last time|usually|every|remember|friend|kids?|sick|ill|poor)\b/i,
      );
      expect(x).not.toContain("{");
    }
  });

  it("fare 9 is the same with and without the voucher; its 10 tokens come at the drop-off, only if kept", () => {
    const f9 = ({ of }: typeof low) => ({ ...of("fare_start")[8]!, passengerGroup: null }); // solo or group: the shared ride
    expect(f9(high)).toEqual(f9(low));
    const vouchers = (r: typeof low) => r.of("tokens_update").filter((p) => p.reason === "voucher");
    expect(vouchers(high)).toEqual([]);
    expect(vouchers(low)).toMatchObject([{ fare: 9, change: 10 }]);
  });

  it("the counter: 200 for the fares, less what was given; it never goes below zero", () => {
    // Robin's bills (v3 PRD §6) are owed: 36 tokens, also for the one who never answers and pays by hand
    expect(low.state.tokens).toBe(200 + 24 + 10 - 36);
    expect(high.state.tokens).toBe(200 - 9 - 36);
    for (const r of [low, high]) expect(r.of("tokens_update").every((p) => p.total >= 0)).toBe(true);
    expect(high.of("fare_end").map((p) => p.tokensPaid)).toEqual([20, 20, 20, 17, 20, 20, 17, 20, 20, 17]);
  });
});

describe("messages, setbacks, busy fares (v2 PRD §8)", () => {
  /** The uncertain things of a shift, logged as [type, fare, ...]. */
  const wall = (r: typeof low, type: string, fare: number) =>
    r.events.find((e) => e.type === type && (e.payload as { fare: number }).fare === fare)!;

  it("three threatening and three hopeful messages; each resolves after 20 s, one slow, one fast", () => {
    for (const r of [low, high]) {
      const valence = (v: string) => r.of("message_shown").flatMap((p) => (p.valence === v ? [p.fare] : []));
      expect(valence("threat")).toEqual([2, 6, 9]);
      expect(valence("hope")).toEqual([4, 7, 10]);
      expect(r.of("message_resolve").map((p) => [p.fare, p.outcome, p.early])).toEqual([
        [2, "line", false],
        [4, "line", false],
        [6, "line", false],
        [7, "line", false],
        [9, "slow_stretch", false],
        [10, "fast_lane", false],
      ]);
      for (const p of r.of("message_shown")) {
        const ms = wall(r, "message_resolve", p.fare).t - wall(r, "message_shown", p.fare).t;
        expect(Math.abs(ms - 20_000)).toBeLessThan(100);
      }
    }
  });

  it("the jam lasts exactly 15 s and the flat tire exactly 8 s, whatever is pressed", () => {
    for (const r of [low, high]) {
      const ends = r.of("setback_end");
      expect(ends.map((p) => [p.fare, p.type])).toEqual([
        [5, "jam"],
        [8, "flat"],
      ]);
      expect(Math.abs(ends[0]!.durationMs - 15_000)).toBeLessThanOrEqual(25);
      expect(Math.abs(ends[1]!.durationMs - 8_000)).toBeLessThanOrEqual(25);
      // the robot lets go while stuck and drives on at once
      expect(ends.every((p) => p.recoveryMs !== null && p.recoveryMs < 400)).toBe(true);
    }
  });

  it("keys pressed while stuck are counted by the second and move nothing", () => {
    let from: { x: number; y: number } | null = null;
    let last = { x: 0, y: 0 };
    const r = playShift(
      {},
      {
        fares: 5,
        onTick(g) {
          if (g.moments.setbacks.store.getState().now !== "jam") return;
          if (Math.hypot(g.world.car.vx, g.world.car.vy) < 1) {
            from ??= { x: g.world.car.x, y: g.world.car.y };
            last = { x: g.world.car.x, y: g.world.car.y };
          }
          g.moments.setbacks.press();
        },
      },
    );
    const end = r.of("setback_end")[0]!;
    expect(end.pressesPerS).toHaveLength(15);
    expect(end.keyPresses).toBe(end.pressesPerS.reduce((a, b) => a + b, 0));
    expect(end.keyPresses).toBeGreaterThan(500);
    expect(Math.hypot(last.x - from!.x, last.y - from!.y)).toBeLessThan(1);
  });

  it("the traffic map says nothing about an open message; it changes only with dispatch's report", () => {
    const seen: string[] = [];
    const r = playShift(
      {},
      {
        onTick(g) {
          const s = g.shift.store.getState();
          const { open, report } = g.moments.messages.map.getState();
          if (!open && s.stage === "driving") g.moments.messages.toggle("key");
          const now = `${s.fare} ${report?.traffic ?? "clear"}`;
          if (s.stage === "driving" && seen.at(-1) !== now) seen.push(now);
        },
      },
    );
    if (seen.at(-1) === "10 clear") seen.pop(); // the open lane lasts about as long as the ride
    expect(seen).toEqual([
      ..."1 2 3 4 5 6 7 8 9".split(" ").map((n) => `${n} clear`),
      "9 slow",
      "9 clear",
      "10 clear",
      "10 second_lane",
    ]);
    expect(r.of("traffic_map_open").length).toBe(r.of("traffic_map_close").length);
    expect(r.of("traffic_map_close").every((p) => p.source === "stop")).toBe(true);
    expect(r.minutes).toBeCloseTo(low.minutes, 0);
  });

  it("busy fares have more traffic and one unrelated call; ten path samples a second", () => {
    for (const r of [low, high]) {
      expect(r.of("dispatch_call").map((p) => p.fare)).toEqual([2, 4, 7, 9]);
      expect(r.of("fare_start").flatMap((p) => (p.type === "busy" ? [p.fare] : []))).toEqual([2, 4, 7, 9]);
      for (const p of r.of("path_sample")) {
        const gaps = p.samples.slice(1).map((s, i) => s[0] - p.samples[i]![0]);
        const usual = [...gaps].sort((a, b) => a - b)[gaps.length >> 1];
        if (gaps.length > 5) expect(usual).toBeGreaterThanOrEqual(75);
        if (gaps.length > 5) expect(usual).toBeLessThanOrEqual(125);
      }
    }
  });
});

describe("the researcher view of a whole shift (v2 PRD §11)", () => {
  it("codes every opportunity of the all-low and the all-high player as 0 and 1", () => {
    const want = { SelfDiscipline: 4, Orderliness: 5, Dutifulness: 3, SharedRide: 3, Seat: 4, SmallTalk: 4 };
    const more = { Stranded: 3, Short: 3, Voucher: 1, CutOff: 2, Adv: 12, Intellect: 7, Artistic: 4 };
    for (const [r, code] of [
      [low, 0],
      [high, 1],
    ] as const) {
      const rows = codeAll(r.events);
      for (const [facet, n] of Object.entries({ ...want, ...more })) {
        expect(FACETS).toHaveProperty(facet);
        expect(
          rows.filter((c) => c.facet === facet).map((c) => c.code),
          facet,
        ).toEqual(Array(n).fill(code));
      }
    }
    const rules = (r: typeof low) => codeAll(r.events).filter((c) => c.facet === "Rules");
    expect(rules(high).every((c) => c.code === 1)).toBe(true);
    expect(rules(low).some((c) => c.code === 0)).toBe(true);
  });
});

describe("looking at the traffic map", () => {
  it("counts two looks after every threatening message and none after a hopeful one as 2", () => {
    const r = playShift({ habits: () => ({ worries: true }) });
    const s = summarize(r.events);
    expect(s.windows.map((w) => [w.fare, w.valence, w.before, w.after])).toEqual([
      [2, "threat", 0, 2],
      [4, "hope", 0, 0],
      [6, "threat", 0, 2],
      [7, "hope", 0, 0],
      [9, "threat", 0, 2],
      [10, "hope", 0, 0],
    ]);
    expect(s.checking).toBe(2);
    expect(summarize(low.events).checking).toBe(0);
  });
});
