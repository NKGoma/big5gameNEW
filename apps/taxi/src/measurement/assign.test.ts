import { computeSeed } from "@little-worlds/measurement";
import { describe, expect, it } from "vitest";
import { counterbalance, startStationFor } from "./assign.ts";

const seeds = Array.from({ length: 2000 }, (_, i) => computeSeed("participant", "s1", `p${i}`, ""));
const share = <T>(xs: T[], f: (x: T) => boolean) => xs.filter(f).length / xs.length;
const auto = { startStationPolicy: "counterbalanced" as const };

describe("counterbalancing (PRD §4)", () => {
  it("half start on Pop, half on Jazz, Classical or Folk, never anywhere else", () => {
    const s = seeds.map((x) => startStationFor(auto, x));
    expect(share(s, (x) => x === "pop")).toBeCloseTo(0.5, 1);
    for (const g of ["jazz", "classical", "folk"]) expect(share(s, (x) => x === g)).toBeCloseTo(1 / 6, 1);
    expect(new Set(s).size).toBe(4);
    expect(startStationFor({ startStationPolicy: "rock" }, 1)).toBe("rock");
  });

  it("the same participant always gets the same plan", () => {
    for (const x of seeds.slice(0, 20)) expect(counterbalance(x)).toEqual(counterbalance(x));
  });

  it("within a session: about half of the highlights and presets on each option", () => {
    for (const x of seeds.slice(0, 300)) {
      const c = counterbalance(x);
      expect([4, 5]).toContain(c.routeHighlight.filter((h) => h === "new").length);
      expect([1, 2]).toContain(c.dishHighlight.filter((h) => h === "new").length);
      expect(c.jukeboxPreset.filter((h) => h === "complex")).toHaveLength(2);
      expect(c.sides.jukebox.filter((h) => h === "left")).toHaveLength(2);
      expect(c.sides.paper.filter((h) => h === "left")).toHaveLength(2);
      expect(c.paperFirst[0]).not.toBe(c.paperFirst[1]);
      expect(c.paperFirst[0]).toBe(c.paperFirst[2]);
    }
  });

  it("between participants: every position, highlight and preset is balanced", () => {
    const cs = seeds.map(counterbalance);
    expect(share(cs, (c) => c.sides.cab === "left")).toBeCloseTo(0.5, 1);
    expect(share(cs, (c) => c.sides.dash === "left")).toBeCloseTo(0.5, 1);
    expect(share(cs, (c) => c.paperFirst[0] === "ideas")).toBeCloseTo(0.5, 1);
    for (let i = 0; i < 9; i++) expect(share(cs, (c) => c.routeHighlight[i] === "new")).toBeCloseTo(0.5, 1);
    for (let i = 0; i < 3; i++) {
      expect(share(cs, (c) => c.dishHighlight[i] === "new")).toBeCloseTo(0.5, 1);
      expect(share(cs, (c) => c.sides.puzzle[i] === "left")).toBeCloseTo(0.5, 1);
      expect(share(cs, (c) => c.sides.dish[i] === "left")).toBeCloseTo(0.5, 1);
    }
    for (let i = 0; i < 4; i++) expect(share(cs, (c) => c.jukeboxPreset[i] === "complex")).toBeCloseTo(0.5, 1);
  });
});
