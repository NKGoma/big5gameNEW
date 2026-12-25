/**
 * Low solids with height for the city (buildings, trees, lamps, boats): plain triangles with a color
 * per corner. The renderer looks at them from a camera high above, so walls lean outwards and the
 * roofs move over the streets as the cab drives by. Units are the map's; z is the height.
 */
export interface MeshData {
  positions: number[];
  colors: number[];
  index: number[];
}
export const newMesh = (): MeshData => ({ positions: [], colors: [], index: [] });

export type P2 = readonly [number, number];
type P3 = readonly [number, number, number];

/** The sun stands in the north-west; shadows fall to the south-east. */
const SUN = { x: -0.62, y: -0.78 };

export function shade(color: number, f: number): number {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return (c((color >> 16) & 255) << 16) | (c((color >> 8) & 255) << 8) | c(color & 255);
}
export function mix(a: number, b: number, t: number): number {
  const m = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}

function vertex(m: MeshData, p: P3, color: number): number {
  m.positions.push(p[0], p[1], p[2]);
  m.colors.push((color >> 16) & 255, (color >> 8) & 255, color & 255, 255);
  return m.positions.length / 3 - 1;
}

export function face(m: MeshData, pts: readonly P3[], color: number): void {
  const i0 = pts.map((p) => vertex(m, p, color))[0]!;
  for (let i = 1; i < pts.length - 1; i++) m.index.push(i0, i0 + i, i0 + i + 1);
}

/** Light on a wall facing (nx, ny). */
const lit = (nx: number, ny: number) => 0.8 + 0.2 * (nx * SUN.x + ny * SUN.y);

export function wall(m: MeshData, a: P2, b: P2, z0: number, z1: number, color: number): void {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const k = lit((b[1] - a[1]) / l, -(b[0] - a[0]) / l);
  const top = shade(color, k);
  const foot = shade(color, k * 0.82);
  const i = vertex(m, [a[0], a[1], z0], foot);
  vertex(m, [b[0], b[1], z0], foot);
  vertex(m, [b[0], b[1], z1], top);
  vertex(m, [a[0], a[1], z1], top);
  m.index.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

/** A frame on the ground: x along the front, y away from the street. */
export interface Frame {
  x: number;
  y: number;
  angle: number;
}
export const at = (f: Frame, x: number, y: number): P2 => [
  f.x + Math.cos(f.angle) * x - Math.sin(f.angle) * y,
  f.y + Math.sin(f.angle) * x + Math.cos(f.angle) * y,
];

/** Corners of a rectangle, clockwise on the screen (walls face outwards). */
export function rect(f: Frame, x0: number, y0: number, x1: number, y1: number): P2[] {
  return [at(f, x0, y0), at(f, x1, y0), at(f, x1, y1), at(f, x0, y1)];
}

export function prism(m: MeshData, ring: readonly P2[], z0: number, z1: number, wallColor: number, top: number | null): void {
  ring.forEach((p, i) => wall(m, p, ring[(i + 1) % ring.length]!, z0, z1, wallColor));
  if (top !== null)
    face(
      m,
      ring.map((p) => [p[0], p[1], z1] as const),
      top,
    );
}

export function box(
  m: MeshData,
  f: Frame,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  z0: number,
  z1: number,
  wallColor: number,
  top: number,
) {
  prism(m, rect(f, x0, y0, x1, y1), z0, z1, wallColor, top);
}

/** A flat roof with a low parapet around it. */
export function flatRoof(
  m: MeshData,
  f: Frame,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  z: number,
  wallColor: number,
  roof: number,
) {
  const h = 6;
  const b = 7;
  prism(m, rect(f, x0, y0, x1, y1), z, z + h, wallColor, null);
  const o = rect(f, x0, y0, x1, y1);
  const n = rect(f, x0 + b, y0 + b, x1 - b, y1 - b);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    face(
      m,
      [
        [...o[i]!, z + h],
        [...o[j]!, z + h],
        [...n[j]!, z + h],
        [...n[i]!, z + h],
      ],
      shade(wallColor, 1.06),
    );
    wall(m, n[j]!, n[i]!, z, z + h, wallColor);
  }
  face(
    m,
    n.map((p) => [p[0], p[1], z] as const),
    roof,
  );
}

