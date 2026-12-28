import type { FareScript, TaxiScript } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import raw from "../../data/shift-script.json";
import { readScript, SCRIPT } from "./script.ts";
import { scriptProblems } from "./validate.ts";

const edited = (edit: (s: TaxiScript) => void): string[] => {
  const s = structuredClone(SCRIPT);
  edit(s);
  return scriptProblems(s);
};
const fare = (s: TaxiScript, n: number): FareScript => s.fares[n - 1]!;

describe("the shift script (PRD §3)", () => {
  it("keeps every rule", () => {
    expect(scriptProblems(readScript(raw))).toEqual([]);
  });

  it("is the table of the PRD", () => {
    const row = (f: FareScript) => {
      const name = (m: { kind: string; valence?: string; setback?: string }) => m.valence ?? m.setback ?? m.kind;
      return [
        f.type,
        ...[f.beforePickup, f.withPassenger, f.atDropOff, f.toDiner ?? [], f.baseLoad].map((g) => g.map(name).sort().join("+")),
      ].join(" | ");
    };
    expect(SCRIPT.fares.map(row)).toEqual([
      "calm |  |  |  | fuel | small_talk",
      "busy | stranded | threat |  |  | litter",
      "calm | ride_offer |  | forgotten_item |  | ",
      "busy |  | hope | short_of_money |  | litter",
      "calm | stranded | jam |  |  | litter+small_talk",
      "calm | ride_offer | cut_off+threat | forgotten_item |  | ",
      "busy | fuel | hope | short_of_money |  | litter",
      "calm | stranded | cut_off+flat |  |  | litter+small_talk",
      "busy | ride_offer | threat | forgotten_item |  | ",
      "calm | fuel | hope | short_of_money |  | small_talk",
    ]);
  });

  it.each<[string, (s: TaxiScript) => void, RegExp]>([
    ["a second moment on a busy fare", (s) => fare(s, 2).withPassenger.push({ kind: "cut_off", atS: 30 }), /fare 2: at most 1 moments with/], // prettier-ignore
    ["a third moment on a calm fare", (s) => fare(s, 8).withPassenger.push({ kind: "message", valence: "hope", pair: "x", atS: 14, resolve: "line" }), /fare 8: at most 2 moments with/], // prettier-ignore
    [
      "four special moments",
      (s) => (
        fare(s, 2).atDropOff.push({ kind: "short_of_money" }),
        fare(s, 2).atDropOff.push({ kind: "forgotten_item", item: "scarf", office: "x" })
      ),
      /fare 2: at most 3 special/,
    ],
    ["a stranded person on a shared ride", (s) => fare(s, 3).beforePickup.push({ kind: "stranded", id: "x" }), /fare 3: no stranded/], // prettier-ignore
    ["litter on a shared ride", (s) => fare(s, 6).baseLoad.push({ kind: "litter" }), /fare 6: no litter/],
    ["small talk on a busy fare", (s) => fare(s, 7).baseLoad.push({ kind: "small_talk", id: "x", atS: 1 }), /fare 7: small talk/], // prettier-ignore
    ["small talk on a shared ride", (s) => fare(s, 3).baseLoad.push({ kind: "small_talk", id: "x", atS: 1 }), /fare 3: small talk/], // prettier-ignore
    ["a missing stranded person", (s) => void fare(s, 5).beforePickup.pop(), /stranded: 3 in the shift, found 2/],
    ["a missing fuel station", (s) => void (fare(s, 1).toDiner = []), /fuel: 3 in the shift, found 2/],
    ["a fuel station that is not on the way", (s) => void (fare(s, 7).beforePickup = [{ kind: "fuel", station: "fuel_1" }]), /fare 7, fuel_1: not on the way/], // prettier-ignore
    ["something of Robin's on the drive past a station", (s) => { fare(s, 7).beforePickup = []; fare(s, 3).beforePickup.push({ kind: "fuel", station: "fuel_2" }); }, /fare 3, fuel_2: (not on the way|Robin)/], // prettier-ignore
    ["two moments at once", (s) => void (s.channel[1]!.atS = 20), /fare 5: jam and channel question overlap/],
    ["a call on a calm fare", (s) => void (fare(s, 5).call = { id: "x", atS: 0 }), /fare 5: one dispatch call/],
    ["a threat that turns out well", (s) => void ((fare(s, 9).withPassenger[0] as { resolve: string }).resolve = "fast_lane"), /only a threat turns into/], // prettier-ignore
    ["a break without the logbook", (s) => void s.breaks[1]!.items.pop(), /closing: at 4 breaks, found 3/],
    ["the voucher after the airport", (s) => {
      s.breaks[2]!.items.splice(2, 1);
      s.breaks[3]!.items.splice(1, 0, "voucher");
    }, /voucher comes before the airport/], // prettier-ignore
    ["a missing fare", (s) => void s.fares.pop(), /fares 1 to 10/],
  ])("refuses %s", (_, edit, text) => {
    expect(edited(edit).join("\n")).toMatch(text);
  });
});
