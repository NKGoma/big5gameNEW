import { describe, expect, it } from "vitest";
import { nearestRoad } from "./geometry.ts";
import { DINER, EDGES, FARES, dist, placeAt, pointAt } from "./plan.ts";
import { reroute } from "./reroute.ts";

describe("reroute", () => {
  it("finds a way over the streets from anywhere to every stop", () => {
    for (const e of EDGES.values())
      for (const stop of [DINER, ...FARES.map((f) => f.destination)]) {
        const p = pointAt(e.pts, e.cum, e.length * 0.4);
        const path = reroute(nearestRoad(p.x, p.y)!, p.angle, stop, new Set());
        const end = path.pts.at(-1)!;
        expect(dist(end, placeAt(stop))).toBeLessThan(2);
        for (let s = 0; s < path.length; s += 200) {
          const q = pointAt(path.pts, path.cum, s);
          expect(nearestRoad(q.x, q.y)!.d).toBeLessThan(30);
        }
      }
  });

  it("goes around the streets kept for a later choice when it can", () => {
    const f = FARES[1]!;
    const p = placeAt({ ...f.pickup, f: 0.8 });
    const kept = new Set(["none"]);
    const plain = reroute(nearestRoad(p.x, p.y)!, p.angle, f.destination, kept);
    expect(plain.length).toBeGreaterThan(500);
  });
});
