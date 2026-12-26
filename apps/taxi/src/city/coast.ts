import { BLOCKS, PAVEMENT, ringAround, nearestRoad } from "./geometry.ts";
import { SEA_EDGES, type Pt } from "./plan.ts";

/** The land and the water: where the beaches, the quays and the harbor basin are. */
export const HARBOR = BLOCKS.find((b) => b.nodes.includes("20") && !b.outer)!;
const OUTER = BLOCKS.find((b) => b.outer)!;

const wobble = (p: Pt) => 0.5 + 0.25 * Math.sin(p.x / 210 + p.y / 170) + 0.25 * Math.sin(p.x / 97 - p.y / 143 + 1.3);
/** Rocks instead of sand along the harbor mouth. */
const ROCKY = new Set(["20-30", "10-20", "10-11"]);

interface Shore {
  x: number;
  y: number;
  nx: number;
  ny: number;
  beach: number;
  rocky: boolean;
}

/** Points along the sea front (east to north to west), on the outer edge of the pavement. */
export const SHORE: readonly Shore[] = (() => {
  const ring = ringAround(OUTER, PAVEMENT + 4, 230);
  const pts = ring.pts.slice(0, -1);
  const raw = pts.map((p, i) => {
    const a = pts[(i - 1 + pts.length) % pts.length]!;
    const b = pts[(i + 1) % pts.length]!;
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const road = nearestRoad(p.x, p.y)!;
    const rocky = ROCKY.has(road.edge.id);
    return {
      x: p.x,
      y: p.y,
      nx: -(b.y - a.y) / l,
      ny: (b.x - a.x) / l,
      sea: SEA_EDGES.has(road.edge.id),
      rocky,
      beach: rocky ? 30 + 34 * wobble(p) : 120 + 130 * wobble(p),
    };
  });
  // start where the sea begins, so that the shore is one run
  // (a crossing's side street can be nearest for a point or two: look a little further back)
  const first = raw.findIndex((p, i) => p.sea && [1, 2, 3, 4, 5, 6].every((k) => !raw[(i - k + raw.length) % raw.length]!.sea));
  const run = [...raw.slice(first), ...raw.slice(0, first)];
  const last = run.map((p) => p.sea).lastIndexOf(true);
  const kept = run.slice(0, last + 1);
  // the beach widens and narrows gently
  return kept.map((p, i) => {
    let sum = 0;
    let n = 0;
    for (let k = Math.max(0, i - 4); k <= Math.min(kept.length - 1, i + 4); k++) {
      sum += kept[k]!.beach;
      n++;
    }
    return { ...p, beach: sum / n };
  });
})();

/** The land's outline, `more` further out into the sea. */
export function landOutline(more = 0): number[] {
  const out: number[] = [];
  const first = SHORE[0]!;
  const last = SHORE[SHORE.length - 1]!;
  const far = 3200;
  out.push(first.x + first.nx * 200 + 900 + more, first.y + far + 6000, first.x + first.nx * 200 + 330 + more, first.y + 900);
  for (const p of SHORE) out.push(p.x + p.nx * (p.beach + more), p.y + p.ny * (p.beach + more));
  out.push(last.x - 460 - more, last.y + 800, last.x - 700 - more, last.y + far);
  return out;
}

/** The basin's edge (the top of the quay wall is a little wider). */
export const HARBOR_RING: number[] = ringAround(HARBOR, PAVEMENT + 26, 260)
  .pts.slice(0, -1)
  .flatMap((p) => [p.x, p.y]);

function inside(poly: readonly number[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const yi = poly[i + 1]!;
    const yj = poly[j + 1]!;
    if (yi > y !== yj > y && x < ((poly[j]! - poly[i]!) * (y - yi)) / (yj - yi) + poly[i]!) hit = !hit;
  }
  return hit;
}

const LAND = landOutline(0);
export const inHarbor = (x: number, y: number) => inside(HARBOR_RING, x, y);
export const isSea = (x: number, y: number) => inHarbor(x, y) || !inside(LAND, x, y);
