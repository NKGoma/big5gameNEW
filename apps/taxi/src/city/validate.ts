import { WALL } from "./geometry.ts";
import {
  EDGES,
  FARES,
  NEIGHBORS,
  dist,
  edge,
  placeAt,
  pointAt,
  routePath,
  type FarePlan,
  type NodeId,
  type Place,
} from "./plan.ts";

/** No way from a pickup to its destination may be shorter than an offered route by more than this share. */
export const SHORTER_AT_MOST = 0.1;

/** The length of the shortest way through the streets, turning back at the start included. */
export function shortestWay(from: Place, to: Place): { length: number; via: NodeId[] } {
  const a = edge(from.from, from.to);
  const b = edge(to.from, to.to);
  const at = (p: Place) => p.f * edge(p.from, p.to).length;
  const best = new Map<NodeId, { d: number; via: NodeId[] }>([
    [from.to, { d: a.length - at(from), via: [from.to] }],
    [from.from, { d: at(from), via: [from.from] }],
  ]);
  const open = new Set(best.keys());
  while (open.size > 0) {
    const n = [...open].sort((x, y) => best.get(x)!.d - best.get(y)!.d)[0]!;
    open.delete(n);
    const { d, via } = best.get(n)!;
    for (const m of NEIGHBORS.get(n)!) {
      const next = d + edge(n, m).length;
      if (next >= (best.get(m)?.d ?? Infinity)) continue;
      best.set(m, { d: next, via: [...via, m] });
      open.add(m);
    }
  }
  const ways = [
    { length: best.get(to.from)!.d + at(to), via: best.get(to.from)!.via },
    { length: best.get(to.to)!.d + b.length - at(to), via: best.get(to.to)!.via },
  ];
  // on the same street without a crossing in between
  if (a === b) ways.push({ length: dist(placeAt(from), placeAt(to)), via: [] });
  return ways.sort((x, y) => x.length - y.length)[0]!;
}

/** Everything in the plan that would let somebody skip a fork; empty: the map is fine. */
export function mapProblems(fares: readonly FarePlan[] = FARES): string[] {
  const out: string[] = [];
  for (const f of fares) {
    const short = shortestWay(f.pickup, f.destination);
    for (const which of f.other ? (["known", "new"] as const) : (["known"] as const)) {
      const { length } = routePath(f, which);
      const saved = 1 - short.length / length;
      if (saved > SHORTER_AT_MOST)
        out.push(
          `fare ${f.fare}: the way ${short.via.join(" ")} is ${(saved * 100).toFixed(1)}% shorter than the ${which} route`,
        );
    }
  }
  // two streets whose pavements touch away from a crossing would be a way through between them
  const samples = [...EDGES.values()].map((e) => ({
    e,
    pts: Array.from({ length: Math.ceil(e.length / 60) + 1 }, (_, i) => pointAt(e.pts, e.cum, Math.min(e.length, i * 60))),
  }));
  samples.forEach((p, i) => {
    for (const q of samples.slice(i + 1)) {
      const shared = [p.e.a, p.e.b].filter((n) => n === q.e.a || n === q.e.b);
      const corner = (x: { x: number; y: number }) =>
        shared.some((n) => dist(x, pointAt(p.e.pts, p.e.cum, p.e.a === n ? 0 : p.e.length)) < CROSSING);
      const touch = p.pts.some((x) => !corner(x) && q.pts.some((y) => dist(x, y) < 2 * WALL));
      if (touch) out.push(`the pavements of ${p.e.id} and ${q.e.id} touch away from their crossing`);
    }
  });
  return out;
}
/** Up to here from a crossing its streets lie side by side; bollards close those corners (`pavement.ts`). */
const CROSSING = 300;
