import type { TaxiScript } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { fareScript, SCRIPT } from "../script/script.ts";
import { ROBIN, TASKS } from "./data.ts";
import { robinProblems } from "./validate.ts";
import { balanceProblems, findVersionB } from "./versions.ts";

const loadOf = (fare: number) => fareScript(fare).type;
const { slots, versions } = SCRIPT.robin;
const edited = (edit: (r: TaxiScript["robin"]) => void) => {
  const s = structuredClone(SCRIPT);
  edit(s.robin);
  return robinProblems(s).join("\n");
};

describe("the script of Robin's events (v3 PRD §6, §10)", () => {
  it("keeps every rule in both versions", () => {
    expect(robinProblems(SCRIPT)).toEqual([]);
    for (const v of ["A", "B"] as const) expect(balanceProblems(slots, versions[v], ROBIN.events, loadOf)).toEqual([]);
  });

  it("version A is the table of the PRD, by fare", () => {
    const at = versions.A.map((id, i) => [ROBIN.events.find((e) => e.id === id)!.n, slots[i]!.fare]);
    expect(at).toEqual([[1, 2], [2, 3], [3, 4], [4, 4], [5, 5], [6, 5], [7, 6], [8, 7], [9, 7], [10, 8], [11, 8], [12, 9]]); // prettier-ignore
  });

  it("version B is what the search finds, and differs wherever the rules let it", () => {
    expect(findVersionB(slots, versions.A, ROBIN.events, loadOf)).toEqual(versions.B);
    expect(versions.B.filter((id, i) => id !== versions.A[i]).length).toBeGreaterThanOrEqual(8);
    expect([...versions.B].sort()).toEqual([...versions.A].sort());
  });

  it("one swap across the loads breaks the halves", () => {
    const one = [...versions.A];
    [one[0], one[4]] = [one[4]!, one[0]!]; // parking fee (busy) and booking fee (calm), both calibration
    expect(balanceProblems(slots, one, ROBIN.events, loadOf)).toEqual([]);
    const other = [...versions.A];
    [other[4], other[11]] = [other[11]!, other[4]!]; // booking fee and car wash: another half
    expect(balanceProblems(slots, other, ROBIN.events, loadOf).join()).toMatch(/3 busy and 3 calm/);
  });

  it.each<[string, (r: TaxiScript["robin"]) => void, RegExp]>([
    ["an event too few", (r) => void (r.versions.A[3] = r.versions.A[1]!), /12 scored events, each once/],
    ["the mistakes elsewhere", (r) => void ([r.versions.B[2], r.versions.B[9]] = [r.versions.B[9]!, r.versions.B[2]!]), /version B: the garage's mistake on fare 4/], // prettier-ignore
    ["another version B", (r) => void (r.versions.B = [...r.versions.A]), /not what the search finds/],
    [
      "Robin on top of a message",
      (r) => void (r.slots[0] = { fare: 2, leg: "ride", atS: 20 }),
      /version A: fare 2, parking_fee: within 20 s of the message[^]*version B: fare 2, booking_fee: within 20 s/,
    ],
    ["Robin 15 s after a message", (r) => void (r.slots[0] = { fare: 2, leg: "ride", atS: 29 }), /fare 2, parking_fee: within 20 s of the message/], // prettier-ignore
    ["Robin 15 s before a message", (r) => void (r.slots[0]!.atS = 37), /fare 2, parking_fee: within 20 s of the message/],
    ["an unscored task beside a message", (r) => void Object.assign(r.lastFare[0]!, { leg: "ride", atS: 24 }), /version B: fare 10, parking_tomorrow: within 20 s/], // prettier-ignore
    ["Robin at the turn to the office", (r) => void (r.slots[7] = { fare: 7, leg: "approach", atS: 5 }), /fare 7, approach at 5 s: .*the way to the office/], // prettier-ignore
    ["a question still open 10 s before the turn", (r) => void (r.slots[7] = { fare: 7, leg: "approach", atS: 0.5 }), /version A: fare 7, taxi_licence: within 10 s before the turn-off[^]*version B: fare 7, \w+: within 10 s before/], // prettier-ignore
    ["an unscored task before the turn", (r) => void Object.assign(r.lastFare[0]!, { leg: "approach", atS: 0 }), /version B: fare 10, parking_tomorrow: within 10 s before the turn-off/], // prettier-ignore
    ["Robin at the end of a ride before a turn at once", (r) => void (r.slots[1] = { fare: 3, leg: "ride", atS: 36 }), /fare 3, sam_friday: within 10 s before the turn-off/], // prettier-ignore
    ["Robin beside the stranded person", (r) => void (r.slots[4]!.atS = 12), /fare 5, approach at 12 s: .*stranded person/],
    ["Robin in the jam", (r) => void (r.slots[5]!.atS = 30), /fare 5, ride at 30 s: .*the jam/],
    ["Robin at the drop-off", (r) => void (r.slots[3]!.atS = 5), /fare 4, diner at 5 s: .*the drop-off/],
    ["Robin at the pickup", (r) => void (r.slots[1]!.atS = 20), /fare 3, approach at 20 s: .*the pickup/],
    ["the decision at another fare", (r) => void (r.keep.beforePickupOf = 9), /before the pickup of fare 10/],
    ["a scored event after the decision", (r) => void (r.slots[11] = { fare: 10, leg: "approach", atS: 11 }), /no scored event after/], // prettier-ignore
  ])("%s fails the build", (_, edit, problem) => expect(edited(edit)).toMatch(problem));

  it("a task that is a choice of the shift, or not the driver's own cost, fails too", () => {
    const with_ = (id: string, over: object) => robinProblems(SCRIPT, TASKS.map((t) => (t.id === id ? ({ ...t, ...over } as typeof t) : t))).join("\n"); // prettier-ignore
    expect(with_("car_wash", { ask: "Shall I fill in the logbook?" })).toMatch(/car_wash offers something that is a choice/);
    expect(with_("car_wash", { ask: "Shall I tip the waiter 3 tokens? A tip helps." })).toMatch(/a choice of the shift/);
    expect(with_("car_wash", { cost: "other" })).toMatch(/not a cost of the driver's/);
    expect(with_("rosa_reply", { other: "No." })).toMatch(/two replies of equal length/);
  });
});
