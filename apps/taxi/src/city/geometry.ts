import { EDGES, NEIGHBORS, NODES, cumulative, dist, edge, nodePoint, pointAt, type Edge, type NodeId, type Pt } from "./plan.ts";

/** Every street has the same cross-section (PRD §4.3: same road types). Units: about 12 per meter. */
export const ROAD_HALF = 78;
/** The stop line at the entry of a crossing, from its middle. */
export const LINE = ROAD_HALF + 62;
export const PAVEMENT = 126;
/** How far the cab's center can get from the center line before it meets a wall. */
export const WALL = PAVEMENT - 15;
export const LANE = 37;

const CELL = 400;
interface Seg {
  e: Edge;
  i: number;
}
const grid = new Map<string, Seg[]>();
for (const e of EDGES.values())
  for (let i = 0; i < e.pts.length - 1; i++) {
    const p = e.pts[i]!;
    const q = e.pts[i + 1]!;
    const r = 420; // every cell within reach of the segment
    for (let cx = Math.floor((Math.min(p.x, q.x) - r) / CELL); cx <= Math.floor((Math.max(p.x, q.x) + r) / CELL); cx++)
      for (let cy = Math.floor((Math.min(p.y, q.y) - r) / CELL); cy <= Math.floor((Math.max(p.y, q.y) + r) / CELL); cy++) {
        const k = `${cx},${cy}`;
        const list = grid.get(k);
        if (list) list.push({ e, i });
        else grid.set(k, [{ e, i }]);
      }
  }

export interface OnRoad {
  edge: Edge;
  /** Distance from the center line, along it from `edge.a`, the nearest point and the street's direction there (a to b). */
  d: number;
  s: number;
  x: number;
  y: number;
  angle: number;
}

