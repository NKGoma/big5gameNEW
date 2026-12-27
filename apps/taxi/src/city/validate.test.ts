import { describe, expect, it } from "vitest";
import { EDGES, FARES, routePath } from "./plan.ts";
import { SHORTER_AT_MOST, mapProblems, shortestWay } from "./validate.ts";

describe("the map validator (playtest: a fork could be skipped)", () => {
  it("no way is more than 10% shorter than an offered route, and no pavement joins two streets", () => {
    expect(mapProblems()).toEqual([]);
  });

  it("on every fork both offered routes are close to the shortest way there is", () => {
    for (const f of FARES) {
      const { length } = shortestWay(f.pickup, f.destination);
      for (const which of f.other ? (["known", "new"] as const) : (["known"] as const))
        expect(1 - length / routePath(f, which).length, `fare ${f.fare}, ${which}`).toBeLessThanOrEqual(SHORTER_AT_MOST);
    }
  });

  it("fare 1, which every player learns the city on, takes the shortest way", () => {
    const first = FARES[0]!;
    const { length } = shortestWay(first.pickup, first.destination);
    expect(1 - length / routePath(first, "known").length).toBeLessThan(0.01);
  });

  it("finds a shortcut: the first plan of fare 1, past the corner, is refused", () => {
    const [first, ...rest] = FARES;
    const before = {
      ...first!,
      known: [...first!.known, "14"],
      destination: { from: "14", to: "13", f: 0.5 },
    };
    expect(mapProblems([before, ...rest])).toEqual([expect.stringContaining("fare 1")]);
  });

  it("the shortest way between two places on one street is the street", () => {
    const e = [...EDGES.values()][0]!;
    const { length } = shortestWay({ from: e.a, to: e.b, f: 0.2 }, { from: e.a, to: e.b, f: 0.6 });
    expect(length).toBeLessThanOrEqual(e.length * 0.4 + 1);
  });
});
