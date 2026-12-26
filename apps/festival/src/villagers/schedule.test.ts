import { VILLAGER_IDS } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { ACTIVITY_DEFS } from "../activities/activities.ts";
import { route, travelMs } from "../canals/graph.ts";
import { SCHEDULES, VILLAGERS, villagerAt, villagersAtDock } from "./villagers.ts";

describe("villager schedules (PRD §4.3, guardrail D1 6)", () => {
  it("has the 8 villagers, each with a continuous timeline from 0 to sunset and beyond", () => {
    expect(VILLAGERS.map((v) => v.id)).toEqual([...VILLAGER_IDS]);
    for (const id of VILLAGER_IDS) {
      const legs = SCHEDULES[id];
      expect(legs[0]!.from).toBe(0);
      legs.forEach((l, i) => {
        if (i > 0) expect(l.from).toBe(legs[i - 1]!.to);
        expect(l.to).toBeGreaterThan(l.from);
      });
      expect(legs.at(-1)!.to).toBe(Infinity);
    }
  });

  it("villagers sail between stops at the player's speed, along the canals", () => {
    for (const id of VILLAGER_IDS)
      for (const l of SCHEDULES[id])
        if (l.kind === "sailing") {
          expect(l.to - l.from).toBe(travelMs(l.route.length));
          expect(l.route.length).toBeGreaterThan(0);
          expect(l.route.length).toBeCloseTo(route({ node: l.fromDock }, { node: l.toDock }).length, 9);
        }
  });

  it("is deterministic: the same time gives the same positions, whatever the seed or the call order", () => {
    const times = [0, 1_000, 59_999, 90_000, 333_333, 480_000, 599_999, 700_000];
    const snapshot = () => times.map((t) => VILLAGER_IDS.map((id) => villagerAt(id, t)));
    const a = snapshot();
    villagerAt("bea", 123_456); // unrelated calls change nothing
    expect(snapshot()).toEqual(a);
    expect(JSON.stringify(snapshot())).toBe(JSON.stringify(a));
  });

  it("every open attraction has a villager nearby at several times of the afternoon", () => {
    for (const { id } of ACTIVITY_DEFS) {
      let seconds = 0;
      for (let t = 0; t < 600_000; t += 1_000) if (villagersAtDock(id, t).length > 0) seconds++;
      expect(seconds, id).toBeGreaterThan(200);
    }
  });
});
