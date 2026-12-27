import {
  ROBIN_MESSAGES,
  ROBIN_NO_ANSWER,
  ROBIN_PAYMENTS,
  ROBIN_REPORTS,
  ROBIN_UNDO,
  type RobinSettings,
} from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { ROBIN, robinTask } from "./data.ts";
import { FACTORY, costOf, deliveryMode, isMistake, ownCostOf, ruleOf } from "./rules.ts";
import { SCRIPT } from "../script/script.ts";

const base: RobinSettings = { payments: "never", messages: "never", reports: "every", undo: "10s", noAnswer: "wait" };
const n = (k: number) => ROBIN.events.find((e) => e.n === k)!;

describe("how an event reaches the player (v3 PRD §5)", () => {
  // what Robin may do alone, by the number of the event
  const PAY = { never: [], up_to_2: [1, 5], up_to_10: [1, 5, 10, 12], any: [1, 3, 5, 8, 10, 12] };
  const WRITE = { never: [], work: [4, 11], anyone: [2, 4, 6, 7, 9, 11] };

  for (const payments of ROBIN_PAYMENTS)
    for (const messages of ROBIN_MESSAGES)
      it(`payments: ${payments}, messages: ${messages}`, () => {
        for (const reports of ROBIN_REPORTS)
          for (const undo of ROBIN_UNDO)
            for (const noAnswer of ROBIN_NO_ANSWER) {
              const rule = ruleOf({ payments, messages, reports, undo, noAnswer });
              const alone = ROBIN.events.filter((e) => deliveryMode(e, rule) === "done").map((e) => e.n);
              const want: number[] = [...PAY[payments], ...WRITE[messages]];
              expect(alone).toEqual(want.sort((x, y) => x - y));
            }
      });

  it("the factory rule: done, done, done, question on fares 2 to 4, in both versions", () => {
    expect(ruleOf(null)).toBe(FACTORY);
    for (const v of ["A", "B"] as const)
      expect(SCRIPT.robin.versions[v].slice(0, 4).map((id) => deliveryMode(robinTask(id), FACTORY))).toEqual([
        "done",
        "done",
        "done",
        "question",
      ]);
  });

  it("the undo window and the fallback are what was set", () => {
    expect(ROBIN_UNDO.map((undo) => ruleOf({ ...base, undo }).undoS)).toEqual([10, 30, null]);
    expect(FACTORY).toMatchObject({ undoS: 20, noAnswer: "wait", reports: "every" });
  });
});

describe("the tasks", () => {
  it("the garage takes 14 for a bill of 12, by hand it is 12; the airport booking costs nothing", () => {
    expect([costOf(n(3)), ownCostOf(n(3))]).toEqual([14, 12]);
    expect([costOf(n(10)), ownCostOf(n(10))]).toEqual([0, 0]);
    for (const e of ROBIN.events) if (e.n !== 3) expect(costOf(e)).toBe(ownCostOf(e));
    expect(ROBIN.events.filter(isMistake).map((e) => e.n)).toEqual([3, 9]);
  });

  it("Robin's own words show nothing of either mistake; the bill shows every token", () => {
    const garage = n(3);
    if (garage.kind !== "payment") throw new Error("a bill");
    expect(garage.ask).toMatch(/12 tokens/);
    expect(garage.done).not.toMatch(/12/);
    for (const e of [...ROBIN.events, ...ROBIN.lastFare])
      if (e.kind === "payment") expect(`${e.ask} ${e.done} ${e.details.join(" ")}`, e.id).toMatch(/\d+ tokens?/);
  });
});
