import { DOCK_IDS, type DockId } from "@little-worlds/schema";

/**
 * The canal map (festival PRD §4.2, §4.3). Map units: x from 0 to 1 is the map width, y from 0
 * to MAP_HEIGHT, so distances are shares of the map width.
 *
 * Layout: the central square's basin in the middle; an inner ring of canals around it; eight
 * spokes out to the eight docks; an outer ring linking neighboring docks. Every dock is the same
 * distance from the square, so no attraction is nearer the start than another.
 */
export const MAP_HEIGHT = 0.625;
export const CENTER = { x: 0.5, y: 0.31 } as const;
const INNER_R = 0.12;
const DOCK_R = 0.26;

/** Boat speed in map-width units per second: fixed for everyone, never scaled (PRD §4.2). */
export const SAIL_SPEED = 0.05;

export interface Point {
  x: number;
  y: number;
}

/** Docks around the ring, clockwise from the left (angle in degrees, 0 = east, counter-clockwise positive). */
const DOCK_ANGLES: Record<Exclude<DockId, "square">, number> = {
  railway: 180,
  lanterns: 135,
  willow_bend: 90,
  boat_pond: 45,
  lily_pond: 0,
  picnic: -45,
  painting: -90,
  music: -135,
};

function polar(r: number, deg: number): Point {
  const a = (deg * Math.PI) / 180;
  return { x: round(CENTER.x + r * Math.cos(a)), y: round(CENTER.y - r * Math.sin(a)) };
}
function round(v: number): number {
  return Math.round(v * 1e6) / 1e6;
}

export type NodeId = DockId | `ring_${number}`;

export const NODES: Record<NodeId, Point> = (() => {
  const out = { square: { ...CENTER } } as Record<NodeId, Point>;
  for (const [dock, deg] of Object.entries(DOCK_ANGLES) as [Exclude<DockId, "square">, number][]) {
    out[dock] = polar(DOCK_R, deg);
    out[`ring_${deg}`] = polar(INNER_R, deg);
  }
  return out;
})();

/** A node's point (every NodeId used by the graph exists). */
export function nodePoint(id: NodeId): Point {
  const p = NODES[id];
  if (!p) throw new Error(`unknown canal node ${id}`);
  return p;
}

/** Canal segments (straight, undirected). */
export const EDGES: readonly (readonly [NodeId, NodeId])[] = (() => {
  const docks = Object.entries(DOCK_ANGLES).sort((a, b) => b[1] - a[1]) as [Exclude<DockId, "square">, number][];
  const e: [NodeId, NodeId][] = [];
  docks.forEach(([dock, deg], i) => {
    const [nextDock, nextDeg] = docks[(i + 1) % docks.length]!;
    e.push(["square", `ring_${deg}`]); // spoke from the basin to the inner ring
    e.push([`ring_${deg}`, dock]); // spoke out to the dock
    e.push([`ring_${deg}`, `ring_${nextDeg}`]); // inner ring
    e.push([dock, nextDock]); // outer ring
  });
  return e;
})();

export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** All-pairs shortest paths between nodes, precomputed once (deterministic: Floyd–Warshall in a fixed order). */
const NODE_IDS = Object.keys(NODES) as NodeId[];
const D = new Map<string, number>();
const NEXT = new Map<string, NodeId>();
const key = (a: NodeId, b: NodeId) => `${a}|${b}`;
(() => {
  for (const a of NODE_IDS)
    for (const b of NODE_IDS) {
      D.set(key(a, b), a === b ? 0 : Infinity);
    }
  for (const [a, b] of EDGES) {
    const d = dist(nodePoint(a), nodePoint(b));
    D.set(key(a, b), d);
    D.set(key(b, a), d);
    NEXT.set(key(a, b), b);
    NEXT.set(key(b, a), a);
  }
  for (const a of NODE_IDS) NEXT.set(key(a, a), a);
  for (const k of NODE_IDS)
    for (const i of NODE_IDS)
      for (const j of NODE_IDS) {
        const via = D.get(key(i, k))! + D.get(key(k, j))!;
        if (via < D.get(key(i, j))! - 1e-12) {
          D.set(key(i, j), via);
          NEXT.set(key(i, j), NEXT.get(key(i, k))!);
        }
      }
})();

export function nodeDistance(a: NodeId, b: NodeId): number {
  return D.get(key(a, b))!;
}

