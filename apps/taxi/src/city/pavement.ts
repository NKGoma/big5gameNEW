import { ROAD_HALF, cornersAt, nearestRoad, type OnRoad } from "./geometry.ts";
import {
  DINER,
  EDGES,
  FARES,
  FUEL_STATIONS,
  NEIGHBORS,
  NODES,
  OFFICES,
  START,
  STRANDED,
  dist,
  edge,
  nodePoint,
  placeAt,
  pointAt,
  type NodeId,
  type Pt,
} from "./plan.ts";

/**
 * What keeps the cab on the street: a curb it can climb only slowly, bollards around every corner, so
 * that no crossing can be cut, and planters across the pavement, so that it is no way through.
 * The same for every player; drawn by `build.ts`, solid in `sim/world.ts`.
 */
export interface Post {
  kind: "bollard" | "planter";
  x: number;
  y: number;
  /** Planters lie along the street. */
  angle: number;
}
export const BOLLARD_R = 5;
/** A planter is three circles in a row: this far apart, this wide. */
export const PLANTER_R = 11;
export const PLANTER_STEP = 15;
/** The middle of a bollard and of a planter, outside the edge of the asphalt. */
const BOLLARD_AT = 14;
export const PLANTER_AT = ROAD_HALF + 13;
const LAMP_AT = ROAD_HALF + 9;
/** Never farther apart than this: a cab is 29 wide. */
export const BOLLARD_GAP = 34;
/** Bollards line both streets of a corner from the end of its curve to the first planter. */
const ALONG = 5;
/** That planter's distance from the crossing: it is there whoever waits near it, so that no cab gets behind the bollards. */
const FIRST_PLANTER = 324;
/** Planters stand about this far apart. */
const PLANTER_GAP = 270;
/** Free pavement around every stop and around whoever waits at the roadside. */
const CLEAR = 150;

/** Is this point off the asphalt? `road`: the street nearest to it. */
export function offAsphalt(x: number, y: number, road: OnRoad, margin = 6): boolean {
  if (road.d <= ROAD_HALF - margin) return false;
  const { edge: e, s } = road;
  const n = s < e.length / 2 ? e.a : e.b;
  if (Math.min(s, e.length - s) > 260) return true;
  return !CORNERS.get(n)!.some((c) => inside(c, x, y));
}

/** The rounded corners of every crossing, as the asphalt is drawn. */
const CORNERS: ReadonlyMap<NodeId, number[][]> = new Map(NODES.map((n) => [n, cornersAt(n).map((c) => c(-3))]));

function inside(poly: readonly number[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const [xi, yi, xj, yj] = [poly[i]!, poly[i + 1]!, poly[j]!, poly[j + 1]!];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** Evenly along a line, both ends included. */
function along(pts: readonly Pt[], gap: number): Pt[] {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1]!, pts[i]!);
  const n = Math.max(1, Math.ceil(total / gap));
  const out: Pt[] = [pts[0]!];
  let left = total / n;
  for (let i = 1; i < pts.length; i++) {
    let p = pts[i - 1]!;
    const q = pts[i]!;
    let d = dist(p, q);
    while (d >= left - 1e-6 && out.length < n) {
      const f = left / d;
      p = { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f };
      out.push(p);
      d = dist(p, q);
      left = total / n;
    }
    left -= d;
  }
  out.push(pts.at(-1)!);
  return out;
}

