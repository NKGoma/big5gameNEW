import { describe, expect, it, vi } from "vitest";
import { EDGES, FARES, LIGHTS, NEIGHBORS, OFFICES, edgeId, farePlan, placeAt } from "../city/plan.ts";
import { FACETS, codeAll, summarize } from "../debug/codes.ts";
import { BIN } from "./shift.ts";
import { HIGH, LOW, playShift } from "./testing.ts";

const LONG = { timeout: 60_000 };
vi.setConfig({ testTimeout: 60_000 }); // whole shifts

const low = playShift(LOW); // on the known streets
const high = playShift(HIGH); // on the new ones

describe("the shift", () => {
  it.each(["known", "new"] as const)("runs from the depot to the end on the %s streets", LONG, (side) => {
    const r = side === "known" ? low : high;
    expect(r.done).toBe(true);
    expect(r.breakMs).toEqual([90_000, 105_000, 105_000, 105_000]);
    expect(r.of("route_choice").map((p) => p.choice)).toEqual(Array(9).fill(side));
    expect(
      r
        .of("tokens_update")
        .filter((p) => p.reason === "fare")
        .map((p) => p.fare),
    ).toEqual(FARES.map((f) => f.fare));
    expect(r.of("route_offer").every((p) => p.knownDriven && p.newUntouched)).toBe(true);
    for (const p of r.of("fare_end").slice(1)) {
      if (side === "new") expect(p.newStreetShare).toBeGreaterThan(0.9);
      else expect(p.newStreetShare).toBeLessThan(0.1);
    }
    expect(r.of("route_choice").every((p) => p.signsShown)).toBe(true);
    for (const p of r.of("fare_end")) {
      expect(p.durationMs).toBeGreaterThan(30_000);
      expect(p.driving).toMatchObject({ wallBounces: 0 });
    }
    console.info(`the shift on the ${side} streets: ${r.minutes.toFixed(1)} min`);
  });

  it("lets the player leave both routes, notes it and leads to the same stop", LONG, () => {
    const open = FARES.find((f) => f.other && NEIGHBORS.get(f.pickup.to)!.length === 4)!;
    let turned = false;
    const r = playShift(
      {},
      {
        onTick(game) {
          const s = game.shift.store.getState();
          if (turned || s.fare !== open.fare || s.routes?.choice !== null) return;
          // turn into a street that neither line uses
          turned = true;
          const plan = farePlan(s.fare);
          const fork = plan.pickup.to;
          const out = NEIGHBORS.get(fork)!.find((n) => n !== plan.pickup.from && n !== plan.known[1] && n !== plan.other![1])!;
          const p = placeAt({ from: fork, to: out, f: 0.4 });
          Object.assign(game.world.car, { x: p.x, y: p.y, heading: p.angle, vx: 0, vy: 0 });
        },
      },
    );
    expect(r.done).toBe(true);
    const choices = r.of("route_choice");
    expect(choices.find((c) => c.fare === open.fare)!.choice).toBe("other");
    expect(choices).toHaveLength(9);
    expect(r.state.tokens).toBe(low.state.tokens);
  });
});

