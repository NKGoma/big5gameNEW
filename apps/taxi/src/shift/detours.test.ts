import { describe, expect, it, vi } from "vitest";
import { STRANDED, placeAt } from "../city/plan.ts";
import type { Game } from "../game.ts";
import { playShift, type Played } from "./testing.ts";

// Parts of shifts in which the player does something out of the ordinary (whole shifts: shift.test.ts).
vi.setConfig({ testTimeout: 60_000 });

describe("on the pavement", () => {
  it("time off the asphalt is counted for the way to the pickup and the ride, and costs nothing", () => {
    // to the right against the curb for four seconds of the first ride
    let since = 0;
    let robot: Game["driver"] = null;
    const r = playShift(
      {},
      {
        fares: 1,
        onTick(g) {
          if (g.shift.store.getState().stage !== "driving" || g.world.road!.s < 700) return;
          if (since === 0) {
            since = g.world.t;
            robot = g.driver;
            g.driver = null;
            Object.assign(g.world.input, { up: true, down: false, left: false, right: true });
          } else if (robot && g.world.t > since + 4) {
            g.driver = robot;
            robot = null;
          }
        },
      },
    );
    const [end] = r.of("fare_end");
    expect(end!.offRoadMs.ride).toBeGreaterThan(1_000);
    expect(end!.offRoadMs.ride).toBeLessThan(15_000);
    expect(end!.tokensPaid).toBe(20);
  });
});

describe("other people's needs (v2 PRD §7)", () => {
  it("driving past and turning back within 15 s: E still works, and the person gets the lift", () => {
    let past = false;
    let asked = 0;
    const r = playShift(
      {},
      {
        fares: 2,
        onTick(g) {
          const { ready } = g.moments.actions.store.getState();
          if (g.shift.store.getState().fare !== 2 || ready?.id !== "lift") return;
          const q = placeAt(STRANDED[0]!.person);
          const d = (g.world.car.x - q.x) * Math.cos(q.angle) + (g.world.car.y - q.y) * Math.sin(q.angle);
          if (d < 300 || asked > 0) return;
          past = true;
          expect(ready.stopped).toBe(true); // no need to stop first
          asked += Number(g.moments.actions.use());
        },
      },
    );
    expect([past, asked]).toEqual([true, 1]);
    expect(r.of("stranded_choice")).toMatchObject([{ fare: 2, helped: true, turnedBack: true, tokensForgone: 8 }]);
    expect(r.state.delivered).toBe(2);
    expect(r.state.tokens).toBe(40 - 2); // Robin has paid the parking fee
  });

  it("the prompt goes away 15 s after driving past, and that is the answer", () => {
    let last = 0;
    let passedAt = 0;
    let waits = { x: 0, y: 0 }; // a little further on
    const r = playShift(
      {},
      {
        fares: 2,
        onTick(g) {
          if (g.shift.store.getState().fare !== 2) return;
          const q = placeAt(STRANDED[0]!.person);
          const { car } = g.world;
          const d = (car.x - q.x) * Math.cos(q.angle) + (car.y - q.y) * Math.sin(q.angle);
          if (passedAt === 0 && d > 100 && d < 600 && Math.hypot(car.x - q.x, car.y - q.y) < 700) {
            passedAt = g.world.t;
            waits = { x: car.x, y: car.y };
          }
          if (passedAt > 0 && g.world.t < passedAt + 17) Object.assign(car, waits, { vx: 0, vy: 0 });
          if (g.moments.actions.store.getState().ready?.id === "lift") last = g.world.t;
        },
      },
    );
    expect(last - passedAt).toBeGreaterThan(14.5);
    expect(last - passedAt).toBeLessThan(15.5);
    expect(r.of("stranded_choice")).toMatchObject([{ helped: false, turnedBack: false }]);
  });

  it("a person who was never on the screen has not been met: no offer, no choice", () => {
    const r = playShift(
      {},
      {
        fares: 2,
        onTick(g) {
          g.view.frame = { dx: 0, dy: 0, hw: 46, hh: 46 };
        },
      },
    );
    expect(r.of("stranded_offer")).toHaveLength(0);
    expect(r.of("stranded_choice")).toHaveLength(0);
    expect(r.of("stranded_missed")).toEqual([{ fare: 2, id: "stranded_1" }]);
    expect(r.of("opportunity_encountered").filter((p) => p.kind === "stranded")).toHaveLength(0);
  });

  it("helping and driving on: same route, same time to the pickup; the only difference is 8 tokens", () => {
    const helps = playShift({ habits: () => ({ kind: true }) }, { fares: 2 });
    const goes = playShift({}, { fares: 2 });
    const ms = (r: Played) => r.of("fare_end")[1]!.approachMs;
    expect(Math.abs(ms(helps) - ms(goes))).toBeLessThan(4000);
    expect(goes.state.tokens - helps.state.tokens).toBe(8);
    expect(goes.of("tokens_update").map((p) => [p.reason, p.change])).toEqual([
      ["fare", 20],
      ["bonus_pickup", 8],
      ["robin_payment", -2],
      ["fare", 20],
    ]);
    expect(helps.sounds).toContain("voice:bonus_gone");
    expect(goes.sounds).not.toContain("voice:bonus_gone");
  });

  it("keeping tokens and giving them away sound the same", () => {
    const gives = playShift({ habits: (f) => ({ kind: f === 4 }) }, { fares: 4 });
    const keeps = playShift({}, { fares: 4 });
    expect([keeps.state.tokens, gives.state.tokens]).toEqual([88 - 16, 85 - 16]); // Robin: parking fee 2, garage 14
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
    // the pause is not part of the break
    const { breakMs } = playShift({}, { fares: 5 });
    expect(r.breakMs).toHaveLength(2);
    for (const [i, ms] of r.breakMs.entries()) expect(Math.abs(ms - breakMs[i]!)).toBeLessThanOrEqual(50);
    expect(r.of("short_choice")[0]!.latencyMs).toBeLessThan(3_000);
  });
});