/** The nearest street within about 400 units (null: far from any street). */
export function nearestRoad(x: number, y: number): OnRoad | null {
  const segs = grid.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`);
  if (!segs) return null;
  let best: OnRoad | null = null;
  let bd = Infinity;
  for (const { e, i } of segs) {
    const p = e.pts[i]!;
    const q = e.pts[i + 1]!;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const len2 = dx * dx + dy * dy;
    const f = Math.min(1, Math.max(0, ((x - p.x) * dx + (y - p.y) * dy) / len2));
    const nx = p.x + dx * f;
    const ny = p.y + dy * f;
    const d2 = (x - nx) ** 2 + (y - ny) ** 2;
    if (d2 < bd) {
      bd = d2;
      best = { edge: e, d: 0, s: e.cum[i]! + f * Math.sqrt(len2), x: nx, y: ny, angle: Math.atan2(dy, dx) };
    }
  }
  if (best) best.d = Math.sqrt(bd);
  return best;
}

/** Progress along a path near the last known one: the nearest point within a window ahead and behind. */
export function progressOn(
  path: { pts: Pt[]; cum: number[] },
  x: number,
  y: number,
  from = 0,
  reach = Infinity,
): { s: number; d: number } {
  let best = { s: from, d: Infinity };
  for (let i = 0; i < path.pts.length - 1; i++) {
    if (path.cum[i + 1]! < from - 300 || path.cum[i]! > from + reach) continue;
    const p = path.pts[i]!;
    const q = path.pts[i + 1]!;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const len2 = dx * dx + dy * dy || 1;
    const f = Math.min(1, Math.max(0, ((x - p.x) * dx + (y - p.y) * dy) / len2));
    const d = Math.hypot(x - p.x - dx * f, y - p.y - dy * f);
    if (d < best.d) best = { s: path.cum[i]! + f * Math.sqrt(len2), d };
  }
  return best;
}

/** One side of a street block: the ring of crossings around it, driven with the block on the right. */
export interface Block {
  nodes: NodeId[];
  /** The ring outside the city (its "block" is everything else). */
  outer: boolean;
}

/**
 * The faces of the street map. Driving on the right around a block means turning right at every
 * corner, so traffic going around its own block never crosses anyone's way, and every street gets
 * the same traffic in both directions (PRD §4.3: same traffic density).
 */
export const BLOCKS: readonly Block[] = (() => {
  const angle = (a: NodeId, b: NodeId) => {
    const e = edge(a, b);
    const [p, q] = e.a === a ? [e.pts[0]!, e.pts[1]!] : [e.pts[e.pts.length - 1]!, e.pts[e.pts.length - 2]!];
    return Math.atan2(q.y - p.y, q.x - p.x);
  };
  const around = new Map(NODES.map((n) => [n, [...NEIGHBORS.get(n)!].sort((p, q) => angle(n, p) - angle(n, q))]));
  const seen = new Set<string>();
  const out: Block[] = [];
  for (const a of NODES)
    for (const b of NEIGHBORS.get(a)!) {
      if (seen.has(`${a}>${b}`)) continue;
      const nodes: NodeId[] = [];
      let u = a;
      let v = b;
      while (!seen.has(`${u}>${v}`)) {
        seen.add(`${u}>${v}`);
        nodes.push(u);
        // the sharpest right turn: the next street clockwise (screen, y down) from the way back
        const ring = around.get(v)!;
        const i = ring.indexOf(u);
        const w = ring[(i - 1 + ring.length) % ring.length]!;
        u = v;
        v = w;
      }
      let area = 0;
      for (let i = 0; i < nodes.length; i++) {
        const p = nodePoint(nodes[i]!);
        const q = nodePoint(nodes[(i + 1) % nodes.length]!);
        area += p.x * q.y - q.x * p.y;
      }
      out.push({ nodes, outer: area < 0 });
    }
  return out;
})();

export interface Loop {
  pts: Pt[];
  cum: number[];
  length: number;
}

/** A closed line around a block, `offset` to the right of the streets' center lines, with round corners. */
export function ringAround(block: Block, offset: number, round = offset + 26): Loop {
  const n = block.nodes.length;
  const sides = block.nodes.map((a, i) => {
    const b = block.nodes[(i + 1) % n]!;
    const e = edge(a, b);
    const pts = e.a === a ? e.pts : [...e.pts].reverse();
    // right of the driving direction (y down): (-dy, dx)
    const line = pts.map((p, k) => {
      const q0 = pts[Math.max(0, k - 1)]!;
      const q1 = pts[Math.min(pts.length - 1, k + 1)]!;
      const l = dist(q0, q1);
      return { x: p.x - ((q1.y - q0.y) / l) * offset, y: p.y + ((q1.x - q0.x) / l) * offset };
    });
    const cum = cumulative(line);
    const L = cum[cum.length - 1]!;
    const from = pointAt(line, cum, round);
    const to = pointAt(line, cum, L - round);
    return { from, to, mid: line.filter((_, k) => cum[k]! > round + 4 && cum[k]! < L - round - 4) };
  });
  const pts: Pt[] = [];
  sides.forEach((s, i) => {
    pts.push({ x: s.from.x, y: s.from.y }, ...s.mid, { x: s.to.x, y: s.to.y });
    const t = sides[(i + 1) % n]!;
    // a quadratic curve through where the two lines would meet
    const c = meet(s.to, t.from) ?? { x: (s.to.x + t.from.x) / 2, y: (s.to.y + t.from.y) / 2 };
    for (let k = 1; k < 8; k++) {
      const f = k / 8;
      pts.push({
        x: (1 - f) ** 2 * s.to.x + 2 * f * (1 - f) * c.x + f * f * t.from.x,
        y: (1 - f) ** 2 * s.to.y + 2 * f * (1 - f) * c.y + f * f * t.from.y,
      });
    }
  });
  pts.push(pts[0]!);
  const cum = cumulative(pts);
  return { pts, cum, length: cum[cum.length - 1]! };
}

function meet(a: { x: number; y: number; angle: number }, b: { x: number; y: number; angle: number }): Pt | null {
  const d = Math.sin(b.angle - a.angle);
  if (Math.abs(d) < 0.25) return null; // straight on
  const t = ((b.x - a.x) * Math.sin(b.angle) - (b.y - a.y) * Math.cos(b.angle)) / d;
  if (Math.abs(t) > 400) return null;
  return { x: a.x + Math.cos(a.angle) * t, y: a.y + Math.sin(a.angle) * t };
}

/** A position on a closed loop (s may be any number). */
export function onLoop(loop: Loop, s: number) {
  const m = ((s % loop.length) + loop.length) % loop.length;
  return pointAt(loop.pts, loop.cum, m);
}

export const BOUNDS = (() => {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const e of EDGES.values())
    for (const p of e.pts) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
  return { x0, y0, x1, y1 };
})();

/**
 * The inside corners between neighboring streets, as polygons that bring the curb around in a curve:
 * the first point lies inside the asphalt, the others follow the curb. `grow` moves the curb outwards.
 */
export function cornersAt(n: NodeId): ((grow: number) => number[])[] {
  const o = nodePoint(n);
  const arms = NEIGHBORS.get(n)!
    .map((m) => {
      const e = edge(n, m);
      const p = pointAt(e.pts, e.cum, e.a === n ? 110 : e.length - 110);
      return Math.atan2(p.y - o.y, p.x - o.x);
    })
    .sort((a, b) => a - b);
  if (arms.length < 2) return [];
  return arms.flatMap((a, i) => {
    const b = arms[(i + 1) % arms.length]! + (i === arms.length - 1 ? Math.PI * 2 : 0);
    const gap = b - a;
    if (gap > 2.6 || gap < 0.5) return [];
    return [
      (grow: number) => {
        const h = ROAD_HALF + grow;
        const R = 52 - grow;
        const ua = { x: Math.cos(a), y: Math.sin(a) };
        const ub = { x: Math.cos(b), y: Math.sin(b) };
        // where the two curbs would meet
        const k = h / Math.sin(gap);
        const c = { x: o.x + (ua.x + ub.x) * k, y: o.y + (ua.y + ub.y) * k };
        const p = { x: c.x + ua.x * R, y: c.y + ua.y * R };
        const q = { x: c.x + ub.x * R, y: c.y + ub.y * R };
        const pts = [c.x - (ua.x + ub.x) * 6, c.y - (ua.y + ub.y) * 6];
        for (let j = 0; j <= 8; j++) {
          const f = j / 8;
          pts.push(
            (1 - f) ** 2 * p.x + 2 * f * (1 - f) * c.x + f * f * q.x,
            (1 - f) ** 2 * p.y + 2 * f * (1 - f) * c.y + f * f * q.y,
          );
        }
        return pts;
      },
    ];
  });
}
