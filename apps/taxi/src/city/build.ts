import { mulberry32 } from "@little-worlds/measurement";
import { HARBOR, SHORE, inHarbor, isSea } from "./coast.ts";
import { BLOCKS, PAVEMENT, nearestRoad, onLoop, ringAround, type Block } from "./geometry.ts";
import { BOLLARD_R, LAMPS, PLANTER_R, PLANTER_STEP, POSTS } from "./pavement.ts";
import {
  EDGES,
  FUEL_STATIONS,
  OFFICES,
  SEA_EDGES,
  edgeId,
  placeAt,
  type NodeId,
  type Place,
  type Roadside,
  farePlan,
} from "./plan.ts";
import {
  at,
  box,
  castShadow,
  cylinder,
  disc,
  dome,
  face,
  flatRoof,
  mix,
  newMesh,
  pitchedRoof,
  prism,
  rect,
  shade,
  wall,
  windows,
  type Frame,
  type MeshData,
  type P2,
} from "./solids.ts";

/**
 * Builds the seaside town once, from a fixed seed: the same houses, shops, trees and landmarks for
 * every player. Pure data (triangles, shapes on the ground, sign texts); nothing here depends on
 * what the player does.
 */
export interface GroundShape {
  points: number[];
  color: number;
  alpha?: number;
  /** Outline. */
  line?: { color: number; width: number; closed?: boolean };
}
export interface Sign {
  x: number;
  y: number;
  z: number;
  angle: number;
  text: string;
  color: number;
  size: number;
}
/** Something with a small loop of its own, drawn as a sprite. */
export interface Mover {
  kind: "boat" | "sailboat" | "ferry" | "rowboat" | "flag" | "smoke" | "swimmer" | "table" | "sitter" | "umbrella" | "kite";
  x: number;
  y: number;
  angle: number;
  color: number;
  phase: number;
}

export interface City {
  /** Solids by map tile of `TILE` units (only the ones on screen are drawn). */
  tiles: Map<string, MeshData>;
  ground: GroundShape[];
  shadows: P2[][];
  signs: Sign[];
  movers: Mover[];
}

export const TILE = 1000;
export const tileKey = (x: number, y: number) => `${Math.floor(x / TILE)},${Math.floor(y / TILE)}`;

const ROOFS = [0xd4694a, 0xc65f49, 0xdf8656, 0xb9574a, 0xd97b52, 0xe09a63, 0x6f8fa0, 0x5f9a96];
const FLAT = [0xcfc3ae, 0xbfb6a8, 0xd9c8a6, 0xb7b3ad, 0xc9b79c];
const WALLS = [0xf7ead0, 0xf3d9b1, 0xf0c9a4, 0xe9b7a0, 0xf6efe0, 0xdfe3d3, 0xcfe0dd, 0xf2d58f, 0xe8a98f, 0xd8c7dc];
const GREENS = [0x7ea35a, 0x8cb064, 0x6f9853, 0x94b56c, 0x86a85a];
const AWNINGS = [0xd9604c, 0x3f8f94, 0xe3a73f, 0x6e8f5e, 0x5b7fa6, 0xb8688f];
const GLASS = 0x9cc7cf;
const DARK_GLASS = 0x6d95a6;
const SHOPS = [
  "Bakery",
  "Books",
  "Flowers",
  "Café",
  "Barber",
  "Toys",
  "Hats",
  "Tea",
  "Records",
  "Shoes",
  "Bikes",
  "Pizza",
  "Cheese",
  "Tailor",
  "Pharmacy",
  "Fruit",
  "Clocks",
  "Ice cream",
  "Fish & Chips",
  "Yarn",
  "Post",
  "Lamps",
  "Records",
  "Soap",
  "Noodles",
  "Paints",
  "Maps",
  "Buttons",
];

type Zone = "town" | "old" | "houses" | "park" | "farm" | "woods";
/** The character of each block, by two of its corners. */
const ZONES: readonly [NodeId, NodeId, Zone][] = [
  ["01", "12", "houses"],
  ["02", "13", "houses"],
  ["03", "14", "farm"],
  ["04", "15", "farm"],
  ["11", "22", "old"],
  ["12", "23", "old"],
  ["13", "24", "houses"],
  ["14", "25", "farm"],
  ["21", "32", "town"],
  ["22", "33", "park"],
  ["23", "34", "houses"],
  ["24", "35", "woods"],
  ["30", "41", "town"],
  ["31", "42", "town"],
  ["32", "43", "old"],
  ["33", "44", "houses"],
  ["34", "45", "woods"],
  ["40", "51", "town"],
  ["41", "52", "town"],
  ["42", "53", "houses"],
  ["43", "54", "houses"],
  ["50", "61", "houses"],
  ["51", "62", "houses"],
  ["52", "63", "houses"],
  ["53", "64", "farm"],
];
const zoneOf = (b: Block): Zone => ZONES.find(([p, q]) => b.nodes.includes(p) && b.nodes.includes(q) && !b.outer)?.[2] ?? "woods";
const GRASS: Record<Zone, number> = {
  town: 0xdccdb0,
  old: 0xd9cbab,
  houses: 0xa9c47c,
  park: 0x9cbf70,
  farm: 0xb4c67a,
  woods: 0x93b468,
};