export const POSTS: readonly Post[] = (() => {
  const out: Post[] = [];
  const bollard = (p: Pt) => out.push({ kind: "bollard", x: p.x, y: p.y, angle: 0 });
  for (const n of NODES)
    for (const corner of cornersAt(n)) {
      const ring = corner(BOLLARD_AT);
      const curve: Pt[] = [];
      for (let i = 2; i < ring.length; i += 2) curve.push({ x: ring[i]!, y: ring[i + 1]! });
      // on along both streets, following their bends
      const on = (end: Pt): Pt[] => {
        const near = NEIGHBORS.get(n)!
          .map((m) => {
            const e = edge(n, m);
            const at = (s: number) => pointAt(e.pts, e.cum, e.a === n ? s : e.length - s);
            let s = 60;
            for (let k = 60; k < 300; k += 2) if (dist(at(k), end) < dist(at(s), end)) s = k;
            return { at, s, d: dist(at(s), end) };
          })
          .sort((a, b) => a.d - b.d)[0]!;
        const c = near.at(near.s);
        const side = Math.sign(-(end.x - c.x) * Math.sin(c.angle) + (end.y - c.y) * Math.cos(c.angle)) || 1;
        return Array.from({ length: ALONG }, (_, i) => {
          const p = near.at(near.s + (i + 1) * (BOLLARD_GAP - 1));
          const off = (ROAD_HALF + BOLLARD_AT) * side;
          return { x: p.x - Math.sin(p.angle) * off, y: p.y + Math.cos(p.angle) * off };
        });
      };
      const first = on(curve[0]!).reverse();
      const last = on(curve.at(-1)!);
      for (const p of [...first, ...along(curve, BOLLARD_GAP), ...last]) bollard(p);
    }

  // planters: both sides of every street, not where somebody waits, gets in or out
  const free = [
    START,
    DINER,
    ...FARES.flatMap((f) => [f.pickup, f.destination]),
    ...FUEL_STATIONS,
    ...OFFICES,
    ...STRANDED.flatMap((s) => [s.person, s.bonus, s.drop]),
  ].map(placeAt);
  for (const e of EDGES.values()) {
    const n = Math.max(1, Math.round((e.length - 2 * FIRST_PLANTER) / PLANTER_GAP));
    for (let i = 0; i <= n; i++)
      for (const side of [1, -1]) {
        const p = pointAt(e.pts, e.cum, FIRST_PLANTER + ((e.length - 2 * FIRST_PLANTER) * i) / n);
        if (i > 0 && i < n && free.some((q) => dist(p, q) < CLEAR)) continue;
        out.push({
          kind: "planter",
          x: p.x - Math.sin(p.angle) * PLANTER_AT * side,
          y: p.y + Math.cos(p.angle) * PLANTER_AT * side,
          angle: p.angle,
        });
      }
  }
  // where a street ends at another one, the far side has no corner: a planter closes that pavement too
  for (const n of NODES) {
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
      if (gap <= 2.6) return;
      const mid = a + gap / 2;
      const r = PLANTER_AT / Math.max(0.8, Math.sin(Math.min(gap, Math.PI * 2 - gap) / 2));
      if (free.some((q) => dist(o, q) < CLEAR)) return;
      out.push({ kind: "planter", x: o.x + Math.cos(mid) * r, y: o.y + Math.sin(mid) * r, angle: mid + Math.PI / 2 });
    });
  }
  return out;
})();

/** Street lamps, left and right in turn, each a little off the planters. `toward`: where the light hangs. */
export const LAMPS: readonly { x: number; y: number; toward: number }[] = [...EDGES.values()].flatMap((e) => {
  const out: { x: number; y: number; toward: number }[] = [];
  for (let s = 210, i = 0; s < e.length - 200; s += 230, i++) {
    const side = i % 2 ? 1 : -1;
    const at = (d: number) => {
      const p = pointAt(e.pts, e.cum, d);
      return {
        x: p.x - Math.sin(p.angle) * LAMP_AT * side,
        y: p.y + Math.cos(p.angle) * LAMP_AT * side,
        toward: Math.atan2(-Math.cos(p.angle) * side, Math.sin(p.angle) * side),
      };
    };
    const lamp = at(s);
    out.push(POSTS.some((q) => q.kind === "planter" && dist(q, lamp) < 38) ? at(s + 46) : lamp);
  }
  return out;
});

/**
 * What the cab runs into. A post is round. A planter is a box that counts all the way to the houses (the
 * passage behind it is too narrow for a cab): whoever drives on the pavement stops in front of it.
 */
export type Obstacle =
  | { kind: "round"; x: number; y: number; r: number }
  | { kind: "box"; x: number; y: number; ux: number; uy: number; half: number; from: number; to: number };
const obstacleOf = (p: Post): Obstacle => {
  if (p.kind === "bollard") return { kind: "round", x: p.x, y: p.y, r: BOLLARD_R };
  // toward the houses: away from the street
  const r = nearestRoad(p.x, p.y)!;
  const d = dist(r, p);
  const [ux, uy] = [(p.x - r.x) / d, (p.y - r.y) / d];
  return { kind: "box", x: p.x, y: p.y, ux, uy, half: PLANTER_STEP + PLANTER_R, from: -PLANTER_R, to: 60 };
};

const CELL = 240;
const cells = new Map<string, Obstacle[]>();
for (const c of [...POSTS.map(obstacleOf), ...LAMPS.map((l): Obstacle => ({ kind: "round", x: l.x, y: l.y, r: 3 }))])
  for (const dx of [-1, 0, 1])
    for (const dy of [-1, 0, 1]) {
      const k = `${Math.floor(c.x / CELL) + dx},${Math.floor(c.y / CELL) + dy}`;
      const list = cells.get(k);
      if (list) list.push(c);
      else cells.set(k, [c]);
    }
/** The posts, planters and lamps near a point. */
export const postsNear = (x: number, y: number): readonly Obstacle[] =>
  cells.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`) ?? [];
