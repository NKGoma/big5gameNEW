import { describe, expect, it } from "vitest";
import { CAR, NO_INPUT, STEP_S, speedOf, type Input } from "../sim/car.ts";
import { createWorld, stepWorld } from "../sim/world.ts";
import { ROAD_HALF, WALL, nearestRoad } from "./geometry.ts";
import { BOLLARD_GAP, BOLLARD_R, PLANTER_AT, PLANTER_R, POSTS, offAsphalt } from "./pavement.ts";
import { curb } from "../shift/shift.ts";
import { DINER, EDGES, FARES, STRANDED, NEIGHBORS, dist, edge, nodePoint, placeAt, pointAt } from "./plan.ts";

const hold = (w: ReturnType<typeof createWorld>, s: number, keys: Partial<Input>, each?: () => void) => {
  Object.assign(w.input, NO_INPUT, keys);
  for (let i = 0; i < s / STEP_S; i++) {
    stepWorld(w);
    each?.();
  }
};
/** A city with nobody in it but the cab. */
const alone = (at: { x: number; y: number; angle: number }) => {
  const w = createWorld(at);
  w.traffic.length = 0;
  w.walkers.length = 0;
  return w;
};

describe("the pavements are no way through (playtest: forks could be cut on them)", () => {
  it("no post stands on the asphalt, where the cab waits or in the way of the lanes", () => {
    for (const p of POSTS) {
      const r = nearestRoad(p.x, p.y)!;
      expect(offAsphalt(p.x, p.y, r), `${p.kind} at ${p.x.toFixed()},${p.y.toFixed()}`).toBe(true);
      expect(r.d).toBeGreaterThan(ROAD_HALF + 5);
    }
  });

  it("a cab cannot pass between two bollards, nor between a planter and the houses", () => {
    expect(BOLLARD_GAP - 2 * BOLLARD_R).toBeLessThan(CAR.width);
    expect(PLANTER_AT + PLANTER_R + CAR.width / 2).toBeGreaterThan(WALL);
  });

  it("every corner of every fork is closed with bollards", () => {
    const posts = POSTS.filter((p) => p.kind === "bollard");
    for (const f of FARES) {
      const n = f.pickup.to;
      const o = nodePoint(n);
      const arms = NEIGHBORS.get(n)!
        .map((m) => {
          const e = edge(n, m);
          const p = pointAt(e.pts, e.cum, e.a === n ? 110 : e.length - 110);
          return Math.atan2(p.y - o.y, p.x - o.x);
        })
        .sort((a, b) => a - b);
      arms.forEach((a, i) => {
        const gap = arms[(i + 1) % arms.length]! + (i === arms.length - 1 ? Math.PI * 2 : 0) - a;
        if (gap > 2.6) return;
        // the bollards of this corner, from one street to the other: each within reach of the next
        const here = posts
          .map((p) => ({ p, t: (Math.atan2(p.y - o.y, p.x - o.x) - a + Math.PI * 6) % (Math.PI * 2) }))
          .filter(({ p, t }) => dist(p, o) < 345 && t < gap)
          .sort((x, y) => x.t - y.t)
          .map((x) => x.p);
        expect(here.length, `fare ${f.fare}, corner ${i}`).toBeGreaterThan(8);
        for (let k = 1; k < here.length; k++) expect(dist(here[k - 1]!, here[k]!)).toBeLessThanOrEqual(BOLLARD_GAP + 1);
      });
    }
  });

  it("nobody of the script waits behind a planter", () => {
    const planters = POSTS.filter((p) => p.kind === "planter");
    const places = [
      DINER,
      ...FARES.flatMap((f) => [f.pickup, f.destination]),
      ...STRANDED.flatMap((s) => [s.person, s.bonus, s.drop]),
    ];
    for (const q of places.map((p) => curb(p))) expect(Math.min(...planters.map((p) => dist(p, q)))).toBeGreaterThan(70);
  });

  it("off the street the cab crawls: less than a third of its speed", () => {
    // the longest free stretch of pavement: next to a stop
    const f = FARES[3]!.pickup;
    const at = placeAt(f);
    const w = alone({
      x: at.x - Math.sin(at.angle) * 95 - Math.cos(at.angle) * 60,
      y: at.y + Math.cos(at.angle) * 95 - Math.sin(at.angle) * 60,
      angle: at.angle,
    });
    let top = 0;
    hold(w, 1.5, { up: true }, () => {
      if (w.car.onCurb) top = Math.max(top, speedOf(w.car));
    });
    expect(top).toBeGreaterThan(40);
    expect(top).toBeLessThan(CAR.topSpeed / 3);
  });

  it("a player who tries to cut every corner on the pavement gains nothing and never gets stuck", () => {
    for (const f of FARES) {
      for (const side of [1, -1]) {
        const e = edge(f.pickup.from, f.pickup.to);
        const p = pointAt(e.pts, e.cum, e.b === f.pickup.to ? e.length - 420 : 420);
        const angle = e.b === f.pickup.to ? p.angle : p.angle + Math.PI;
        const w = alone({ x: p.x - Math.sin(angle) * 100 * side, y: p.y + Math.cos(angle) * 100 * side, angle });
        const o = nodePoint(f.pickup.to);
        let cut = 0;
        hold(w, 4, { up: true, right: side > 0, left: side < 0 });
        hold(w, 6, { up: true }, () => {
          // on the pavement of a corner: farther than the bollards from both streets
          const r = nearestRoad(w.car.x, w.car.y)!;
          if (r.d > 100 && dist(w.car, o) < 170) cut++;
        });
        expect(cut * STEP_S, `fare ${f.fare}`).toBeLessThan(0.5);
        const at = { x: w.car.x, y: w.car.y };
        hold(w, 1.5, { down: true, left: side > 0, right: side < 0 });
        hold(w, 2.5, { up: true, left: side > 0, right: side < 0 });
        expect(dist(w.car, at), `fare ${f.fare} stuck`).toBeGreaterThan(30);
      }
    }
  });

  it("there are planters on both sides of every street", () => {
    const n = new Map<string, number>();
    for (const p of POSTS)
      if (p.kind === "planter") n.set(nearestRoad(p.x, p.y)!.edge.id, (n.get(nearestRoad(p.x, p.y)!.edge.id) ?? 0) + 1);
    for (const e of EDGES.keys()) expect(n.get(e) ?? 0, e).toBeGreaterThan(5);
  });
});
