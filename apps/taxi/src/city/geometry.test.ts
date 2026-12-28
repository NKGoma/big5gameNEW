import { describe, expect, it } from "vitest";
import { BLOCKS, LANE, PAVEMENT, ROAD_HALF, nearestRoad, onLoop, ringAround } from "./geometry.ts";
import { EDGES } from "./plan.ts";

describe("blocks", () => {
  it("every street is driven once in each direction by the rings around the blocks", () => {
    const n = new Map<string, number>();
    for (const b of BLOCKS)
      b.nodes.forEach((a, i) => {
        const k = `${a}>${b.nodes[(i + 1) % b.nodes.length]}`;
        n.set(k, (n.get(k) ?? 0) + 1);
      });
    expect(n.size).toBe(EDGES.size * 2);
    expect([...n.values()].every((x) => x === 1)).toBe(true);
    expect(BLOCKS.filter((b) => b.outer)).toHaveLength(1);
  });

  it("lanes stay on the road and pavement walks stay on the pavement, all the way around", () => {
    for (const b of BLOCKS) {
      const lane = ringAround(b, LANE);
      for (let s = 0; s < lane.length; s += 25) {
        const p = onLoop(lane, s);
        expect(nearestRoad(p.x, p.y)!.d).toBeLessThan(ROAD_HALF - 8);
      }
      const walk = ringAround(b, 104);
      for (let s = 0; s < walk.length; s += 25) {
        const p = onLoop(walk, s);
        const d = nearestRoad(p.x, p.y)!.d;
        expect(d, `${b.nodes.join()} ${s.toFixed(0)}`).toBeLessThan(PAVEMENT + 30);
      }
    }
  });
});
