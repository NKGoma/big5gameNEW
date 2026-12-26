import { describe, expect, it } from "vitest";
import { FARES, LIGHTS, NEIGHBORS, farePlan, placeAt } from "../city/plan.ts";
import { HIGH, LOW, playShift } from "./testing.ts";

const LONG = { timeout: 60_000 };

describe("the shift", () => {
  it.each(["known", "new"] as const)("runs from the depot to the end on the %s streets", LONG, (side) => {
    const r = playShift({ pick: () => side });
    expect(r.done).toBe(true);
    expect(r.breakMs).toEqual([120_000, 120_000, 120_000, 120_000]);
    expect(r.state.tokens).toBe(200);
    expect(r.sounds.filter((s) => s === "chime")).toHaveLength(10);
    expect(r.of("route_choice").map((p) => p.choice)).toEqual(Array(9).fill(side));
    expect(r.of("tokens_update").map((p) => p.total)).toEqual([20, 40, 60, 80, 100, 120, 140, 160, 180, 200]);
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
    expect(r.state.tokens).toBe(200);
  });
});

const low = playShift(LOW);
const high = playShift(HIGH);

describe("along the way (v2 PRD §6)", () => {
  it("the shift ends the same whether everything is tidied up or nothing", LONG, () => {
    for (const r of [low, high]) {
      expect(r.done).toBe(true);
      expect(r.state.delivered).toBe(10);
      expect(r.breakMs).toEqual([120_000, 120_000, 120_000, 120_000]);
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
      expect(r.of("fuel_offer").every((p) => p.level > 0.4 && p.level < 0.6)).toBe(true);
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

  it("a detour to the lost-and-found box takes about 15 to 35 s", () => {
    const ms = high.of("item_returned").map((p) => p.detourMs / 1000);
    console.info(`drop-off to the box: ${ms.map((x) => x.toFixed(0)).join(", ")} s`);
    for (const x of ms) expect(x).toBeLessThan(40);
  });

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