/** A pitched roof; `hip` pulls the ridge's ends in. The ridge runs along the front (or away from it). */
export function pitchedRoof(
  m: MeshData,
  f: Frame,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  z: number,
  rise: number,
  color: number,
  wallColor: number,
  along: boolean,
  hip = 0,
) {
  const e = 7; // eaves
  const [a, b, c, d] = rect(f, x0 - e, y0 - e, x1 + e, y1 + e) as [P2, P2, P2, P2];
  const zr = z + rise;
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  const [r0, r1] = along
    ? [at(f, x0 - e + hip, my), at(f, x1 + e - hip, my)]
    : [at(f, mx, y0 - e + hip), at(f, mx, y1 + e - hip)];
  const plane = (pts: P3[], n: P2) => {
    const v = at({ x: 0, y: 0, angle: f.angle }, n[0], n[1]);
    face(m, pts, shade(color, 0.9 + 0.17 * (v[0] * SUN.x + v[1] * SUN.y)));
  };
  const g = (p: P2, h: number): P3 => [p[0], p[1], h];
  /** Rows of tiles on a plane from its eaves (p, q) to its ridge (r1 over q, r0 over p). */
  const tiles = (p: P2, q: P2, n: P2) => {
    const v = at({ x: 0, y: 0, angle: f.angle }, n[0], n[1]);
    const c = shade(color, (0.9 + 0.17 * (v[0] * SUN.x + v[1] * SUN.y)) * 0.92);
    const rows = Math.max(3, Math.round(Math.hypot(along ? y1 - y0 : x1 - x0) / 30));
    for (let i = 1; i < rows; i++) {
      const row = (k: number): [P3, P3] => [
        [p[0] + (r0[0] - p[0]) * k, p[1] + (r0[1] - p[1]) * k, z + rise * k + 0.5],
        [q[0] + (r1[0] - q[0]) * k, q[1] + (r1[1] - q[1]) * k, z + rise * k + 0.5],
      ];
      const [a0, b0] = row(i / rows);
      const [a1, b1] = row(i / rows + 0.055);
      face(m, [a0, b0, b1, a1], c);
    }
  };
  const end = (pts: P3[], n: P2) => {
    if (hip > 0) plane(pts, n);
    else face(m, pts, shade(wallColor, 0.95));
  };
  if (along) {
    plane([g(a, z), g(b, z), g(r1, zr), g(r0, zr)], [0, -1]);
    plane([g(c, z), g(d, z), g(r0, zr), g(r1, zr)], [0, 1]);
    tiles(a, b, [0, -1]);
    tiles(d, c, [0, 1]);
    end([g(b, z), g(c, z), g(r1, zr)], [1, 0]);
    end([g(d, z), g(a, z), g(r0, zr)], [-1, 0]);
  } else {
    plane([g(b, z), g(c, z), g(r1, zr), g(r0, zr)], [1, 0]);
    plane([g(d, z), g(a, z), g(r0, zr), g(r1, zr)], [-1, 0]);
    tiles(b, c, [1, 0]);
    tiles(a, d, [-1, 0]);
    end([g(a, z), g(b, z), g(r0, zr)], [0, -1]);
    end([g(c, z), g(d, z), g(r1, zr)], [0, 1]);
  }
  // the ridge catches the light
  const rl = Math.hypot(r1[0] - r0[0], r1[1] - r0[1]) || 1;
  const nx = (-(r1[1] - r0[1]) / rl) * 2;
  const ny = ((r1[0] - r0[0]) / rl) * 2;
  face(
    m,
    [
      [r0[0] - nx, r0[1] - ny, zr + 0.6],
      [r1[0] - nx, r1[1] - ny, zr + 0.6],
      [r1[0] + nx, r1[1] + ny, zr + 0.6],
      [r0[0] + nx, r0[1] + ny, zr + 0.6],
    ],
    shade(color, 1.18),
  );
}

