import { describe, expect, it } from "vitest";
import { sequenceFor, versionFor } from "./assign.ts";

const seeds = Array.from({ length: 400 }, (_, k) => k * 7919 + 13);

describe("seeded assignment (PRD §6.3, §7)", () => {
  it("version: fixed by the config, or about half A and half B when randomized", () => {
    expect(seeds.every((s) => versionFor({ version: "A" }, s) === "A")).toBe(true);
    expect(seeds.every((s) => versionFor({ version: "B" }, s) === "B")).toBe(true);
    const b = seeds.filter((s) => versionFor({ version: "randomized" }, s) === "B").length;
    expect(b).toBeGreaterThan(160);
    expect(b).toBeLessThan(240);
    expect(versionFor({ version: "randomized" }, 42)).toBe(versionFor({ version: "randomized" }, 42));
  });

  it("sequence: S1/S2 counterbalanced (R1/R2 in the retest), or fixed; independent of the version draw", () => {
    const c = { sequencePolicy: "counterbalanced", retest: false } as const;
    const s1 = seeds.filter((s) => sequenceFor(c, s) === "S1").length;
    expect(s1).toBeGreaterThan(160);
    expect(s1).toBeLessThan(240);
    expect(new Set(seeds.map((s) => sequenceFor({ ...c, retest: true }, s)))).toEqual(new Set(["R1", "R2"]));
    expect(sequenceFor({ sequencePolicy: "S2", retest: false }, 1)).toBe("S2");
    const both = seeds.map((s) => `${versionFor({ version: "randomized" }, s)}${sequenceFor(c, s)}`);
    for (const cell of ["AS1", "AS2", "BS1", "BS2"]) expect(both.filter((x) => x === cell).length).toBeGreaterThan(60);
  });
});
