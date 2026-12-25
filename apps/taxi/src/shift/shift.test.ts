import { eventProblem } from "./testing.ts";
import { describe, expect, it } from "vitest";
import { FARES, NEIGHBORS, START, farePlan, placeAt } from "../city/plan.ts";
import { TOTAL_EARNINGS } from "../data.ts";
import { createAutopilot } from "../debug/autopilot.ts";
import { counterbalance } from "../measurement/assign.ts";
import { emptyView } from "../render/view.ts";
import { createWorld, stepWorld } from "../sim/world.ts";
import { createShift } from "./shift.ts";

type Logged = { type: string; payload: Record<string, unknown> };

function runShift(pick: (fare: number) => "known" | "new", seed = 7, detourOn = 0) {
  const world = createWorld(placeAt(START));
  const view = emptyView("plain");
  const log: Logged[] = [];
  const breaks: number[] = [];
  const chimes: number[] = [];
  let done = false;
  const now = () => world.t * 1000;
  const shift = createShift({
    logger: { log: ((type: string, payload: Record<string, unknown>) => log.push({ type, payload })) as never },
    opportunities: { encounter: ((e: { opportunityId: string }) => log.push({ type: "opportunity", payload: e })) as never },
    now,
    enterPhase: () => {},
    config: { breaksAfterFares: [1, 3, 6, 8] },
    balance: counterbalance(seed),
    world,
    view,
    sounds: { door: () => {}, chime: () => chimes.push(world.t) },
    onBreak: (n) => breaks.push(n),
    onDone: () => (done = true),
  });
  shift.start();
  const drive = createAutopilot(world, view, shift, pick);
  let steps = 0;
  const thirdWay = new Set<number>();
  while (!done && steps++ < 120 * 60 * 20) {
    if (shift.store.getState().stage === "at_diner") shift.leaveDiner();
    drive();
    const s = shift.store.getState();
    if (s.fare === detourOn && s.routes?.choice === null && !thirdWay.has(s.fare)) {
      // turn into a street that neither line uses
      thirdWay.add(s.fare);
      const plan = farePlan(s.fare);
      const fork = plan.pickup.to;
      const out = NEIGHBORS.get(fork)!.find((n) => n !== plan.pickup.from && n !== plan.known[1] && n !== plan.other![1])!;
      const p = placeAt({ from: fork, to: out, f: 0.4 });
      Object.assign(world.car, { x: p.x, y: p.y, heading: p.angle, vx: 0, vy: 0 });
    }
    stepWorld(world);
  }
  return { log, breaks, chimes, done, minutes: world.t / 60, state: shift.store.getState() };
}

describe("the shift", () => {
  it.each(["known", "new"] as const)("runs from the depot to the end on the %s streets", { timeout: 30000 }, (side) => {
    const r = runShift(() => side);
    expect(r.done).toBe(true);
    expect(r.breaks).toEqual([1, 2, 3, 4]);
    expect(r.state.earnings).toBe(TOTAL_EARNINGS);
    expect(r.chimes).toHaveLength(8);
    const of = (t: string) => r.log.filter((e) => e.type === t).map((e) => e.payload);
    expect(of("route_choice").map((p) => p.choice)).toEqual(Array(7).fill(side));
    expect(of("earnings_update").map((p) => p.total)).toEqual([15, 30, 45, 60, 75, 90, 105, 120]);
    expect(of("route_offer").every((p) => p.knownDriven && p.newUntouched)).toBe(true);
    for (const p of of("fare_end").slice(1)) {
      if (side === "new") expect(p.newStreetShare).toBeGreaterThan(0.9);
      else expect(p.newStreetShare).toBeLessThan(0.1);
    }
    for (const e of r.log) if (e.type !== "opportunity") expect(eventProblem(e.type, e.payload)).toBeNull();
    console.info(`driving time on the ${side} streets: ${r.minutes.toFixed(1)} min`);
  });

  it("lets the player leave both routes, notes it and leads to the same stop", { timeout: 30000 }, () => {
    const open = FARES.find((f) => f.other && NEIGHBORS.get(f.pickup.to)!.length === 4)!;
    const r = runShift(() => "known", 5, open.fare);
    expect(r.done).toBe(true);
    const choices = r.log.filter((e) => e.type === "route_choice").map((e) => e.payload);
    expect(choices.find((c) => c.fare === open.fare)!.choice).toBe("other");
    expect(choices).toHaveLength(7);
    expect(r.state.earnings).toBe(TOTAL_EARNINGS);
  });

  it("pays and tells every player the same", { timeout: 30000 }, () => {
    const mixed = runShift((f) => (f % 2 ? "new" : "known"), 11);
    expect(mixed.done).toBe(true);
    expect(mixed.state.earnings).toBe(TOTAL_EARNINGS);
  });
});
