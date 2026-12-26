import { Container, Graphics } from "pixi.js";
import type { City, GroundShape } from "../city/build.ts";
import { HARBOR, HARBOR_RING, landOutline } from "../city/coast.ts";
import { PAVEMENT, ROAD_HALF, ringAround } from "../city/geometry.ts";
import { EDGES, NEIGHBORS, NODES, edge, nodePoint, pointAt, type Edge, type NodeId, type Pt } from "../city/plan.ts";

/** Sea, beach, lawns, pavements and streets: flat shapes, drawn once and shown where the camera is. */
export const PALETTE = {
  deep: 0x3d9dab,
  sea: 0x52b0b8,
  shallow: 0x7dcdc8,
  foam: 0xf1fbf5,
  sand: 0xf2dba8,
  wet: 0xe2c48f,
  pavement: 0xe9dbc0,
  joint: 0xd9c8a8,
  curb: 0xf7eedb,
  gutter: 0x5b5561,
  asphalt: 0x6f6873,
  patch: 0x69626d,
  paint: 0xf8f0dd,
  yellow: 0xf0c25a,
  quay: 0xcbbca2,
  quayEdge: 0x94846f,
} as const;

interface Piece {
  g: Container;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const flat = (pts: readonly Pt[]) => pts.flatMap((p) => [p.x, p.y]);

export interface GroundView {
  cull(x: number, y: number, hw: number, hh: number): void;
  animate(t: number): void;
}

export function createGround(parent: Container, city: City): GroundView {
  const pieces: Piece[] = [];
  const layer = () => parent.addChild(new Container());
  const water = layer();
  const land = layer();
  const lots = layer();
  const pavements = layer();
  const roads = layer();
  const paint = layer();

  const add = (to: Container, g: Container, pts: readonly number[], pad = 0) => {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (let i = 0; i < pts.length; i += 2) {
      x0 = Math.min(x0, pts[i]!);
      x1 = Math.max(x1, pts[i]!);
      y0 = Math.min(y0, pts[i + 1]!);
      y1 = Math.max(y1, pts[i + 1]!);
    }
    to.addChild(g);
    pieces.push({ g, x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad });
  };

  // ---- the sea and the beach
  water.addChild(new Graphics().poly(landOutline(210)).fill(PALETTE.sea));
  water.addChild(new Graphics().poly(landOutline(92)).fill(PALETTE.shallow));
  const foam = [30, 58].map((d) =>
    water.addChild(new Graphics().poly(landOutline(d)).stroke({ color: PALETTE.foam, width: 5, alpha: 0.7, join: "round" })),
  );
  land.addChild(new Graphics().poly(landOutline(9)).fill(PALETTE.foam));
  land.addChild(new Graphics().poly(landOutline(0)).fill(PALETTE.wet));
  land.addChild(new Graphics().poly(landOutline(-16)).fill(PALETTE.sand));
  // south of the town: meadows
  land.addChild(new Graphics().poly(flat(southMeadow())).fill(0xa3c077));

  // ---- blocks, lots, pools, fields, squares
  for (const s of city.ground) shape(s);
  function shape(s: GroundShape) {
    const g = new Graphics().poly(s.points as number[]).fill({ color: s.color, alpha: s.alpha ?? 1 });
    if (s.line) g.stroke({ color: s.line.color, width: s.line.width });
    add(lots, g, s.points);
  }
  // ---- the harbor basin
  {
    const quay = ringAround(HARBOR, PAVEMENT - 4, 190).pts;
    const g = new Graphics()
      .poly(flat(quay))
      .fill(PALETTE.quay)
      .poly(HARBOR_RING)
      .fill(0x4aa7b1)
      .stroke({ color: PALETTE.quayEdge, width: 13, join: "round" });
    g.poly(HARBOR_RING).stroke({ color: 0xe5d8bf, width: 4, join: "round", alignment: 1 });
    add(lots, g, flat(quay));
    lots.setChildIndex(g, HARBOR_LOTS_INDEX(lots));
  }

  // ---- pavements, then all the asphalt (so that crossings join without seams)
  for (const e of EDGES.values()) {
    const line = flat(e.pts);
    add(
      pavements,
      new Graphics().poly(line, false).stroke({ color: PALETTE.pavement, width: PAVEMENT * 2, cap: "round", join: "round" }),
      line,
      PAVEMENT,
    );
  }
  for (const e of EDGES.values()) {
    const g = new Graphics();
    for (let s = ROAD_HALF + 50; s < e.length - ROAD_HALF - 50; s += 44) {
      const p = pointAt(e.pts, e.cum, s);
      const nx = -Math.sin(p.angle);
      const ny = Math.cos(p.angle);
      for (const k of [-1, 1])
        g.moveTo(p.x + nx * k * (ROAD_HALF + 8), p.y + ny * k * (ROAD_HALF + 8)).lineTo(
          p.x + nx * k * (PAVEMENT - 2),
          p.y + ny * k * (PAVEMENT - 2),
        );
    }
    g.stroke({ color: PALETTE.joint, width: 1.6 });
    add(pavements, g, flat(e.pts), PAVEMENT);
  }
  const strokes: [number, number][] = [
    [PALETTE.curb, ROAD_HALF * 2 + 11],
    [PALETTE.gutter, ROAD_HALF * 2],
    [PALETTE.asphalt, ROAD_HALF * 2 - 7],
  ];
  const corners = NODES.flatMap(fillets);
  for (const [color, width] of strokes) {
    for (const e of EDGES.values()) {
      const line = flat(e.pts);
      add(roads, new Graphics().poly(line, false).stroke({ color, width, cap: "round", join: "round" }), line, ROAD_HALF);
    }
    // rounded corners at the crossings
    const grow = (width - ROAD_HALF * 2) / 2;
    for (const c of corners) {
      const pts = c(grow);
      add(roads, new Graphics().poly(pts).fill(color), pts);
    }
  }
  // worn patches, so that one feels the speed
  for (const e of EDGES.values()) {
    const g = new Graphics();
    for (let s = 160, i = 0; s < e.length - 160; s += 97, i++) {
      const p = pointAt(e.pts, e.cum, s);
      const off = ((i * 37) % 100) - 50;
      const x = p.x - Math.sin(p.angle) * off;
      const y = p.y + Math.cos(p.angle) * off;
      if (i % 5 === 2) g.circle(x, y, 7).fill(0x5e5863).circle(x, y, 5).fill(0x78717c);
      else {
        const c = Math.cos(p.angle);
        const d = Math.sin(p.angle);
        const l = 16 + ((i * 13) % 26);
        const w = 7 + ((i * 7) % 11);
        g.poly([
          x - c * l + d * w,
          y - d * l - c * w,
          x + c * l + d * w,
          y + d * l - c * w,
          x + c * l - d * w,
          y + d * l + c * w,
          x - c * l - d * w,
          y - d * l + c * w,
        ]).fill({ color: i % 2 ? PALETTE.patch : 0x756e79, alpha: 0.7 });
      }
    }
    add(roads, g, flat(e.pts), ROAD_HALF);
  }
  for (const e of EDGES.values()) add(paint, markings(e), flat(e.pts), ROAD_HALF);

  return {
    cull(x, y, hw, hh) {
      for (const p of pieces) p.g.visible = p.x1 > x - hw && p.x0 < x + hw && p.y1 > y - hh && p.y0 < y + hh;
    },
    animate(t) {
      foam.forEach((f, i) => (f.alpha = 0.35 + 0.35 * Math.sin(t * 0.9 + i * 2.4)));
    },
  };
}

/** The basin goes under the landmarks' lots (the ferry landing stands on its quay). */
const HARBOR_LOTS_INDEX = (lots: Container) => Math.min(16, lots.children.length - 1);

function southMeadow(): Pt[] {
  const a = nodePoint("05");
  const b = nodePoint("62");
  const line: Pt[] = [];
  const nodes: NodeId[] = ["05", "15", "25", "35", "45", "44", "54", "64", "63", "62"];
  for (let i = 1; i < nodes.length; i++) {
    const e = edge(nodes[i - 1]!, nodes[i]!);
    line.push(...(e.a === nodes[i - 1] ? e.pts : [...e.pts].reverse()));
  }
  return [
    { x: a.x - 160, y: a.y },
    ...line,
    { x: b.x + 170, y: b.y + 60 },
    { x: b.x + 260, y: b.y + 900 },
    { x: b.x + 260, y: 18000 },
    { x: a.x - 700, y: 18000 },
    { x: a.x - 320, y: a.y + 700 },
  ];
}

/** Dashed center line, edge lines, zebra crossings and stop lines before every crossing. */
function markings(e: Edge): Container {
  const all = new Container();
  const g = all.addChild(new Graphics());
  const at = (s: number, off: number) => {
    const p = pointAt(e.pts, e.cum, s);
    return { x: p.x - Math.sin(p.angle) * off, y: p.y + Math.cos(p.angle) * off };
  };
  const bar = (s0: number, s1: number, o0: number, o1: number) => {
    const a = at(s0, o0);
    const b = at(s1, o0);
    const c = at(s1, o1);
    const d = at(s0, o1);
    g.poly([a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y]);
  };
  const Z = 128; // zebra from here
  for (const end of [0, 1]) {
    const n = NEIGHBORS.get(end ? e.b : e.a)!.length;
    if (n < 3) continue;
    const s = (d: number) => (end ? e.length - d : d);
    for (let o = -66; o < 66; o += 15) bar(s(Z), s(Z + 30), o, o + 8.5);
    // the stop line for the cars arriving on their right side
    const side = end ? 1 : -1;
    bar(s(Z + 39), s(Z + 45), 5 * side, 70 * side);
  }
  g.fill({ color: PALETTE.paint, alpha: 0.92 });
  const c = new Graphics();
  for (let s = 196; s < e.length - 220; s += 62) {
    const a = at(s, 0);
    const b = at(s + 30, 0);
    c.moveTo(a.x, a.y).lineTo(b.x, b.y);
  }
  c.stroke({ color: PALETTE.paint, width: 4.5, alpha: 0.9 });
  all.addChild(c);
  return all;
}

/** The inside corners between neighboring streets, as polygons that bring the curb around in a curve. */
function fillets(n: NodeId): ((grow: number) => number[])[] {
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