export function buildCity(): City {
  const rnd = mulberry32(0x5ea51de);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  const city: City = { tiles: new Map(), ground: [], shadows: [], signs: [], movers: [] };
  const meshAt = (x: number, y: number): MeshData => {
    const k = tileKey(x, y);
    let m = city.tiles.get(k);
    if (!m) city.tiles.set(k, (m = newMesh()));
    return m;
  };
  const taken: { x: number; y: number; r: number; ring: P2[] }[] = [];
  const poly = (ring: readonly P2[], color: number, line?: GroundShape["line"], alpha?: number) =>
    city.ground.push({
      points: ring.flatMap((p) => [p[0], p[1]]),
      color,
      ...(line ? { line } : {}),
      ...(alpha !== undefined ? { alpha } : {}),
    });

  /** Is this footprint off the streets and not on another building? */
  const free = (ring: readonly P2[], margin = PAVEMENT - 1): boolean => {
    let cx = 0;
    let cy = 0;
    for (const [x, y] of ring) {
      cx += x / ring.length;
      cy += y / ring.length;
      const r = nearestRoad(x, y);
      if (r && r.d < margin) return false;
    }
    const rad = Math.max(...ring.map(([x, y]) => Math.hypot(x - cx, y - cy)));
    for (const t of taken) if (Math.hypot(t.x - cx, t.y - cy) < t.r + rad && overlap(t.ring, ring)) return false;
    return true;
  };
  const take = (ring: P2[]) => {
    const x = ring.reduce((s, p) => s + p[0], 0) / ring.length;
    const y = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    taken.push({ x, y, ring, r: Math.max(...ring.map((p) => Math.hypot(p[0] - x, p[1] - y))) });
  };
  const shadow = (ring: readonly P2[], h: number) => city.shadows.push(castShadow(ring, h));

  // ---- small things ---------------------------------------------------------------------------
  const tree = (x: number, y: number, r = 26 + rnd() * 16, color = pick(GREENS)) => {
    const m = meshAt(x, y);
    cylinder(m, x, y, 4, 3.4, 0, 16, 0x8a6a4c, null, 5);
    dome(m, x, y, r, 14, r * 1.15, color, 7, 3, rnd() * 6);
    shadow(octagon(x, y, r), r * 1.1);
  };
  const pine = (x: number, y: number) => {
    const m = meshAt(x, y);
    const r = 22 + rnd() * 9;
    const g = pick([0x5f8a5a, 0x6b9560, 0x547f55]);
    cylinder(m, x, y, 4, 4, 0, 12, 0x7b5c44, null, 5);
    for (let k = 0; k < 3; k++)
      cylinder(m, x, y, r * (1 - k * 0.27), r * (0.45 - k * 0.2), 10 + k * 17, 32 + k * 17, shade(g, 0.95 + k * 0.09), null, 7);
    shadow(octagon(x, y, r * 0.8), 50);
  };
  const palm = (x: number, y: number) => {
    const m = meshAt(x, y);
    cylinder(m, x, y, 4, 3, 0, 58, 0xb08a62, null, 5);
    const n = 8;
    const turn = rnd() * 6;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * 6.2832;
      const c = shade(0x79a65b, 0.92 + 0.2 * (i % 2));
      const p = (d: number, side: number, z: number) =>
        [x + Math.cos(a) * d - Math.sin(a) * side, y + Math.sin(a) * d + Math.cos(a) * side, z] as const;
      face(m, [p(0, 0, 60), p(16, -6, 65), p(34, 0, 50), p(16, 6, 65)], c);
    }
    shadow(octagon(x, y, 20), 60);
  };
  const bush = (x: number, y: number, r = 11 + rnd() * 7) => {
    dome(meshAt(x, y), x, y, r, 0, r * 1.1, pick(GREENS), 6, 2, rnd() * 6);
    shadow(octagon(x, y, r), r * 0.8);
  };
  const lamp = (x: number, y: number, toward: number) => {
    const m = meshAt(x, y);
    cylinder(m, x, y, 2.2, 1.6, 0, 62, 0x56606a, null, 5);
    const f: Frame = { x, y, angle: toward };
    box(m, f, 0, -1.4, 17, 1.4, 60, 62, 0x56606a, 0x6a757f);
    box(m, f, 12, -4, 24, 4, 58, 61, 0xfff1c4, 0x6a757f);
  };
  const bench = (f: Frame) => box(meshAt(f.x, f.y), f, -15, -4, 15, 4, 4, 8, 0x9b6f4b, 0xb98658);
  const hedge = (a: P2, b: P2, color = 0x7a9f58, h = 17, w = 8) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const f: Frame = { x: a[0], y: a[1], angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
    box(meshAt(a[0], a[1]), f, 0, -w, l, w, 0, h, color, shade(color, 1.13));
    shadow(rect(f, 0, -w, l, w), h);
  };
  const fence = (a: P2, b: P2, color = 0xfaf4e4) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const f: Frame = { x: a[0], y: a[1], angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
    const m = meshAt(a[0], a[1]);
    box(m, f, 0, -1.5, l, 1.5, 10, 13, color, color);
    for (let s = 6; s < l; s += 26) box(m, f, s - 2, -2, s + 2, 2, 0, 15, color, shade(color, 1.02));
  };
  const parasol = (x: number, y: number, color: number, r = 21) => {
    const m = meshAt(x, y);
    cylinder(m, x, y, 1.5, 1.5, 0, 26, 0xe9dcc0, null, 4);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.2832;
      const b = ((i + 1) / 8) * 6.2832;
      face(
        m,
        [
          [x + Math.cos(a) * r, y + Math.sin(a) * r, 22],
          [x + Math.cos(b) * r, y + Math.sin(b) * r, 22],
          [x, y, 32],
        ],
        i % 2 ? 0xfbf3e2 : color,
      );
    }
    shadow(octagon(x, y, r), 24);
  };
  const cafeTable = (x: number, y: number, color: number) => {
    parasol(x, y, color, 19);
    for (const [k, a] of [0.4, 2.6, 4.6].entries()) {
      const px = x + Math.cos(a) * 21;
      const py = y + Math.sin(a) * 21;
      city.movers.push({ kind: "sitter", x: px, y: py, angle: a + Math.PI, color: Math.floor(rnd() * 12), phase: rnd() * 6 + k });
    }
  };
  const parkedCar = (f: Frame) => {
    const m = meshAt(f.x, f.y);
    const c = pick([0xe9c46a, 0x7fb7be, 0xf4f1e8, 0xd97b66, 0x8fae7e, 0x5f7fa3, 0x9aa3a8]);
    box(m, f, -14, -27, 14, 27, 3, 12, c, shade(c, 1.04));
    box(m, f, -11, -12, 11, 16, 12, 20, DARK_GLASS, shade(c, 1.1));
    shadow(rect(f, -14, -27, 14, 27), 16);
  };

  // ---- buildings ------------------------------------------------------------------------------
  /** A shop front on the ground floor: big windows, a striped awning over the pavement and a name. */
  const shopFront = (f: Frame, x0: number, x1: number) => {
    const m = meshAt(f.x, f.y);
    const c = pick(AWNINGS);
    const a = at(f, x0 + 8, -1);
    const b = at(f, x1 - 8, -1);
    face(
      m,
      [
        [...a, 4],
        [...b, 4],
        [...b, 24],
        [...a, 24],
      ],
      GLASS,
    );
    const n = Math.max(3, Math.round((x1 - x0 - 12) / 13));
    const out = -23;
    for (let i = 0; i < n; i++) {
      const p = x0 + 6 + ((x1 - x0 - 12) * i) / n;
      const q = x0 + 6 + ((x1 - x0 - 12) * (i + 1)) / n;
      face(
        m,
        [
          [...at(f, p, 0), 33],
          [...at(f, q, 0), 33],
          [...at(f, q, out), 25],
          [...at(f, p, out), 25],
        ],
        i % 2 ? 0xfaf2e0 : c,
      );
    }
    shadow(rect(f, x0 + 6, out, x1 - 6, 0), 14);
    const mid = at(f, (x0 + x1) / 2, -11);
    city.signs.push({ x: mid[0], y: mid[1], z: 30, angle: f.angle, text: pick(SHOPS), color: 0x4b3b33, size: 15 });
    return c;
  };

  const roofBits = (f: Frame, w: number, d: number, z: number) => {
    const m = meshAt(f.x, f.y);
    if (w > 90 && d > 90) {
      const n = 1 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        const x = 24 + rnd() * (w - 74);
        const y = 24 + rnd() * (d - 74);
        const s = 16 + rnd() * 18;
        if (rnd() < 0.35) cylinder(m, ...at(f, x + 12, y + 12), 14, 14, z, z + 20, 0xb98a63, 0xcfa27a, 9);
        else box(m, f, x, y, x + s, y + s * 0.8, z, z + 11, 0xd9d4c8, 0xeae5d8);
      }
      if (rnd() < 0.4) {
        // a roof garden
        const x = 20 + rnd() * (w - 90);
        const y = 20 + rnd() * (d - 80);
        face(
          m,
          rect(f, x, y, x + 54, y + 42).map((p) => [...p, z + 0.8] as const),
          0x9dbb6c,
        );
        for (let i = 0; i < 4; i++) dome(m, ...at(f, x + 9 + i * 12, y + 10 + (i % 2) * 20), 8, z, 9, pick(GREENS), 6, 2);
      }
      if (rnd() < 0.3) {
        // washing on a line
        const y = 30 + rnd() * (d - 60);
        for (let i = 0; i < 5; i++) {
          const x = 22 + i * 15;
          face(
            m,
            [
              [...at(f, x, y), z + 16],
              [...at(f, x + 11, y), z + 16],
              [...at(f, x + 11, y + 5), z + 4],
              [...at(f, x, y + 5), z + 4],
            ],
            pick([0xffffff, 0xe9b7a0, 0x9cc7cf, 0xf2d58f]),
          );
        }
      }
    }
  };

  const townhouse = (f: Frame, w: number, d: number, floors: number, shop: boolean, sign: boolean) => {
    const m = meshAt(f.x, f.y);
    const h = 34 + floors * 30;
    const c = pick(WALLS);
    const ring = rect(f, 0, 0, w, d);
    prism(m, ring, 0, h, c, null);
    ring.forEach((p, i) =>
      windows(m, p, ring[(i + 1) % 4]!, shop && i === 0 ? 34 : 6, shop && i === 0 ? floors : floors + 1, 30, DARK_GLASS),
    );
    if (rnd() < 0.42) pitchedRoof(m, f, 0, 0, w, d, h, 26, pick(ROOFS), c, w > d, 18);
    else {
      flatRoof(m, f, 0, 0, w, d, h, c, pick(FLAT));
      roofBits(f, w, d, h);
    }
    shadow(ring, h);
    take(ring);
    if (shop) {
      shopFront(f, 0, w);
      if (!sign) city.signs.pop();
    }
  };

  const cottage = (f: Frame, w: number, d: number) => {
    const m = meshAt(f.x, f.y);
    const c = pick(WALLS);
    const h = 30 + Math.floor(rnd() * 2) * 22;
    const ring = rect(f, 0, 0, w, d);
    prism(m, ring, 0, h, c, null);
    ring.forEach((p, i) => windows(m, p, ring[(i + 1) % 4]!, 4, h > 40 ? 2 : 1, 24, DARK_GLASS, 32));
    const door = w * (0.3 + rnd() * 0.4);
    face(
      m,
      [
        [...at(f, door - 6, -1), 0],
        [...at(f, door + 6, -1), 0],
        [...at(f, door + 6, -1), 20],
        [...at(f, door - 6, -1), 20],
      ],
      pick(AWNINGS),
    );
    pitchedRoof(m, f, 0, 0, w, d, h, 24 + rnd() * 12, pick(ROOFS), c, rnd() < 0.6 ? w > d : w <= d);
    const chx = w * 0.75;
    box(m, f, chx, d * 0.42, chx + 11, d * 0.42 + 11, h, h + 44, 0xb98a78, 0x7b5c50);
    if (rnd() < 0.3)
      city.movers.push({ kind: "smoke", ...xy(at(f, chx + 5, d * 0.42 + 5)), angle: h + 46, color: 0xffffff, phase: rnd() * 6 });
    shadow(ring, h + 14);
    take(ring);
    return door;
  };

  // ---- landmarks at the stops ------------------------------------------------------------------
  const stop = (p: Place, side: 1 | -1 = 1): Frame => {
    const q = placeAt(p);
    const a = side === 1 ? q.angle : q.angle + Math.PI;
    // front line at the pavement's edge; y points away from the street
    const n = { x: -Math.sin(a), y: Math.cos(a) };
    return { x: q.x + n.x * PAVEMENT, y: q.y + n.y * PAVEMENT, angle: a };
  };
  const reserve = (f: Frame, x0: number, x1: number, d: number) => take(rect(f, x0, 2, x1, d));
  const label = (f: Frame, x: number, y: number, z: number, text: string, color: number, size = 26) => {
    const p = at(f, x, y);
    city.signs.push({ x: p[0], y: p[1], z, angle: f.angle, text, color, size });
  };

  landmarks();
  blocks();
  seafront();
  streetFurniture();
  return city;

  function landmarks() {
    // the taxi depot, next to where the shift begins
    {
      const f = stop({ from: "50", to: "51", f: 0.42 });
      const m = meshAt(f.x, f.y);
      reserve(f, -210, 210, 300);
      poly(rect(f, -210, -4, 210, 300), 0xcbbfae);
      box(m, f, -190, 120, 190, 290, 0, 60, 0xf7ead0, 0xe3a73f);
      flatRoof(m, f, -190, 120, 190, 290, 60, 0xf7ead0, 0xefbf55);
      for (let i = 0; i < 4; i++) {
        const a = -170 + i * 90;
        face(
          m,
          [
            [...at(f, a, 119), 0],
            [...at(f, a + 70, 119), 0],
            [...at(f, a + 70, 119), 42],
            [...at(f, a, 119), 42],
          ],
          0x7c93a0,
        );
      }
      shadow(rect(f, -190, 120, 190, 290), 66);
      label(f, 0, 205, 60, "TAXI", 0x4b3b33, 62);
      for (const x of [-165, -120, 70, 120]) parkedCar({ ...f, x: at(f, x, 62)[0], y: at(f, x, 62)[1] });
    }
    // the railway station, with a train behind it: where fare 1 ends
    {
      const f = stop(farePlan(1).destination);
      const m = meshAt(f.x, f.y);
      reserve(f, -330, 330, 420);
      poly(rect(f, -330, -4, 330, 420), 0xd8c9ab);
      const ring = rect(f, -230, 60, 230, 190);
      prism(m, ring, 0, 78, 0xe9b7a0, null);
      ring.forEach((p, i) => windows(m, p, ring[(i + 1) % 4]!, 8, 2, 34, GLASS, 40));
      pitchedRoof(m, f, -230, 60, 230, 190, 78, 40, 0x5e8d92, 0xe9b7a0, true, 26);
      box(m, f, -36, 44, 36, 120, 0, 150, 0xf3d9b1, 0xf7ead0);
      pitchedRoof(m, f, -36, 44, 36, 120, 150, 34, 0xc65f49, 0xf3d9b1, true, 30);
      disc(m, ...at(f, 0, 82), 1, 185, 0xffffff);
      shadow(rect(f, -230, 60, 230, 190), 92);
      label(f, -130, 126, 122, "STATION", 0xffffff, 34);
      for (const y of [262, 340]) {
        poly(rect(f, -330, y - 20, 330, y + 20), 0xa89a8c);
        for (let x = -324; x < 330; x += 18) poly(rect(f, x, y - 14, x + 6, y + 14), 0x8a7361);
      }
      const t = [0xd9604c, 0xd9604c, 0xd9604c, 0x3f6f78];
      t.forEach((c, i) => {
        box(m, f, -300 + i * 135, 246, -174 + i * 135, 278, 4, 40, c, shade(c, 1.12));
        shadow(rect(f, -300 + i * 135, 246, -174 + i * 135, 278), 40);
      });
      for (const x of [-290, 290]) tree(...at(f, x, 40));
    }
    // the lido: a pool by the sea front with parasols
    {
      const f = stop({ from: "40", to: "50", f: 0.3 });
      reserve(f, -260, 260, 380);
      poly(rect(f, -260, -4, 260, 380), 0xf0dfba);
      poly(rect(f, -170, 90, 170, 270), 0xfaf4e4);
      poly(rect(f, -156, 104, 156, 256), 0x7fd3d6);
      for (let i = 1; i < 5; i++) poly(rect(f, -156, 104 + i * 30, 156, 107 + i * 30), 0xd7f3f0);
      for (let i = 0; i < 6; i++) parasol(...at(f, -215 + i * 86, 330), pick(AWNINGS));
      for (let i = 0; i < 5; i++) {
        const p = at(f, -120 + i * 60, 120 + (i % 3) * 44);
        city.movers.push({ kind: "swimmer", x: p[0], y: p[1], angle: f.angle, color: i, phase: i * 1.7 });
      }
      const m = meshAt(f.x, f.y);
      box(m, f, -240, 24, -90, 66, 0, 30, 0xfaf0dc, 0x5fa8a0);
      shadow(rect(f, -240, 24, -90, 66), 30);
      label(f, -165, 45, 31, "LIDO", 0xffffff, 28);
      fence(at(f, -80, 6), at(f, 250, 6));
    }
    // the library: steps, columns, a dome
    {
      const f = stop({ from: "01", to: "11", f: 0.5 });
      const m = meshAt(f.x, f.y);
      reserve(f, -220, 220, 330);
      poly(rect(f, -220, -4, 220, 330), 0xe3d5b8);
      for (let i = 0; i < 4; i++) box(m, f, -110 + i * 5, 26 + i * 9, 110 - i * 5, 64, i * 3, i * 3 + 3, 0xe9dfca, 0xf4ebd8);
      const ring = rect(f, -170, 76, 170, 300);
      prism(m, ring, 0, 84, 0xf3e6c8, null);
      ring.forEach((p, i) => i > 0 && windows(m, p, ring[(i + 1) % 4]!, 8, 2, 36, DARK_GLASS, 42));
      flatRoof(m, f, -170, 76, 170, 300, 84, 0xf3e6c8, 0xd9c8a6);
      box(m, f, -110, 60, 110, 80, 74, 92, 0xf3e6c8, 0xf9f0da);
      for (let i = 0; i < 6; i++) cylinder(m, ...at(f, -95 + i * 38, 66), 6, 5, 12, 74, 0xfaf4e4, null, 7);
      cylinder(m, ...at(f, 0, 190), 62, 62, 84, 104, 0xe9dfca, null, 14);
      dome(m, ...at(f, 0, 190), 62, 104, 52, 0x5fa8a0, 14, 4);
      shadow(ring, 90);
      label(f, 0, 100, 90, "LIBRARY", 0x7a5a3c, 28);
      tree(...at(f, -196, 40));
      tree(...at(f, 196, 40));
    }
    // the campsite
    {
      const f = stop({ from: "54", to: "64", f: 0.5 });
      reserve(f, -330, 330, 420);
      poly(rect(f, -330, -2, 330, 420), 0xa9c47c);
      for (let i = 0; i < 9; i++) {
        const [x, y] = [-260 + (i % 3) * 240 + rnd() * 40, 80 + Math.floor(i / 3) * 115 + rnd() * 20];
        const g: Frame = { x: at(f, x, y)[0], y: at(f, x, y)[1], angle: f.angle + (rnd() - 0.5) };
        const m = meshAt(g.x, g.y);
        const c = pick(AWNINGS);
        pitchedRoof(m, g, -26, -19, 26, 19, 0, 32, c, shade(c, 0.8), true);
        shadow(rect(g, -30, -22, 30, 22), 18);
      }
      label(f, 0, 26, 0, "CAMPSITE", 0x5e7f45, 30);
      hedge(at(f, -330, 8), at(f, -120, 8));
      hedge(at(f, 120, 8), at(f, 330, 8));
    }
    // the aquarium: a round hall with a blue dome
    {
      const f = stop({ from: "40", to: "41", f: 0.32 });
      const m = meshAt(f.x, f.y);
      reserve(f, -230, 230, 360);
      poly(rect(f, -230, -4, 230, 360), 0xdccdb0);
      const c = at(f, 0, 190);
      cylinder(m, ...c, 138, 138, 0, 56, 0xe8f1ea, 0xd6e5e0, 20);
      for (let i = 0; i < 20; i += 1) {
        const a = (i / 20) * 6.2832 + 0.157;
        const g: Frame = { x: c[0] + Math.cos(a) * 138, y: c[1] + Math.sin(a) * 138, angle: a + Math.PI / 2 };
        face(
          m,
          [
            [...at(g, -13, -1), 10],
            [...at(g, 13, -1), 10],
            [...at(g, 13, -1), 42],
            [...at(g, -13, -1), 42],
          ],
          0x57aeb8,
        );
      }
      dome(m, ...c, 112, 56, 66, 0x4fa9b6, 20, 5);
      shadow(octagon(...c, 138), 92);
      label(f, 0, 32, 1, "AQUARIUM", 0x2f7f8d, 32);
      for (const x of [-200, 200]) palm(...at(f, x, 34));
    }
    // the lighthouse, on the rocks north of the street
    {
      const f = stop({ from: "60", to: "50", f: 0.4 });
      const c = at(f, 0, 150);
      const m = meshAt(c[0], c[1]);
      reserve(f, -170, 170, 300);
      poly(blob(c, 185, 14), 0xb9a58c);
      poly(blob(c, 150, 12), 0xa9c47c);
      cylinder(m, ...c, 44, 30, 0, 170, 0xfaf4e4, null, 14);
      for (const [z0, z1] of [
        [34, 68],
        [102, 136],
      ] as const)
        cylinder(m, ...c, 44.6 - z0 * 0.0824, 44.6 - z1 * 0.0824, z0, z1, 0xd9604c, null, 14);
      cylinder(m, ...c, 38, 38, 170, 176, 0x56606a, 0x6a757f, 14);
      cylinder(m, ...c, 20, 20, 176, 200, 0xffe9a3, null, 10);
      cylinder(m, ...c, 26, 2, 200, 222, 0xc65f49, null, 10);
      shadow(octagon(...c, 40), 190);
      const g: Frame = { ...f, x: at(f, 86, 90)[0], y: at(f, 86, 90)[1] };
      const ring = rect(g, 0, 0, 74, 56);
      prism(m, ring, 0, 30, 0xfaf4e4, null);
      pitchedRoof(m, g, 0, 0, 74, 56, 30, 24, 0xc65f49, 0xfaf4e4, true);
      shadow(ring, 40);
    }
    // the tearoom's terrace
    {
      const f = stop({ from: "03", to: "02", f: 0.5 });
      const m = meshAt(f.x, f.y);
      reserve(f, -170, 170, 240);
      poly(rect(f, -170, -4, 170, 215), 0xe8d6b0);
      prism(m, rect(f, -150, 90, 20, 195), 0, 34, 0xe9b7a0, null);
      windows(m, at(f, -150, 90), at(f, 20, 90), 2, 1, 34, GLASS, 30);
      pitchedRoof(m, f, -150, 90, 20, 195, 34, 34, 0x5fa8a0, 0xe9b7a0, true, 30);
      shadow(rect(f, -150, 90, 20, 195), 50);
      for (const [x, y] of [
        [-120, 46],
        [-60, 46],
        [70, 56],
        [120, 110],
        [76, 160],
      ] as const)
        cafeTable(...at(f, x, y), 0xe3a73f);
      label(f, -65, 142, 70, "TEAROOM", 0xffffff, 26);
    }
    // the fish market: striped stalls
    {
      const f = stop({ from: "11", to: "12", f: 0.5 });
      const m = meshAt(f.x, f.y);
      reserve(f, -290, 290, 330);
      poly(rect(f, -290, -4, 290, 330), 0xcfc6b4);
      for (let r = 0; r < 2; r++)
        for (let i = 0; i < 5; i++) {
          const x = -256 + i * 106;
          const y = 48 + r * 112;
          const c = AWNINGS[(i + r) % AWNINGS.length]!;
          for (let k = 0; k < 6; k++) {
            const p = rect(f, x + k * 14, y, x + 14 + k * 14, y + 56);
            face(
              m,
              p.map((q, j) => [...q, j < 2 ? 28 : 38] as const),
              k % 2 ? 0xfaf2e0 : c,
            );
          }
          shadow(rect(f, x, y, x + 84, y + 56), 28);
          box(m, f, x + 4, y - 10, x + 80, y + 4, 0, 12, 0xb98658, 0xcfe0dd);
          city.movers.push({
            kind: "sitter",
            ...xy(at(f, x + 42, y - 22)),
            angle: f.angle + Math.PI / 2,
            color: i * 2 + r,
            phase: i,
          });
        }
      label(f, 0, 300, 0, "FISH MARKET", 0x3f6f78, 34);
    }
    // the music school
    {
      const f = stop({ from: "61", to: "51", f: 0.45 });
      const m = meshAt(f.x, f.y);
      reserve(f, -180, 180, 290);
      poly(rect(f, -180, -4, 180, 290), 0xbfd08e);
      const ring = rect(f, -140, 60, 140, 240);
      prism(m, ring, 0, 72, 0xf2d58f, null);
      ring.forEach((p, i) => windows(m, p, ring[(i + 1) % 4]!, 6, 2, 32, DARK_GLASS, 36));
      pitchedRoof(m, f, -140, 60, 140, 240, 72, 44, 0xb9574a, 0xf2d58f, true, 60);
      shadow(ring, 92);
      label(f, 0, 34, 1, "MUSIC SCHOOL", 0x8a5a3c, 26);
      for (const x of [-160, 160]) tree(...at(f, x, 36), 24);
    }
    // the boat club: jetties and sails
    {
      const f = stop({ from: "61", to: "60", f: 0.5 });
      const m = meshAt(f.x, f.y);
      reserve(f, -300, 300, 260);
      poly(rect(f, -260, -4, 260, 120), 0xe8d6b0);
      prism(m, rect(f, -230, 30, -60, 105), 0, 36, 0xcfe0dd, null);
      pitchedRoof(m, f, -230, 30, -60, 105, 36, 26, 0x4f7f9b, 0xcfe0dd, true);
      shadow(rect(f, -230, 30, -60, 105), 46);
      label(f, 60, 60, 1, "BOAT CLUB", 0x3f6f78, 28);
      for (const x of [-160, 40, 220]) {
        poly(rect(f, x - 13, 110, x + 13, 430), 0xb58a62, { color: 0x8f6a49, width: 3, closed: true });
        for (let i = 0; i < 4; i++) {
          const p = at(f, x + (i % 2 ? 44 : -44), 250 + Math.floor(i / 2) * 96);
          city.movers.push({
            kind: "sailboat",
            x: p[0],
            y: p[1],
            angle: f.angle + Math.PI / 2,
            color: AWNINGS[(i + Math.abs(x)) % 6]!,
            phase: rnd() * 6,
          });
        }
      }
    }
    // the bandstand, in the park
    {
      const f = stop({ from: "44", to: "45", f: 0.5 });
      const m = meshAt(f.x, f.y);
      reserve(f, -260, 260, 380);
      poly(rect(f, -46, -4, 46, 120), 0xe8d6b0);
      const c = at(f, 0, 200);
      poly(octagon(...c, 134, 18), 0xe8d6b0);
      cylinder(m, ...c, 62, 62, 0, 12, 0xf4ebd8, 0xe0b98a, 8);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * 6.2832;
        cylinder(m, c[0] + Math.cos(a) * 54, c[1] + Math.sin(a) * 54, 3, 3, 12, 56, 0xfaf4e4, null, 5);
      }
      cylinder(m, ...c, 74, 8, 56, 92, 0x5fa8a0, 0xe3a73f, 8);
      shadow(octagon(...c, 70), 70);
      for (let i = 0; i < 6; i++) {
        const a = f.angle + Math.PI + 0.5 + i * 0.42;
        bench({ x: c[0] + Math.cos(a) * 112, y: c[1] + Math.sin(a) * 112, angle: a + Math.PI / 2 });
        if (i % 2)
          city.movers.push({
            kind: "sitter",
            x: c[0] + Math.cos(a) * 112,
            y: c[1] + Math.sin(a) * 112,
            angle: a + Math.PI,
            color: i,
            phase: i,
          });
      }
      for (const [x, y] of [
        [-210, 60],
        [210, 60],
        [-220, 300],
        [220, 300],
        [-150, 366],
        [150, 366],
      ] as const)
        tree(...at(f, x, y));
    }
    // the ferry landing, on the harbor side
    {
      const f = stop({ from: "30", to: "31", f: 0.45 });
      const m = meshAt(f.x, f.y);
      reserve(f, -240, 240, 200);
      poly(rect(f, -200, -4, 200, 96), 0xd8c9ab);
      prism(m, rect(f, -170, 20, -20, 84), 0, 34, 0xf6efe0, null);
      flatRoof(m, f, -170, 20, -20, 84, 34, 0xf6efe0, 0x5b7fa6);
      shadow(rect(f, -170, 20, -20, 84), 40);
      label(f, -95, 52, 35, "FERRY", 0xffffff, 30);
      poly(rect(f, 40, 90, 74, 190), 0xb58a62);
      const p = at(f, 20, 290);
      city.movers.push({ kind: "ferry", x: p[0], y: p[1], angle: f.angle, color: 0xffffff, phase: 1 });
    }
    // the garden plots
    {
      const f = stop({ from: "14", to: "04", f: 0.34 });
      reserve(f, -320, 320, 400);
      poly(rect(f, -320, -2, 320, 400), 0xb7cb84);
      for (let i = 0; i < 12; i++) {
        const x = -290 + (i % 4) * 150;
        const y = 40 + Math.floor(i / 4) * 118;
        poly(rect(f, x, y, x + 118, y + 86), 0x9a7253);
        const c = pick([0x7ea35a, 0xd9604c, 0xe3a73f, 0x8cb064, 0xb8688f]);
        for (let r = 0; r < 3; r++)
          for (let k = 0; k < 6; k++)
            dome(meshAt(...at(f, x, y)), ...at(f, x + 14 + k * 18, y + 16 + r * 27), 7, 0, 10, k % 3 ? 0x86a85a : c, 5, 2);
        if (i % 4 === 1) {
          const m = meshAt(...at(f, x, y));
          box(m, f, x + 122, y, x + 146, y + 30, 0, 26, 0x9b6f4b, 0xb98658);
        }
      }
      label(f, 0, 18, 0, "GARDEN PLOTS", 0x5e7f45, 26);
      for (const x of [-320, 60]) fence(at(f, x, 4), at(f, x + 260, 4), 0xc9a57b);
    }
    // the beach huts, on the sea side
    {
      const f = stop({ from: "03", to: "04", f: 0.5 });
      reserve(f, -330, 330, 130);
      for (let i = 0; i < 11; i++) {
        const x = -300 + i * 56;
        const m = meshAt(...at(f, x, 40));
        const c = AWNINGS[i % AWNINGS.length]!;
        prism(m, rect(f, x, 26, x + 42, 78), 0, 30, i % 2 ? c : 0xfaf4e4, null);
        face(
          m,
          [
            [...at(f, x + 13, 25), 0],
            [...at(f, x + 29, 25), 0],
            [...at(f, x + 29, 25), 24],
            [...at(f, x + 13, 25), 24],
          ],
          i % 2 ? 0xfaf4e4 : c,
        );
        pitchedRoof(m, f, x, 26, x + 42, 78, 30, 18, i % 2 ? 0xfaf4e4 : c, c, false);
        shadow(rect(f, x, 26, x + 42, 78), 38);
      }
    }
    // the harbor theater
    {
      const f = stop({ from: "40", to: "41", f: 0.7 });
      const m = meshAt(f.x, f.y);
      reserve(f, -230, 230, 340);
      poly(rect(f, -230, -4, 230, 340), 0xdccdb0);
      const ring = rect(f, -170, 50, 170, 320);
      prism(m, ring, 0, 104, 0xc65f49, null);
      ring.forEach((p, i) => i > 0 && windows(m, p, ring[(i + 1) % 4]!, 14, 2, 42, DARK_GLASS, 46));
      flatRoof(m, f, -170, 50, 170, 320, 104, 0xc65f49, 0xd9c8a6);
      cylinder(m, ...at(f, 0, 215), 72, 60, 104, 132, 0xe0a24e, 0xefc270, 16);
      box(m, f, -110, 16, 110, 52, 40, 54, 0xf2d58f, 0xfaf0dc);
      for (let i = 0; i < 8; i++) disc(m, ...at(f, -96 + i * 27.5, 24), 4, 55, 0xffd66b, 6);
      shadow(ring, 108);
      label(f, 0, 36, 55, "THEATER", 0xb9574a, 27);
    }
    // the diner: chrome, a kettle on the roof, tables outside
    {
      const f = stop({ from: "32", to: "42", f: 0.5 });
      const m = meshAt(f.x, f.y);
      reserve(f, -260, 260, 330);
      poly(rect(f, -260, -4, 260, 330), 0xd3c6b2);
      for (let i = 0; i < 9; i++)
        for (let k = 0; k < 3; k++)
          if ((i + k) % 2) poly(rect(f, -108 + i * 24, 34 + k * 14, -84 + i * 24, 48 + k * 14), 0xf4ebd8);
      const ring = rect(f, -150, 84, 150, 200);
      prism(m, ring, 0, 46, 0xe4e9e6, null);
      windows(m, at(f, -150, 84), at(f, 150, 84), 0, 1, 44, 0xffe2a0, 27);
      for (const z of [8, 40]) prism(m, rect(f, -152, 82, 152, 202), z, z + 4, 0x4f7fa6, null);
      flatRoof(m, f, -150, 84, 150, 200, 46, 0xe4e9e6, 0x6fa0c4);
      const k = at(f, 92, 146);
      cylinder(m, ...k, 30, 24, 48, 84, 0x3f74a8, null, 14);
      dome(m, ...k, 24, 84, 13, 0x5b8fc0, 14, 2);
      dome(m, ...k, 6, 96, 7, 0xf2d58f, 8, 2);
      const spout: Frame = { x: k[0], y: k[1], angle: f.angle };
      box(m, spout, 24, -5, 48, 5, 66, 78, 0x3f74a8, 0x5b8fc0);
      city.movers.push({ kind: "smoke", ...xy(at(spout, 48, 0)), angle: 84, color: 0xffffff, phase: 0.4 });
      shadow(ring, 52);
      label(f, -48, 142, 53, "THE BLUE KETTLE", 0xffffff, 20);
      for (const x of [-210, -205, 205]) cafeTable(...at(f, x, x === -205 ? 130 : 60), 0x4f7fa6);
      for (const x of [-180, -130, 130, 180]) parkedCar({ ...f, x: at(f, x, 262)[0], y: at(f, x, 262)[1] });
    }
    // the airport: a terminal, a tower, a plane on the apron
    {
      const f = stop({ from: "24", to: "25", f: 0.5 });
      const m = meshAt(f.x, f.y);
      reserve(f, -480, 480, 560);
      poly(rect(f, -480, -4, 480, 560), 0xc9c6bf);
      poly(rect(f, -480, 380, 480, 520), 0x8f8a93);
      for (let x = -450; x < 460; x += 60) poly(rect(f, x, 447, x + 34, 453), 0xfaf4e4);
      const ring = rect(f, -260, 60, 200, 170);
      prism(m, ring, 0, 58, 0xe8f1ea, null);
      windows(m, ring[0]!, ring[1]!, 8, 1, 40, GLASS, 34);
      flatRoof(m, f, -260, 60, 200, 170, 58, 0xe8f1ea, 0x5b7fa6);
      shadow(ring, 60);
      const tower = at(f, 270, 110);
      cylinder(m, ...tower, 17, 14, 0, 120, 0xf6efe0, null, 10);
      cylinder(m, ...tower, 30, 34, 120, 146, GLASS, 0xd9604c, 10);
      shadow(octagon(...tower, 24), 140);
      label(f, -30, 115, 60, "AIRPORT", 0xffffff, 44);
      const g: Frame = { x: at(f, -60, 290)[0], y: at(f, -60, 290)[1], angle: f.angle };
      box(m, g, -96, -13, 86, 13, 12, 38, 0xffffff, 0xf4f1e8);
      box(m, g, 86, -8, 108, 8, 14, 32, 0x9cc7cf, 0xf4f1e8);
      box(m, g, -20, -112, 22, 112, 18, 22, 0xe4e9e6, 0xffffff);
      box(m, g, -96, -40, -74, 40, 34, 38, 0xd9604c, 0xe87a66);
      box(m, g, -98, -2, -72, 2, 38, 68, 0xd9604c, 0xe87a66);
      shadow(rect(g, -96, -13, 108, 13), 30);
      shadow(rect(g, -20, -112, 22, 112), 20);
    }
    // four plainer halls, each with its own roof, front and name
    hall({ from: "15", to: "14", f: 0.5 }, "POTTERY", 0xe8a98f, 0xb9574a, 0xf2d58f);
    hall({ from: "14", to: "04", f: 0.7 }, "STABLES", 0xc99a68, 0x7b5c44, 0xf7ead0);
    hall({ from: "40", to: "50", f: 0.7 }, "GRAND HOTEL", 0xf6efe0, 0x5fa8a0, 0xf2d58f);
    hall({ from: "62", to: "63", f: 0.5 }, "CINEMA", 0xd97b66, 0x5b7fa6, 0xffe9a3);
    // the planetarium: a dark dome with a few stars
    {
      const f = stop({ from: "25", to: "15", f: 0.5 });
      const m = meshAt(f.x, f.y);
      reserve(f, -220, 220, 330);
      poly(rect(f, -220, -4, 220, 330), 0xbfd08e);
      poly(rect(f, -40, -4, 40, 100), 0xe8d6b0);
      const c = at(f, 0, 185);
      cylinder(m, ...c, 112, 112, 0, 44, 0xf3e6c8, 0xe9dfca, 18);
      dome(m, ...c, 100, 44, 84, 0x3b4a78, 18, 5);
      for (let i = 0; i < 9; i++)
        disc(m, c[0] + Math.cos(i * 2.4) * (14 + i * 7), c[1] + Math.sin(i * 2.4) * (14 + i * 7), 3, 128 - i * 5, 0xffe9a3, 5);
      shadow(octagon(...c, 112), 100);
      label(f, 0, 40, 1, "PLANETARIUM", 0x3b4a78, 28);
      for (const x of [-190, 190]) tree(...at(f, x, 46));
    }
    for (const p of FUEL_STATIONS) fuelStation(p);
    for (const p of OFFICES) office(p);
  }

  function hall(p: Place, name: string, color: number, roof: number, trim: number) {
    const f = stop(p);
    const m = meshAt(f.x, f.y);
    reserve(f, -200, 200, 300);
    poly(rect(f, -200, -4, 200, 300), 0xdccdb0);
    const ring = rect(f, -160, 60, 160, 250);
    prism(m, ring, 0, 76, color, null);
    ring.forEach((q, i) => windows(m, q, ring[(i + 1) % 4]!, 8, 2, 34, DARK_GLASS, 40));
    pitchedRoof(m, f, -160, 60, 160, 250, 76, 40, roof, color, true, 40);
    box(m, f, -52, 40, 52, 64, 34, 44, trim, shade(trim, 1.05));
    shadow(ring, 96);
    label(f, 0, 30, 1, name, 0x6b4a36, 28);
    for (const x of [-180, 180]) tree(...at(f, x, 34), 24);
  }

  /** A roof over two pumps at the curb (v2 PRD §6.4). */
  function fuelStation({ side, ...p }: Roadside) {
    const f = stop(p, side);
    const m = meshAt(f.x, f.y);
    reserve(f, -190, 190, 260);
    poly(rect(f, -190, -24, 190, 260), 0xb9b3ab);
    prism(m, rect(f, -90, 150, 120, 240), 0, 40, 0xf6efe0, null);
    windows(m, at(f, -90, 150), at(f, 120, 150), 2, 1, 38, GLASS, 34);
    flatRoof(m, f, -90, 150, 120, 240, 40, 0xf6efe0, 0xe3a73f);
    shadow(rect(f, -90, 150, 120, 240), 44);
    for (const x of [-60, 60]) {
      box(m, f, x - 9, 26, x + 9, 44, 0, 30, 0xd9604c, 0xfaf4e4);
      cylinder(m, ...at(f, x, 78), 4, 4, 0, 66, 0xe4e9e6, null, 6);
    }
    box(m, f, -130, 40, 130, 116, 66, 76, 0xe3a73f, 0xefbf55);
    shadow(rect(f, -130, 40, 130, 116), 70);
    label(f, 0, 78, 77, "FUEL", 0xffffff, 44);
  }

  /** A dispatch office with the lost-and-found box at its door (v2 PRD §6.3). */
  function office({ side, ...p }: Roadside) {
    const f = stop(p, side);
    const m = meshAt(f.x, f.y);
    reserve(f, -150, 150, 220);
    poly(rect(f, -150, -4, 150, 220), 0xcbbfae);
    prism(m, rect(f, -110, 60, 110, 180), 0, 50, 0xf7ead0, null);
    windows(m, at(f, -110, 60), at(f, 110, 60), 4, 1, 40, GLASS, 34);
    flatRoof(m, f, -110, 60, 110, 180, 50, 0xf7ead0, 0xe3a73f);
    shadow(rect(f, -110, 60, 110, 180), 54);
    label(f, 0, 120, 51, "DISPATCH", 0x4b3b33, 32);
    box(m, f, -24, 6, 24, 34, 0, 26, 0x4f7f9b, 0x5b8fc0);
    label(f, 0, 20, 27, "LOST & FOUND", 0xffffff, 9);
    parkedCar({ ...f, x: at(f, 124, 110)[0], y: at(f, 124, 110)[1] });
  }

  function blocks() {
    let sinceSign = 0;
    for (const b of BLOCKS) {
      if (b.outer || b === HARBOR) continue;
      const zone = zoneOf(b);
      const inner = ringAround(b, PAVEMENT - 3, 190);
      city.ground.unshift({ points: inner.pts.slice(0, -1).flatMap((p) => [p.x, p.y]), color: GRASS[zone] });
      const front = ringAround(b, PAVEMENT + 2, 150);
      let s = 0;
      while (s < front.length) {
        const w =
          zone === "town"
            ? 130 + rnd() * 120
            : zone === "old"
              ? 90 + rnd() * 80
              : zone === "houses"
                ? 92 + rnd() * 48
                : zone === "farm"
                  ? 110 + rnd() * 60
                  : 90;
        const p = onLoop(front, s);
        const q = onLoop(front, s + w);
        const f: Frame = { x: p.x, y: p.y, angle: Math.atan2(q.y - p.y, q.x - p.x) };
        const chord = Math.hypot(q.x - p.x, q.y - p.y);
        let used = 0;
        if (chord > w * 0.9) {
          if (zone === "town" || zone === "old") {
            const d = zone === "town" ? 150 + rnd() * 90 : 110 + rnd() * 60;
            const floors = zone === "town" ? 2 + Math.floor(rnd() * 3.4) : 1 + Math.floor(rnd() * 2);
            if (free(rect(f, 0, 0, w, d))) {
              const shop = rnd() < (zone === "town" ? 0.75 : 0.55);
              sinceSign++;
              townhouse(f, w, d, floors, shop, sinceSign % 2 === 0);
              used = w + (rnd() < 0.8 ? 1 : 34);
              // the second row, behind a yard
              const back: Frame = { ...f, x: at(f, 0, d + 90)[0], y: at(f, 0, d + 90)[1] };
              if (free(rect(back, 0, 0, w, 110))) townhouse(back, w, 110, Math.max(1, floors - 1), false, false);
              else {
                const [tx, ty] = at(f, w / 2, d + 50);
                if (offStreet(tx, ty)) tree(tx, ty);
              }
            }
          } else if (zone === "houses") {
            const g: Frame = { ...f, x: at(f, 0, 46 + rnd() * 26)[0], y: at(f, 0, 46 + rnd() * 26)[1] };
            const d = 72 + rnd() * 34;
            if (free(rect(g, 0, 0, w, d))) {
              const door = cottage(g, w, d);
              const lot = rect(f, -16, 1, w + 16, 40);
              poly(rect(f, door - 8, 0, door + 8, 60), 0xe3d5b8);
              if (free(lot)) {
                const style = rnd();
                if (style < 0.5) {
                  fence(at(f, -14, 3), at(f, door - 12, 3));
                  fence(at(f, door + 12, 3), at(f, w + 14, 3));
                } else {
                  hedge(at(f, -14, 7), at(f, door - 14, 7));
                  hedge(at(f, door + 14, 7), at(f, w + 14, 7));
                }
                for (let i = 0; i < 3; i++) bush(...at(f, 12 + rnd() * (w - 24), 24 + rnd() * 12), 8);
                if (rnd() < 0.5) parkedCar({ ...f, x: at(f, w + 24, 60)[0], y: at(f, w + 24, 60)[1] });
              }
              for (let i = 0; i < 2; i++) {
                const [tx, ty] = at(f, rnd() * w, 200 + rnd() * 110);
                if (offStreet(tx, ty)) tree(tx, ty);
              }
              if (rnd() < 0.18 && free(rect(f, 10, 180, 90, 230))) {
                poly(rect(f, 10, 180, 90, 230), 0xfaf4e4);
                poly(rect(f, 16, 186, 84, 224), 0x7fd3d6);
              }
              used = w + 44 + rnd() * 26;
            }
          } else if (zone === "park" || zone === "woods") {
            const a = at(f, 0, 9);
            const c = at(f, w, 9);
            if (free([at(f, 2, 2), at(f, w - 2, 2), at(f, w - 2, 16), at(f, 2, 16)], PAVEMENT - 6))
              hedge(a, c, zone === "park" ? 0x7a9f58 : 0x6f9853, 15);
            for (let i = 0; i < 3; i++) {
              const [tx, ty] = at(f, rnd() * w, 46 + rnd() * 330);
              if (offStreet(tx, ty) && free(octagon(tx, ty, 24))) (zone === "woods" && rnd() < 0.55 ? pine : tree)(tx, ty);
            }
            if (zone === "park" && rnd() < 0.4) {
              const p1 = at(f, w / 2, 70);
              if (free(octagon(...p1, 40))) {
                poly(octagon(...p1, 34, 12), 0xc98aa0);
                for (let i = 0; i < 9; i++)
                  dome(
                    meshAt(...p1),
                    p1[0] + Math.cos(i * 0.7) * 22,
                    p1[1] + Math.sin(i * 0.7) * 22,
                    8,
                    0,
                    9,
                    pick([0xe58fa6, 0xf2d58f, 0xd9604c, 0xffffff]),
                    5,
                    2,
                  );
              }
            }
            used = w;
          } else {
            // fields behind a wooden fence
            fence(at(f, 0, 5), at(f, w, 5), 0xc9a57b);
            const field = rect(f, 4, 20, w - 4, 330);
            if (free(field)) {
              const c = pick([0xd9c06a, 0xc7cf7c, 0xa3bf6a, 0xe0b765]);
              poly(field, c);
              for (let y = 30; y < 325; y += 16) poly(rect(f, 8, y, w - 8, y + 5), shade(c, 0.93));
              take(field);
            }
            used = w;
          }
        }
        s += used || 30;
      }
      // yards and lawns further in, as far as one can see from the street
      if (zone === "houses" || zone === "farm")
        scatter(b, zone === "farm" ? 40 : 70, 230, 390, (x, y) => (rnd() < 0.7 ? tree(x, y) : bush(x, y)));
      if (zone === "town" || zone === "old") {
        // back yards: lawns, trees, parked cars, washing
        const back = ringAround(b, 1, 160);
        for (let i = 0; i < 90; i++) {
          const p = onLoop(back, rnd() * back.length);
          const d = 190 + rnd() * 210;
          const g: Frame = { x: p.x - Math.sin(p.angle) * d, y: p.y + Math.cos(p.angle) * d, angle: p.angle };
          if (rnd() < 0.3) {
            const [w, h] = [50 + rnd() * 70, 40 + rnd() * 50];
            const lawn = rect(g, 0, 0, w, h);
            if (!free(lawn, PAVEMENT + 30)) continue;
            poly(lawn, 0xa9c47c);
            for (let k = 0; k < 3; k++) bush(...at(g, 10 + rnd() * (w - 20), 10 + rnd() * (h - 20)), 8);
            if (rnd() < 0.6) tree(...at(g, w / 2, h / 2), 24);
            take(lawn);
          } else if (rnd() < 0.45) {
            const lot = rect(g, -18, -30, 18, 30);
            if (free(lot, PAVEMENT + 20)) {
              parkedCar(g);
              take(lot);
            }
          } else if (free(octagon(g.x, g.y, 26), PAVEMENT + 26)) {
            tree(g.x, g.y, 22 + rnd() * 10);
            take(octagon(g.x, g.y, 26));
          }
        }
      }
      if (zone === "park") {
        const c = center(b);
        poly(blob(c, 250, 16), 0xe8d6b0);
        poly(blob(c, 232, 16), 0x7cc5c9);
        for (let i = 0; i < 5; i++)
          city.movers.push({
            kind: "rowboat",
            x: c[0] - 120 + i * 60,
            y: c[1] - 60 + (i % 3) * 60,
            angle: i * 1.3,
            color: AWNINGS[i]!,
            phase: i,
          });
      }
      if (zone === "woods" || zone === "park")
        scatter(b, 110, 160, 395, (x, y) => (zone === "woods" && rnd() < 0.6 ? pine(x, y) : tree(x, y)));
    }
    // the hills south of the town
    const outer = BLOCKS.find((b) => b.outer)!;
    const ring = ringAround(outer, 1, 160);
    for (let s = 0; s < ring.length; s += 42) {
      const p = onLoop(ring, s);
      const nx = -Math.sin(p.angle);
      const ny = Math.cos(p.angle);
      const side = (d: number): P2 => [p.x + nx * d, p.y + ny * d];
      if (isShore(...side(200))) continue;
      const a = side(PAVEMENT + 10);
      const q = onLoop(ring, s + 42);
      const c: P2 = [q.x - Math.sin(q.angle) * (PAVEMENT + 10), q.y + Math.cos(q.angle) * (PAVEMENT + 10)];
      hedge(a, c, 0x6f9853, 15);
      for (let i = 0; i < 2; i++) {
        const [tx, ty] = side(PAVEMENT + 50 + rnd() * 420);
        if (offStreet(tx, ty) && free(octagon(tx, ty, 24)) && !isSea(tx, ty)) (rnd() < 0.5 ? pine : tree)(tx, ty);
      }
    }
  }

  function scatter(b: Block, n: number, d0: number, d1: number, put: (x: number, y: number) => void) {
    const ring = ringAround(b, 1, 160);
    for (let i = 0; i < n; i++) {
      const p = onLoop(ring, rnd() * ring.length);
      const d = d0 + rnd() * (d1 - d0);
      const x = p.x - Math.sin(p.angle) * d;
      const y = p.y + Math.cos(p.angle) * d;
      if (offStreet(x, y) && free(octagon(x, y, 24))) put(x, y);
    }
  }

  function seafront() {
    let k = 0;
    for (let i = 0; i < SHORE.length - 1; i++) {
      const p = SHORE[i]!;
      const q = SHORE[i + 1]!;
      const a: P2 = [p.x, p.y];
      const b: P2 = [q.x, q.y];
      const blocked = !free(
        [
          [p.x + p.nx * 12, p.y + p.ny * 12],
          [q.x + q.nx * 12, q.y + q.ny * 12],
          [q.x + q.nx * 20, q.y + q.ny * 20],
        ],
        60,
      );
      if (!blocked) railing(a, b);
      k++;
      const out = (d: number, along = 0): P2 => [p.x + p.nx * d - p.ny * along, p.y + p.ny * d + p.nx * along];
      if (p.rocky) {
        for (let r = 0; r < 3; r++) {
          const [x, y] = out(16 + rnd() * (p.beach + 14), (rnd() - 0.5) * 40);
          if (free(octagon(x, y, 10), PAVEMENT + 4))
            dome(meshAt(x, y), x, y, 9 + rnd() * 12, 0, 8 + rnd() * 9, pick([0xa99a88, 0x9a8c7d, 0xb9a998]), 6, 2, rnd() * 6);
        }
      } else if (!blocked) {
        if (k % 5 === 0) palm(...out(26));
        if (k % 7 === 3) {
          const [x, y] = out(60 + rnd() * 50, (rnd() - 0.5) * 30);
          const c = pick(AWNINGS);
          parasol(x, y, c, 22);
          const t = rnd() * 6;
          poly(rect({ x, y, angle: t }, 16, -10, 58, 8), pick(AWNINGS), { color: 0xfaf4e4, width: 2, closed: true });
          city.movers.push({
            kind: "sitter",
            x: x + Math.cos(t) * 34,
            y: y + Math.sin(t) * 34,
            angle: t,
            color: Math.floor(rnd() * 12),
            phase: rnd() * 6,
          });
        }
        if (k % 11 === 5) {
          const [x, y] = out(p.beach + 50 + rnd() * 60);
          city.movers.push({ kind: "swimmer", x, y, angle: rnd() * 6, color: k % 5, phase: rnd() * 6 });
        }
        if (k % 37 === 9) city.movers.push({ kind: "kite", ...xy(out(70)), angle: 0, color: pick(AWNINGS), phase: rnd() * 6 });
      }
      if (k % 23 === 11) {
        const [x, y] = out(p.beach + 330 + rnd() * 160);
        city.movers.push({
          kind: rnd() < 0.6 ? "sailboat" : "boat",
          x,
          y,
          angle: Math.atan2(p.nx, -p.ny) + (rnd() - 0.5),
          color: pick(AWNINGS),
          phase: rnd() * 6,
        });
      }
    }
    // the harbor: bollards, moored boats, two cranes
    const quay = ringAround(HARBOR, PAVEMENT + 12, 250);
    for (let s = 0; s < quay.length; s += 44) {
      const p = onLoop(quay, s);
      const n: P2 = [-Math.sin(p.angle), Math.cos(p.angle)];
      const m = meshAt(p.x, p.y);
      const spot = octagon(p.x + n[0] * 10, p.y + n[1] * 10, 8);
      if (!free(spot, 60)) continue;
      cylinder(m, p.x, p.y, 4, 5, 0, 12, 0x56606a, 0x7a858d, 6);
      if (Math.floor(s / 44) % 3 === 1 && rnd() < 0.62) {
        const out = 62 + rnd() * 70;
        const x = p.x + n[0] * out;
        const y = p.y + n[1] * out;
        if (inHarbor(x, y) && free(octagon(x, y, 40)))
          city.movers.push({
            kind: rnd() < 0.55 ? "boat" : "sailboat",
            x,
            y,
            angle: p.angle + (rnd() < 0.5 ? 0 : Math.PI),
            color: pick(AWNINGS),
            phase: rnd() * 6,
          });
      }
      if (Math.floor(s / 44) % 9 === 4) {
        const f: Frame = { x: p.x, y: p.y, angle: p.angle };
        for (let i = 0; i < 3; i++) box(m, f, 14 + i * 20, -9, 31 + i * 20, 7, 0, 14, pick([0xb98658, 0xc99a68]), 0xd8ad78);
      }
    }
    for (const g of [0.34, 0.45]) {
      const p = onLoop(quay, quay.length * g);
      const f: Frame = { x: p.x - Math.sin(p.angle) * 6, y: p.y + Math.cos(p.angle) * 6, angle: p.angle };
      const m = meshAt(f.x, f.y);
      if (!free(octagon(f.x, f.y, 30), 60)) continue;
      for (const [x, y] of [
        [-26, -12],
        [26, -12],
        [-26, 18],
        [26, 18],
      ] as const)
        box(m, f, x - 3, y - 3, x + 3, y + 3, 0, 66, 0xe3a73f, 0xe3a73f);
      box(m, f, -34, -18, 34, 24, 66, 92, 0xe3a73f, 0xefbf55);
      box(m, f, -6, 24, 6, 190, 88, 96, 0xe3a73f, 0xefbf55);
      box(m, f, -2, 168, 2, 172, 30, 88, 0x56606a, 0x56606a);
      shadow(rect(f, -34, -18, 34, 24), 90);
    }
    for (let i = 0; i < 7; i++) {
      // buoys and boats out in the basin
      const c = center(HARBOR);
      const x = c[0] - 1200 + i * 400;
      const y = c[1] + Math.sin(i * 2.1) * 260;
      city.movers.push({ kind: i % 3 === 1 ? "boat" : "sailboat", x, y, angle: i * 1.1, color: AWNINGS[i % 6]!, phase: i });
    }
  }

  function railing(a: P2, b: P2) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const f: Frame = { x: a[0], y: a[1], angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
    const m = meshAt(a[0], a[1]);
    box(m, f, 0, -1.4, l + 1, 1.4, 14, 17, 0xfaf4e4, 0xffffff);
    box(m, f, -2.4, -2.4, 2.4, 2.4, 0, 19, 0xfaf4e4, 0xffffff);
    if (l > 34) box(m, f, l / 2 - 2, -2, l / 2 + 2, 2, 0, 18, 0xfaf4e4, 0xffffff);
  }

  function streetFurniture() {
    for (const l of LAMPS) lamp(l.x, l.y, l.toward);
    // bollards around the corners, planters across the pavements: solid, see `pavement.ts`
    POSTS.forEach((p, i) => {
      const m = meshAt(p.x, p.y);
      if (p.kind === "bollard") {
        cylinder(m, p.x, p.y, BOLLARD_R, BOLLARD_R * 0.86, 0, 15, 0x4b5560, null, 7);
        cylinder(m, p.x, p.y, BOLLARD_R * 0.95, BOLLARD_R * 0.7, 15, 20, 0xfffaf0, 0xfffaf0, 7);
        return;
      }
      const f: Frame = { x: p.x, y: p.y, angle: p.angle };
      const half = PLANTER_STEP + PLANTER_R - 1;
      box(m, f, -half, -PLANTER_R + 1, half, PLANTER_R - 1, 0, 15, 0xb7694a, 0x8a4f38);
      shadow(rect(f, -half, -PLANTER_R, half, PLANTER_R), 22);
      for (const k of [-1, 0, 1]) {
        const [x, y] = at(f, k * PLANTER_STEP, 0);
        dome(m, x, y, 9.5, 14, 12, GREENS[(i + k + 1) % GREENS.length]!, 6, 2, i + k);
        const [bx, by] = at(f, k * PLANTER_STEP + 3, k * 3);
        dome(m, bx, by, 3, 24, 3, [0xf6c544, 0xe5796b, 0xfffaf0][(i + k + 1) % 3]!, 5, 1, 0);
      }
    });
    for (const e of EDGES.values()) {
      for (let s = 210, i = 0; s < e.length - 200; s += 230, i++) {
        const side = i % 2 ? 1 : -1;
        const p = placeAt({ from: e.a, to: e.b, f: s / e.length });
        const n = { x: -Math.sin(p.angle) * side, y: Math.cos(p.angle) * side };
        // a tree in the pavement, between two lamps
        const q = placeAt({ from: e.a, to: e.b, f: Math.min(0.94, (s + 115) / e.length) });
        const tx = q.x - Math.sin(q.angle) * 121 * side;
        const ty = q.y + Math.cos(q.angle) * 121 * side;
        if (
          e.length - s > 330 &&
          !SEA_EDGES.has(e.id) &&
          free(octagon(tx - Math.sin(q.angle) * 14 * side, ty + Math.cos(q.angle) * 14 * side, 11), 118)
        ) {
          poly(octagon(tx, ty, 11), 0xb9a182);
          tree(tx, ty, 17 + rnd() * 5);
        }
        if (i % 3 === 1)
          bench({ x: p.x + Math.cos(p.angle) * 70 - n.x * -120, y: p.y + Math.sin(p.angle) * 70 + n.y * 120, angle: p.angle });
      }
    }
  }

  function offStreet(x: number, y: number) {
    const r = nearestRoad(x, y);
    return !r || r.d > PAVEMENT + 26;
  }
  function isShore(x: number, y: number) {
    const r = nearestRoad(x, y);
    return !!r && SHORE.some((p) => Math.abs(p.x - x) < 160 && Math.abs(p.y - y) < 160);
  }
}

