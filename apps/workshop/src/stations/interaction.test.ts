import { TOOL_PLACES } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { DRAG_PROFILE, PICKUP, SCRAP_PICKUP } from "./interaction.ts";

describe("pickup cost (PRD §5.2, §15)", () => {
  it("picking a tool up is identical from the hook, the bench, the floor, the toy and anywhere else", () => {
    expect(Object.keys(PICKUP).sort()).toEqual([...TOOL_PLACES].sort());
    for (const place of TOOL_PLACES) expect(PICKUP[place]).toEqual(PICKUP.hook);
    expect(DRAG_PROFILE).toEqual(PICKUP.hook);
  });

  it("scraps are picked up the same way as tools", () => {
    expect(SCRAP_PICKUP.bench).toEqual(PICKUP.hook);
    expect(SCRAP_PICKUP.floor).toEqual(PICKUP.hook);
  });
});