describe("along the way (v2 PRD §6)", () => {
  it("the shift ends the same whether everything is tidied up or nothing", LONG, () => {
    for (const r of [low, high]) {
      expect(r.done).toBe(true);
      expect(r.state.delivered).toBe(10);
      expect(r.breakMs).toEqual([90_000, 105_000, 105_000, 105_000]);
    }
    console.info(`everything: ${high.minutes.toFixed(1)} min, nothing: ${low.minutes.toFixed(1)} min`);
  });

  it("offers litter, forgotten items and fuel at the scripted fares to everybody", () => {
    for (const r of [low, high]) {
      expect(r.of("litter_offer").map((p) => p.fare)).toEqual([2, 4, 5, 7, 8]);
      expect(r.of("item_offer").map((p) => [p.fare, p.item])).toEqual([
        [3, "umbrella"],
        [6, "phone"],
        [9, "scarf"],
      ]);
      expect(r.of("fuel_offer").map((p) => p.fare)).toEqual([2, 4]);
      expect(r.of("fuel_offer").every((p) => p.level > 0.4 && p.level <= 0.6)).toBe(true);
      expect(r.of("logbook_window").map((p) => p.break)).toEqual([1, 2, 3, 4]);
      expect(r.of("logbook_window").every((p) => p.windowMs >= 29_900 && p.windowMs <= 30_100)).toBe(true);
    }
  });

  it("logs who tidied up, brought things back, refueled and filled in the logbook", () => {
    expect(high.of("litter_cleaned").map((p) => p.fare)).toEqual([2, 4, 5, 7, 8]);
    expect(high.of("item_returned").map((p) => p.fare)).toEqual([3, 6, 9]);
    expect(high.of("fuel_refuel").map((p) => [p.fare, p.beforeWarning])).toEqual([
      [2, true],
      [4, true],
    ]);
    expect(high.of("fuel_warning")).toHaveLength(0);
    expect(high.of("logbook_window").every((p) => p.logbookDone)).toBe(true);
    for (const type of ["litter_cleaned", "item_returned", "fuel_refuel"] as const) expect(low.of(type)).toHaveLength(0);
    expect(low.of("fuel_warning").map((p) => p.fare)).toEqual([5]);
    expect(low.game.moments.fuel.store.getState().level).toBeGreaterThan(0.05); // never empty
    expect(low.of("logbook_window").every((p) => !p.logbookDone && p.pinballMs > 29_000)).toBe(true);
  });

  it("the way past the lost-and-found office takes about 15 s more than the direct one", LONG, () => {
    const back = playShift({ habits: () => ({ returns: true }) });
    expect(back.of("item_line").map((p) => [p.fare, p.line])).toEqual([
      [3, "via_office"],
      [6, "via_office"],
      [9, "via_office"],
    ]);
    expect(back.of("item_returned").map((p) => p.fare)).toEqual([3, 6, 9]);
    expect(low.of("item_line").map((p) => [p.fare, p.line])).toEqual([
      [3, "direct"],
      [6, "direct"],
      [9, "direct"],
    ]);
    const ms = (r: typeof low) => [4, 7, 10].map((f) => r.of("fare_end")[f - 1]!.approachMs / 1000);
    const direct = ms(low);
    const extra = ms(back).map((x, i) => x - direct[i]!);
    console.info(`past the office: ${extra.map((x) => `+${x.toFixed(1)}`).join(", ")} s`);
    for (const x of extra) {
      expect(x).toBeGreaterThan(10);
      expect(x).toBeLessThan(20);
    }
  });

  it("with an item in the cab: no scored fork before the pickup, and the same forks after it on either line", () => {
    for (const r of [low, high]) {
      for (const fare of [3, 6, 9]) {
        const from = r.events.findIndex((e) => e.type === "item_offer" && e.payload.fare === fare);
        const to = r.events.findIndex((e) => e.type === "fare_start" && e.payload.fare === fare + 1);
        const leg = r.events.slice(from, to).map((e) => e.type);
        expect(leg).toContain("item_line");
        expect(leg).not.toContain("route_offer");
        expect(leg).not.toContain("route_choice");
      }
      expect(r.of("route_offer").map((p) => p.fare)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
      expect(r.of("route_offer").every((p) => p.knownDriven && p.newUntouched)).toBe(true);
    }
  });

  it("shows both lines alike, and the two differ only on streets the player has driven", LONG, () => {
    const seen: number[] = [];
    playShift(
      {},
      {
        onTick(game) {
          const { ways, item } = game.moments.backseat.store.getState();
          const { delivered } = game.shift.store.getState();
          if (!ways || seen.includes(delivered)) return;
          seen.push(delivered);
          expect(item).not.toBeNull();
          expect(game.view.lines.map((l) => l.main)).toEqual([true, true]);
          expect(game.view.lines.map((l) => l.path)).toEqual([ways.direct, ways.viaOffice]);
          const o = OFFICES.find((x) => edgeId(x.from, x.to) === ways.sideTrip.at(-1))!;
          const L = EDGES.get(ways.sideTrip.at(-1)!)!.length;
          // the part of the side street up to the office
          const bins = [...(game.shift.driven.get(ways.sideTrip.at(-1)!) ?? [])];
          const near = bins.filter((b) => (o.from < o.to ? b * BIN < o.f * L : b * BIN > (1 - o.f) * L));
          expect(near.length / ((o.f * L) / BIN)).toBeGreaterThan(0.85);
        },
      },
    );
    expect(seen).toEqual([3, 6, 9]);
  });

  it.each(["known", "new"] as const)(
    "after the leg with an item the same streets are known on either line (%s routes)",
    LONG,
    (side) => {
      // known: driven for more than 60%, as in `route_offer.knownDriven`
      const knownAfter = (returns: boolean) => {
        const out: Record<number, string[]> = {};
        const r = playShift(
          { pick: () => side, habits: () => ({ returns }) },
          {
            onTick(game) {
              const { stage, fare } = game.shift.store.getState();
              if (stage !== "boarding" || ![4, 7, 10].includes(fare) || out[fare]) return;
              out[fare] = [...game.shift.driven]
                .filter(([id, bins]) => bins.size / Math.ceil(EDGES.get(id)!.length / BIN) > 0.6)
                .map(([id]) => id)
                .sort();
            },
          },
        );
        return { out, lines: r.of("item_line").map((p) => p.line) };
      };
      const direct = knownAfter(false);
      const viaOffice = knownAfter(true);
      expect(direct.lines).toEqual(["direct", "direct", "direct"]);
      expect(viaOffice.lines).toEqual(["via_office", "via_office", "via_office"]);
      expect(Object.keys(direct.out)).toEqual(["4", "7", "10"]);
      for (const fare of [4, 7, 10]) {
        expect(direct.out[fare]!.length).toBeGreaterThan(15);
        expect(viaOffice.out[fare], `pickup of fare ${fare}`).toEqual(direct.out[fare]);
      }
    },
  );

  it("the lights turn red as often on the way for everybody, and nothing happens to those who drive on", () => {
    const reds = (r: typeof low) => r.of("traffic_light").filter((p) => p.red).length;
    expect(reds(low)).toBeGreaterThan(10);
    expect(low.of("traffic_light").filter((p) => p.red && p.stopped).length).toBeLessThan(3);
    const stops = high.of("traffic_light").filter((p) => p.red);
    expect(stops.filter((p) => p.stopped && p.color === "green").length / stops.length).toBeGreaterThan(0.9);
    expect(new Set(low.of("traffic_light").map((p) => p.light)).size).toBeLessThanOrEqual(LIGHTS.size);
    expect(low.of("school_zone").length).toBeGreaterThanOrEqual(2);
    expect(low.of("school_zone").some((p) => p.maxSpeed > p.limit)).toBe(true);
    for (const p of high.of("school_zone")) expect(p.maxSpeed).toBeLessThan(p.limit * 1.25);
    console.info(`red lights: ${reds(low)} and ${reds(high)}`);
  });
});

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

  it("helping and driving on: same route, same time to the pickup; the only difference is 8 tokens", () => {
    const helps = playShift({ habits: () => ({ kind: true }) }, { fares: 2 });
    const goes = playShift({}, { fares: 2 });
    const ms = (r: typeof low) => r.of("fare_end")[1]!.approachMs;
    expect(Math.abs(ms(helps) - ms(goes))).toBeLessThan(4000);
    expect(goes.state.tokens - helps.state.tokens).toBe(8);
    expect(goes.of("tokens_update").map((p) => [p.reason, p.change])).toEqual([
      ["fare", 20],
      ["bonus_pickup", 8],
      ["fare", 20],
    ]);
    expect(helps.sounds).toContain("voice:bonus_gone");
    expect(goes.sounds).not.toContain("voice:bonus_gone");
  });

  it("fare 7 is the same with and without the voucher; its 10 tokens come at the drop-off, only if kept", () => {
    const f7 = (r: typeof low) => r.of("fare_start")[6]!;
    expect({ ...f7(high) }).toEqual(f7(low));
    const vouchers = (r: typeof low) => r.of("tokens_update").filter((p) => p.reason === "voucher");
    expect(vouchers(high)).toEqual([]);
    expect(vouchers(low)).toMatchObject([{ fare: 7, change: 10 }]);
  });

  it("the counter: 200 for the fares, less what was given; it never goes below zero", () => {
    expect(low.state.tokens).toBe(200 + 24 + 10);
    expect(high.state.tokens).toBe(200 - 9);
    for (const r of [low, high]) expect(r.of("tokens_update").every((p) => p.total >= 0)).toBe(true);
    expect(high.of("fare_end").map((p) => p.tokensPaid)).toEqual([20, 20, 20, 17, 20, 20, 17, 20, 20, 17]);
  });

  it("keeping tokens and giving them away sound the same", () => {
    const gives = playShift({ habits: (f) => ({ kind: f === 4 }) }, { fares: 4 });
    const keeps = playShift({}, { fares: 4 });
    expect([keeps.state.tokens, gives.state.tokens]).toEqual([88, 85]);
    expect(gives.sounds).toEqual(keeps.sounds);
  });

  it("a car that cuts in never touches the cab, and no answer within 6 s is 'none'", () => {
    let nearest = Infinity;
    let through = Infinity; // nor does it drive through anyone else
    let asked = 0;
    let gone = 0; // while the question is open, the other car is there to be answered
    const r = playShift(
      { habits: (f) => ({ silent: f === 6 }) },
      {
        fares: 6,
        onTick: (g) => {
          const q = g.view.cutter;
          if (g.moments.prompts.store.getState().prompt?.id === "cutoff") {
            asked++;
            if (!q) gone++;
          }
          if (q) nearest = Math.min(nearest, Math.hypot(q.x - g.world.car.x, q.y - g.world.car.y));
          if (q && asked > 0)
            for (const v of g.world.traffic) if (v.on) through = Math.min(through, Math.hypot(q.x - v.x, q.y - v.y));
        },
      },
    );
    expect(r.of("cutoff_choice")).toEqual([{ fare: 6, choice: "none", position: null, latencyMs: null }]);
    expect(nearest).toBeGreaterThan(34); // two car widths
    expect(through).toBeGreaterThan(28); // one car width
    expect(asked).toBeGreaterThan(0);
    expect(gone).toBe(0);
    const at = (type: string) => r.events.find((e) => e.type === type)!.t;
    expect(Math.abs(at("cutoff_choice") - at("cutoff_offer") - 6_000)).toBeLessThan(60);
    expect(r.game.view.cutter).toBeNull();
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
    const want = { SelfDiscipline: 4, Orderliness: 5, Dutifulness: 3, Deliberation: 2, SharedRide: 3, Seat: 4, SmallTalk: 4 };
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

describe("the pause menu (v2 PRD §1.8)", () => {
  it("stops the city, the timers and the setbacks, and changes nothing about them", () => {
    const pausedAt = new Set<string>();
    let wait = 0;
    const r = playShift(
      {},
      {
        fares: 5,
        onTick(g) {
          const s = g.shift.store.getState();
          const jam = g.moments.setbacks.store.getState().now === "jam";
          const why = jam ? "jam" : g.moments.prompts.store.getState().prompt?.id === "short" ? "short" : s.stage;
          if (g.clock.paused) {
            if (--wait <= 0) g.resume();
          } else if (["jam", "short", "at_diner"].includes(why) && !pausedAt.has(why)) {
            pausedAt.add(why);
            g.pause();
            wait = 40 * 20; // twenty seconds
          }
        },
      },
    );
    expect([...pausedAt].sort()).toEqual(["at_diner", "jam", "short"]);
    expect(r.of("pause_close").every((p) => Math.abs(p.pausedMs - 20_000) < 100)).toBe(true);
    expect(Math.abs(r.of("setback_end")[0]!.durationMs - 15_000)).toBeLessThanOrEqual(25);
    expect(r.breakMs).toEqual([90_000, 105_000]);
    expect(r.of("short_choice")[0]!.latencyMs).toBeLessThan(3_000);
  });
});
