import { describe, expect, it } from "vitest";
import config from "../../public/research.config.json";
import {
  DINER,
  EDGES,
  FARES,
  LIGHTS,
  NEIGHBORS,
  NODES,
  OFFICES,
  SCHOOL_ZONES,
  START,
  edgeId,
  edgesOf,
  drivePath,
  gridPoint,
  itemWays,
  routeLength,
  routePath,
  scenicSide,
  straightSide,
  viaStreet,
  type NodeId,
  type Place,
} from "./plan.ts";

const choices = FARES.filter((f) => f.other !== null);
const placeEdge = (p: Place) => edgeId(p.from, p.to);
const ids = (nodes: readonly NodeId[]) => edgesOf(nodes).map((e) => e.id);

describe("the route pairs (PRD §4.3, §10)", () => {
  it("nine fares offer two routes; fare 1 has one fixed route", () => {
    expect(FARES.map((f) => f.fare)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(choices.map((f) => f.fare)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("lengths match within the configured tolerance, from the fork and from the pickup", () => {
    const report = choices.map((f) => {
      const k = routeLength(f.known);
      const n = routeLength(f.other!);
      expect(Math.abs(n - k) / k, `fare ${f.fare}: ${k.toFixed(0)} vs ${n.toFixed(0)}`).toBeLessThanOrEqual(
        config.routeLengthTolerance,
      );
      expect(Math.abs(routePath(f, "new").length / routePath(f, "known").length - 1)).toBeLessThanOrEqual(
        config.routeLengthTolerance,
      );
      return (n / k - 1) * 100;
    });
    // and not systematically longer on one side
    expect(Math.abs(report.reduce((a, b) => a + b, 0) / report.length)).toBeLessThan(2);
  });

  it("neither is a shortcut: both only ever drive towards the destination", () => {
    for (const f of choices)
      for (const r of [f.known, f.other!]) {
        const a = gridPoint(r[0]!);
        const b = gridPoint(r[r.length - 1]!);
        for (let i = 1; i < r.length; i++) {
          const p = gridPoint(r[i - 1]!);
          const q = gridPoint(r[i]!);
          expect(
            Math.sign(q.x - p.x) * Math.sign(b.x - a.x) + Math.sign(q.y - p.y) * Math.sign(b.y - a.y),
            `fare ${f.fare}`,
          ).toBe(1);
        }
      }
  });

  it("they part at the first crossing after the pickup and meet again only at the end", () => {
    for (const f of choices) {
      expect(f.known[0]).toBe(f.pickup.to);
      expect(f.other![0]).toBe(f.pickup.to);
      expect(f.known[1]).not.toBe(f.other![1]);
      expect(f.known.at(-1)).toBe(f.other!.at(-1));
      expect(ids(f.known).filter((e) => ids(f.other!).includes(e))).toEqual([]);
    }
  });

  it("the known route is known to every player; the other has one street nobody has driven, offered once", () => {
    // streets driven by every player, whatever they chose
    const driven = new Set<string>();
    const offered = new Set<string>();
    let at: Place = START;
    driven.add(placeEdge(START));
    for (const f of FARES) {
      ids(f.approach.length ? [f.approach[0]!, ...f.approach.slice(1)] : [f.pickup.from]).forEach((e) => driven.add(e));
      driven.add(placeEdge(f.pickup));
      if (f.other && f.street) {
        for (const e of ids(f.known)) expect(driven.has(e), `fare ${f.fare} known ${e}`).toBe(true);
        const street = ids(f.other.slice(f.street.from, f.street.to + 1));
        for (const e of ids(f.other)) {
          const isStreet = street.includes(e);
          expect(driven.has(e), `fare ${f.fare} other ${e}`).toBe(!isStreet);
          if (isStreet) {
            expect(EDGES.get(e)!.street.id).toBe(f.street.id);
            expect(offered.has(e)).toBe(false);
          }
        }
        street.forEach((e) => offered.add(e));
      } else ids(f.known).forEach((e) => driven.add(e));
      driven.add(placeEdge(f.destination));
      at = f.destination;
      if (f.toDiner) {
        ids(f.toDiner).forEach((e) => driven.add(e));
        driven.add(placeEdge(DINER));
        at = DINER;
      }
      // nothing every player drives is ever a street kept for a choice
      for (const e of offered) expect(driven.has(e), `fare ${f.fare}: ${e}`).toBe(false);
    }
    expect(at).toBe(DINER);
    expect(new Set(choices.map((f) => f.street!.id)).size).toBe(9);
  });

  it("the way past the lost-and-found office never opens a scored fork (v2 PRD §1, rule 4)", () => {
    const keptStreets = new Set(choices.flatMap((f) => ids(f.other!.slice(f.street!.from, f.street!.to + 1))));
    // streets every player has driven from end to end by a drop-off, whatever they chose
    const drivenBy = (fare: number) => {
      const out = new Set<string>();
      for (const f of FARES.filter((x) => x.fare <= fare)) {
        const all = [...f.approach, f.pickup.from, f.pickup.to];
        for (const e of f.approach.length ? ids(f.approach) : []) out.add(e);
        expect(all).toContain(f.pickup.to);
        if (!f.other) for (const e of ids(f.known)) out.add(e);
        if (f.toDiner) for (const e of [placeEdge(f.destination), ...ids(f.toDiner)]) out.add(e);
      }
      return out;
    };
    for (const [fare, office] of [
      [3, "office_1"],
      [6, "office_2"],
      [9, "office_2"],
    ] as const) {
      const from = FARES[fare - 1]!.destination;
      const next = FARES[fare]!;
      const ways = itemWays(
        from,
        next.approach,
        next.pickup,
        OFFICES.find((o) => o.id === office)!,
      );
      const leg = [...ways.before, ...ids(next.approach), placeEdge(next.pickup), ...ways.sideTrip];
      for (const e of leg) expect(keptStreets.has(e), `fare ${fare}: ${e}`).toBe(false);
      // the only difference: a side trip on the street of the drop-off and one everybody has driven
      const driven = drivenBy(fare);
      for (const e of ways.sideTrip) expect(driven.has(e) || e === placeEdge(from), `fare ${fare}: ${e}`).toBe(true);
      // both end at the same pickup, coming from the same side, so the fork after it is the same
      expect(ways.viaOffice.pts.at(-1)).toEqual(ways.direct.pts.at(-1));
      expect(ways.viaOffice.pts.at(-2)).toEqual(ways.direct.pts.at(-2));
      expect(ways.viaOffice.pts[0]!.x).toBeCloseTo(ways.direct.pts[0]!.x, -2);
    }
  });

  it("the sea view and the way straight ahead are split about evenly between the two", () => {
    expect([4, 5]).toContain(choices.filter((f) => scenicSide(f) === "new").length);
    expect([4, 5]).toContain(choices.filter((f) => straightSide(f) === "new").length);
  });

  it("both pass as many traffic lights and no school zone: ten lights a shift for everybody", () => {
    const zones = SCHOOL_ZONES.map((z) => edgeId(...z.at));
    const lit = (nodes: readonly string[] | null) => (nodes ?? []).filter((n) => LIGHTS.has(n)).length;
    for (const f of choices) {
      expect(lit(f.other), `fare ${f.fare}`).toBe(lit(f.known));
      for (const r of [f.known, f.other!]) for (const e of ids(r)) expect(zones, `fare ${f.fare}`).not.toContain(e);
    }
    const each = FARES.map((f) => lit(f.approach) + lit(f.known) + lit(f.toDiner));
    expect(each.reduce((a, b) => a + b, 0)).toBe(10);
    expect(Math.max(...each)).toBeLessThanOrEqual(2);
    for (const n of LIGHTS) expect(NEIGHBORS.get(n)!.length, `${n} is a real crossing`).toBeGreaterThan(2);
  });

  it("each route is shown with its own street name", () => {
    for (const f of choices) {
      expect(viaStreet(f, "new").id).toBe(f.street!.id);
      expect(viaStreet(f, "known").id).not.toBe(f.street!.id);
      expect(edgesOf(f.other!).some((e) => e.street === viaStreet(f, "known"))).toBe(false);
    }
  });
});

describe("the itinerary", () => {
  it("every leg is a connected drive; the diner is close", () => {
    let at = START;
    for (const f of FARES) {
      const leg = drivePath(at, f.approach, f.pickup);
      const fare = routePath(f, "known");
      expect(leg.length).toBeGreaterThan(200);
      // 70-90 s with the drive to the pickup, about 10 s of it standing (lights, moments)
      const s = 10 + (leg.length + fare.length) / 340;
      if (f.fare > 1) expect(s, `fare ${f.fare}`).toBeGreaterThan(65);
      expect(s, `fare ${f.fare}`).toBeLessThan(98);
      at = f.destination;
      if (f.toDiner) {
        expect(drivePath(at, f.toDiner, DINER).length / 300, `diner after ${f.fare}`).toBeLessThan(50);
        at = DINER;
      }
    }
  });

  it("no dead ends", () => {
    for (const n of NODES) expect(NEIGHBORS.get(n)!.length, n).toBeGreaterThan(1);
  });
});
