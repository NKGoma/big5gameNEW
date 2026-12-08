import { GameEventSchema, type AnyGameEvent } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { startedSession } from "../../test/fixtures.ts";
import { createDock } from "./dock.ts";
import { SVO_ITEMS, itemOptionIndex, shownOptions, svoPlan } from "./svo.ts";

/**
 * The six primary items as the PRD (§6.3) gives them, self then other. NOT VERIFIED: the PRD's
 * values were written from memory, and this table was typed from the PRD, so this test only shows
 * that the generated file matches the PRD, not that it matches Murphy, Ackermann & Handgraaf
 * (2011). The research team compares the items with the paper by hand (OPEN_QUESTIONS, festival
 * open question 1); until then the data stays TO VERIFY.
 */
const PRD_REFERENCE: [number[], number[]][] = [
  [
    [85, 85, 85, 85, 85, 85, 85, 85, 85],
    [85, 76, 68, 59, 50, 41, 33, 24, 15],
  ],
  [
    [85, 87, 89, 91, 93, 94, 96, 98, 100],
    [15, 19, 24, 28, 33, 37, 41, 46, 50],
  ],
  [
    [50, 54, 59, 63, 68, 72, 76, 81, 85],
    [100, 98, 96, 94, 93, 91, 89, 87, 85],
  ],
  [
    [50, 54, 59, 63, 68, 72, 76, 81, 85],
    [100, 89, 79, 68, 58, 47, 36, 26, 15],
  ],
  [
    [100, 94, 88, 81, 75, 69, 63, 56, 50],
    [50, 56, 63, 69, 75, 81, 88, 94, 100],
  ],
  [
    [100, 98, 96, 94, 93, 91, 89, 87, 85],
    [50, 54, 59, 63, 68, 72, 76, 81, 85],
  ],
];

const PIDS = Array.from({ length: 60 }, (_, i) => `p${i}`);
const seedOf = (pid: string) => startedSession({}, pid).session.seed;

describe("SVO data (PRD §6.3)", () => {
  it("the data file holds the six primary items as the PRD gives them (not yet checked against the paper)", () => {
    expect(SVO_ITEMS.map((i) => i.item)).toEqual([1, 2, 3, 4, 5, 6]);
    SVO_ITEMS.forEach((it, k) => {
      expect(it.options.map((o) => o.self)).toEqual(PRD_REFERENCE[k]![0]);
      expect(it.options.map((o) => o.other)).toEqual(PRD_REFERENCE[k]![1]);
    });
  });

  it("order, direction and the paid item are seeded: fixed per participant, varied across them", () => {
    const seeds = PIDS.map(seedOf);
    const plans = seeds.map(svoPlan);
    expect(svoPlan(seeds[0]!)).toEqual(plans[0]);
    for (const p of plans) expect([...p.order].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(new Set(plans.map((p) => p.order.join(""))).size).toBeGreaterThan(30);
    expect(new Set(plans.map((p) => p.directions[1]))).toEqual(new Set(["forward", "reversed"]));
    const paid = new Set(plans.map((p) => p.paidItem));
    expect(paid.size).toBe(6); // every item can be the paid one
  });

  it("reversed manifests show the same options right to left, and answers map back to the file's order", () => {
    for (const it of SVO_ITEMS) {
      const rev = shownOptions(it.item, "reversed");
      expect(rev).toEqual([...it.options].reverse());
      for (let i = 0; i < 9; i++) expect(it.options[itemOptionIndex(i, "reversed")]).toEqual(rev[i]);
    }
  });
});

describe("the trading dock (PRD §6.3)", () => {
  function play(pick: (options: { self: number; other: number }[]) => number, pid = "p1") {
    const { session, time, events } = startedSession({ day: 2 }, pid);
    let paid: unknown = null;
    const dock = createDock({ logger: session.logger, now: () => session.now(), seed: session.seed, onDone: (p) => (paid = p) });
    dock.getState().start();
    for (let k = 0; k < 6; k++) {
      const m = dock.getState().manifest!;
      expect(dock.getState().selected).toBeNull(); // never preselected
      dock.getState().dispatch(); // nothing selected: nothing happens
      expect(dock.getState().manifest).toBe(m);
      time.advance(2_000);
      const first = pick(m.options) === 0 ? 8 : 0;
      dock.getState().select(first); // a change of mind is counted
      dock.getState().select(pick(m.options));
      dock.getState().dispatch();
    }
    const of = (t: string) => events().filter((e) => e.type === t) as AnyGameEvent[];
    return { dock, session, of, paid, events };
  }
  const keepAll = (os: { self: number; other: number }[]) => os.reduce((b, o, i) => (o.self > os[b]!.self ? i : b), 0);
  const giveAll = (os: { self: number; other: number }[]) => os.reduce((b, o, i) => (o.other > os[b]!.other ? i : b), 0);

  it("logs six manifests shown and answered with the payoffs on screen, then the seeded paid item", () => {
    const { of, dock, paid, session } = play(keepAll);
    const shown = of("svo_item_shown").map((e) => e.payload as { item: number; order: number; options: unknown[] });
    const answers = of("svo_item_answer").map((e) => e.payload as Record<string, number | string>);
    const plan = svoPlan(session.seed);
    expect(shown.map((p) => p.item)).toEqual(plan.order);
    expect(shown.map((p) => p.order)).toEqual([1, 2, 3, 4, 5, 6]);
    answers.forEach((a, k) => {
      const opts = shownOptions(a.item as number, a.direction as "forward" | "reversed");
      expect(opts[a.optionIndex as number]).toEqual({ self: a.self, other: a.other });
      expect(SVO_ITEMS[(a.item as number) - 1]!.options[a.itemOptionIndex as number]).toEqual({ self: a.self, other: a.other });
      expect(a.changes).toBe(1);
      expect(a.latencyMs).toBe(2_000);
      expect(shown[k]!.options).toEqual(opts);
    });
    const p = of("svo_paid_item")[0]!.payload as { item: number; self: number; other: number };
    expect(p.item).toBe(plan.paidItem);
    expect(p).toEqual(paid);
    expect({ self: p.self, other: p.other }).toEqual(dock.getState().answers[p.item]);
    expect(dock.getState().done).toBe(true);
  });

  it("the paid item does not depend on the answers", () => {
    for (const pid of ["p1", "p2", "p3"]) {
      const keep = play(keepAll, pid).of("svo_paid_item")[0]!.payload as { item: number };
      const give = play(giveAll, pid).of("svo_paid_item")[0]!.payload as { item: number };
      expect(keep.item).toBe(give.item);
    }
  });

  it("no going back: once dispatched, an answer is final", () => {
    const { dock, of } = play(keepAll);
    dock.getState().select(3);
    dock.getState().dispatch();
    expect(of("svo_item_answer")).toHaveLength(6);
  });

  it("every event is schema-valid", () => {
    const { events } = play(giveAll);
    for (const e of events()) expect(GameEventSchema.safeParse(e).success, e.type).toBe(true);
  });
});