export const isKnownEdge = (a: NodeId, b: NodeId) => EDGES.has(edgeId(a, b));

const xy = (p: P2) => ({ x: p[0], y: p[1] });

export function octagon(x: number, y: number, r: number, n = 8): P2[] {
  return Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * 6.2832) * r, y + Math.sin((i / n) * 6.2832) * r] as const);
}

function blob(c: P2, r: number, n: number): P2[] {
  return Array.from({ length: n * 2 }, (_, i) => {
    const a = (i / (n * 2)) * 6.2832;
    const k = r * (1 + 0.09 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 5));
    return [c[0] + Math.cos(a) * k, c[1] + Math.sin(a) * k] as const;
  });
}

function center(b: Block): P2 {
  const r = ringAround(b, 10, 160).pts;
  return [r.reduce((s, p) => s + p.x, 0) / r.length, r.reduce((s, p) => s + p.y, 0) / r.length];
}

/** Do two convex rings overlap (separating axes)? */
function overlap(a: readonly P2[], b: readonly P2[]): boolean {
  for (const ring of [a, b])
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i]!;
      const q = ring[(i + 1) % ring.length]!;
      const nx = q[1] - p[1];
      const ny = p[0] - q[0];
      let a0 = Infinity,
        a1 = -Infinity,
        b0 = Infinity,
        b1 = -Infinity;
      for (const v of a) {
        const d = v[0] * nx + v[1] * ny;
        a0 = Math.min(a0, d);
        a1 = Math.max(a1, d);
      }
      for (const v of b) {
        const d = v[0] * nx + v[1] * ny;
        b0 = Math.min(b0, d);
        b1 = Math.max(b1, d);
      }
      if (a1 <= b0 || b1 <= a0) return false;
    }
  return true;
}

export { mix, wall };