/** Windows on the wall from a to b: rows by floor, a door-high gap at the foot when `ground` is false. */
export function windows(m: MeshData, a: P2, b: P2, z0: number, floors: number, floorH: number, color: number, spacing = 34) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.floor((l - 16) / spacing);
  if (n < 1) return;
  const ux = (b[0] - a[0]) / l;
  const uy = (b[1] - a[1]) / l;
  const ox = uy * 0.8;
  const oy = -ux * 0.8;
  const k = lit(uy, -ux);
  const c = shade(color, 0.72 + 0.35 * k);
  const pad = (l - (n - 1) * spacing) / 2;
  for (let r = 0; r < floors; r++)
    for (let i = 0; i < n; i++) {
      const s = pad + i * spacing;
      const z = z0 + r * floorH + floorH * 0.32;
      const p = (d: number, h: number): P3 => [a[0] + ux * (s + d) + ox, a[1] + uy * (s + d) + oy, h];
      face(m, [p(-7, z), p(7, z), p(7, z + floorH * 0.5), p(-7, z + floorH * 0.5)], c);
    }
}

export function disc(m: MeshData, x: number, y: number, r: number, z: number, color: number, n = 10) {
  face(
    m,
    Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * 6.2832) * r, y + Math.sin((i / n) * 6.2832) * r, z] as const),
    color,
  );
}

export function cylinder(
  m: MeshData,
  x: number,
  y: number,
  r0: number,
  r1: number,
  z0: number,
  z1: number,
  color: number,
  top: number | null,
  n = 10,
) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832;
    const b = ((i + 1) / n) * 6.2832;
    const c = shade(color, lit(Math.cos((a + b) / 2), Math.sin((a + b) / 2)));
    face(
      m,
      [
        [x + Math.cos(a) * r0, y + Math.sin(a) * r0, z0],
        [x + Math.cos(b) * r0, y + Math.sin(b) * r0, z0],
        [x + Math.cos(b) * r1, y + Math.sin(b) * r1, z1],
        [x + Math.cos(a) * r1, y + Math.sin(a) * r1, z1],
      ],
      c,
    );
  }
  if (top !== null) disc(m, x, y, r1, z1, top, n);
}

/** A round crown or dome: rings of facets, lighter towards the sun. */
export function dome(
  m: MeshData,
  x: number,
  y: number,
  r: number,
  z0: number,
  h: number,
  color: number,
  n = 8,
  rings = 3,
  turn = 0,
) {
  for (let k = 0; k < rings; k++) {
    const a0 = (k / rings) * (Math.PI / 2);
    const a1 = ((k + 1) / rings) * (Math.PI / 2);
    const r0 = r * Math.cos(a0);
    const r1 = r * Math.cos(a1);
    const h0 = z0 + h * Math.sin(a0);
    const h1 = z0 + h * Math.sin(a1);
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * 6.2832;
      const b = turn + ((i + 1) / n) * 6.2832;
      const m0 = (a + b) / 2;
      const light = 0.86 + 0.1 * (k / rings) + 0.2 * Math.cos((a0 + a1) / 2) * (Math.cos(m0) * SUN.x + Math.sin(m0) * SUN.y);
      const p = (q: number, rr: number, hh: number): P3 => [x + Math.cos(q) * rr, y + Math.sin(q) * rr, hh];
      const pts =
        k === rings - 1
          ? [p(a, r0, h0), p(b, r0, h0), [x, y, h1] as P3]
          : [p(a, r0, h0), p(b, r0, h0), p(b, r1, h1), p(a, r1, h1)];
      face(m, pts, shade(color, light));
    }
  }
}

/** The shadow of something `h` high standing on `ring`: its outline swept to the south-east. */
export function castShadow(ring: readonly P2[], h: number): P2[] {
  const dx = -SUN.x * h * 0.62;
  const dy = -SUN.y * h * 0.62;
  return hull([...ring, ...ring.map(([x, y]) => [x + dx, y + dy] as const)]);
}

function hull(points: P2[]): P2[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: P2[]) => {
    const out: P2[] = [];
    for (const q of list) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, q) <= 0) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half(p.reverse())];
}
