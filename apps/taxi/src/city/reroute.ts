import type { OnRoad } from "./geometry.ts";
import {
  EDGES,
  NEIGHBORS,
  edge,
  edgeId,
  makePath,
  nodeToPlace,
  nodesPath,
  placeAt,
  type NodeId,
  type Path,
  type Place,
  type Pt,
} from "./plan.ts";

/** Turning around costs this much extra distance; streets kept for a later choice count longer. */
const TURN = 700;
const KEPT = 1.7;

/** The way from where the cab is to a stop, after the player left the shown route. */
export function reroute(from: OnRoad, heading: number, to: Place, kept: ReadonlySet<string>): Path {
  const e = from.edge;
  const target = edge(to.from, to.to);
  const goal = placeAt(to);
  const towardsB = Math.cos(heading - from.angle) >= 0;
  const here: Pt = { x: from.x, y: from.y };
  const rest = (n: NodeId): Pt[] =>
    n === e.b ? e.pts.filter((_, i) => e.cum[i]! > from.s) : e.pts.filter((_, i) => e.cum[i]! < from.s).reverse();
  if (e === target) {
    const f = to.from === e.a ? to.f : 1 - to.f;
    const s = f * e.length;
    const between = e.pts.filter((_, i) => e.cum[i]! > Math.min(s, from.s) && e.cum[i]! < Math.max(s, from.s));
    return makePath([here], s < from.s ? between.reverse() : between, [{ x: goal.x, y: goal.y }]);
  }
  const cost = new Map<NodeId, number>();
  const prev = new Map<NodeId, NodeId>();
  const open = new Map<NodeId, number>([
    [e.b, e.length - from.s + (towardsB ? 0 : TURN)],
    [e.a, from.s + (towardsB ? TURN : 0)],
  ]);
  while (open.size > 0) {
    let n = "";
    let c = Infinity;
    for (const [k, v] of open) if (v < c) [n, c] = [k, v];
    open.delete(n);
    cost.set(n, c);
    for (const m of NEIGHBORS.get(n)!) {
      if (cost.has(m)) continue;
      const id = edgeId(n, m);
      if (id === e.id) continue;
      const next = c + EDGES.get(id)!.length * (kept.has(id) ? KEPT : 1);
      if (next < (open.get(m) ?? Infinity)) {
        open.set(m, next);
        prev.set(m, n);
      }
    }
  }
  const s = to.f * target.length;
  const viaFrom = (cost.get(to.from) ?? Infinity) + s;
  const viaTo = (cost.get(to.to) ?? Infinity) + target.length - s;
  const last = viaFrom <= viaTo ? to.from : to.to;
  const nodes = [last];
  while (prev.has(nodes[0]!)) nodes.unshift(prev.get(nodes[0]!)!);
  const end = last === to.from ? to : { from: to.to, to: to.from, f: 1 - to.f };
  return makePath([here], rest(nodes[0]!), nodesPath(nodes), nodeToPlace(end));
}