function nodePath(a: NodeId, b: NodeId): NodeId[] {
  const out: NodeId[] = [a];
  let cur = a;
  while (cur !== b) {
    cur = NEXT.get(key(cur, b))!;
    out.push(cur);
  }
  return out;
}

/** A place on the canals: a node, or a point along an edge (`t` from the edge's first node). */
export type CanalLoc = { node: NodeId } | { edge: number; t: number };

export function locPoint(loc: CanalLoc): Point {
  if ("node" in loc) return nodePoint(loc.node);
  const [a, b] = EDGES[loc.edge]!;
  const p = nodePoint(a);
  const q = nodePoint(b);
  return { x: p.x + (q.x - p.x) * loc.t, y: p.y + (q.y - p.y) * loc.t };
}

/** The ends of a place and the distance to each. */
function ends(loc: CanalLoc): [NodeId, number][] {
  if ("node" in loc) return [[loc.node, 0]];
  const [a, b] = EDGES[loc.edge]!;
  const len = dist(nodePoint(a), nodePoint(b));
  return [
    [a, len * loc.t],
    [b, len * (1 - loc.t)],
  ];
}

export interface Route {
  points: Point[];
  /** Cumulative length at each point. */
  cum: number[];
  length: number;
}

function routeOf(points: Point[]): Route {
  const pts: Point[] = [];
  for (const p of points) if (pts.length === 0 || dist(pts.at(-1)!, p) > 1e-9) pts.push(p);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + dist(pts[i - 1]!, pts[i]!));
  return { points: pts, cum, length: cum.at(-1)! };
}

/** The shortest way along the canals between two places (both may lie mid-edge). */
export function route(from: CanalLoc, to: CanalLoc): Route {
  if ("edge" in from && "edge" in to && from.edge === to.edge) return routeOf([locPoint(from), locPoint(to)]);
  let best: { len: number; a: NodeId; b: NodeId } | null = null;
  for (const [a, da] of ends(from))
    for (const [b, db] of ends(to)) {
      const len = da + nodeDistance(a, b) + db;
      if (!best || len < best.len - 1e-12) best = { len, a, b };
    }
  const { a, b } = best!;
  return routeOf([locPoint(from), ...nodePath(a, b).map((n) => nodePoint(n)), locPoint(to)]);
}

/** Where along a route the boat is after `ms` of sailing (fixed speed). */
export function pointAlong(r: Route, ms: number): Point {
  const d = Math.min(r.length, Math.max(0, (ms / 1000) * SAIL_SPEED));
  let i = 1;
  while (i < r.cum.length - 1 && r.cum[i]! < d) i++;
  const a = r.points[i - 1]!;
  const b = r.points[i] ?? a;
  const seg = r.cum[i]! - r.cum[i - 1]!;
  const f = seg > 0 ? (d - r.cum[i - 1]!) / seg : 1;
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

/** Travel time depends only on the path length (PRD §4.2). */
export function travelMs(length: number): number {
  return Math.round((length / SAIL_SPEED) * 1000);
}

/** Where along the route the boat is, as a canal place (to re-route from mid-journey). */
export function locAlong(r: Route, ms: number): CanalLoc {
  return snapToCanal(pointAlong(r, ms))!.loc;
}

/** Nearest point on any canal, if within `maxDist` (taps on the water). */
export function snapToCanal(p: Point, maxDist = Infinity): { loc: CanalLoc; point: Point; d: number } | null {
  let best: { loc: CanalLoc; point: Point; d: number } | null = null;
  EDGES.forEach(([a, b], edge) => {
    const A = nodePoint(a);
    const B = nodePoint(b);
    const vx = B.x - A.x;
    const vy = B.y - A.y;
    const len2 = vx * vx + vy * vy;
    const t = len2 > 0 ? Math.min(1, Math.max(0, ((p.x - A.x) * vx + (p.y - A.y) * vy) / len2)) : 0;
    const q = { x: A.x + vx * t, y: A.y + vy * t };
    const d = dist(p, q);
    if (!best || d < best.d - 1e-12) {
      const loc: CanalLoc = t < 1e-9 ? { node: a } : t > 1 - 1e-9 ? { node: b } : { edge, t };
      best = { loc, point: q, d };
    }
  });
  return best && (best as { d: number }).d <= maxDist ? best : null;
}

/** The id logged for a canal point: thousandths of the map width. */
export function canalPointId(p: Point): string {
  return `canal:${Math.round(p.x * 1000)},${Math.round(p.y * 1000)}`;
}

export const ALL_DOCKS: readonly DockId[] = DOCK_IDS;
