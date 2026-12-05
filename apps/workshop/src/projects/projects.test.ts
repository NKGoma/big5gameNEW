import { TINS, TOOLS_REQUIRED } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { PROJECTS, requiredTools } from "./projects.ts";

describe("project data (PRD §5.5)", () => {
  it("three projects at stations 1, 2, 3 in a fixed order", () => {
    expect(PROJECTS.map((p) => [p.stationId, p.id])).toEqual([
      [1, "sailboat"],
      [2, "locomotive"],
      [3, "birdhouse"],
    ]);
  });

  it("each project requires exactly 4 of the 6 tools (constant denominator)", () => {
    for (const p of PROJECTS) expect(requiredTools(p)).toHaveLength(TOOLS_REQUIRED);
  });

  it("the tool combinations follow the PRD table and differ between projects", () => {
    expect(PROJECTS.map((p) => requiredTools(p).sort())).toEqual([
      ["brush", "clamp", "hammer", "saw"],
      ["brush", "hammer", "saw", "screwdriver"],
      ["brush", "clamp", "hammer", "saw"],
    ]);
    // same set for boat and birdhouse (PRD), but a different sequence
    expect(PROJECTS[0]!.steps.map((s) => s.tool)).not.toEqual(PROJECTS[2]!.steps.map((s) => s.tool));
  });

  it("each project opens both tins, each in exactly one step", () => {
    for (const p of PROJECTS) {
      for (const tin of TINS) expect(p.steps.filter((s) => s.tin === tin)).toHaveLength(1);
    }
  });

  it("four steps; sawing first (leaves scraps), painting last with 4 colors", () => {
    for (const p of PROJECTS) {
      expect(p.steps).toHaveLength(4);
      expect(p.steps[0]!.tool).toBe("saw");
      expect(p.steps[0]!.scraps).toBe(6);
      expect(p.steps.at(-1)!.paint).toBe(true);
      expect(p.colors).toHaveLength(4);
      expect(new Set(p.steps.map((s) => s.id)).size).toBe(4);
    }
  });
});
