/**
 * The street map (first shift PRD §2, §4.3). A bent grid: every crossing is named by its column and
 * row ("31"), every street between two crossings is an edge. Both routes of a fare always run
 * towards the destination (no shortcut), and the itinerary below was searched for so that
 * - the known route only uses streets that every player has driven by then, whatever they chose;
 * - the other route has exactly one street nobody has driven yet, offered on that fare only;
 * - the two lengths match (tested: ±5%) and the sea is on the not-yet-driven route on 4 of 7 fares.
 * Pure data and geometry: the same city for every player.
 */
export interface Pt {
  x: number;
  y: number;
}

const COLS = [0, 1900, 3900, 5800, 7800, 9700, 11600];
const ROWS = [0, 1600, 3200, 4900, 6500, 8100];

/** Bends the grid, so that streets curve and no two corners are alike. */
export function bend(p: Pt): Pt {
  return {
    x: p.x + 230 * Math.sin(p.y / 1180 + 0.7) + 70 * Math.sin(p.x / 830 + 1),
    y: p.y + 210 * Math.sin(p.x / 1290 + 0.4) + 60 * Math.sin(p.y / 760 + 2),
  };
}

export type NodeId = string;
export const gridPoint = (n: NodeId): Pt => ({ x: COLS[Number(n[0])]!, y: ROWS[Number(n[1])]! });
export const nodePoint = (n: NodeId): Pt => bend(gridPoint(n));

export interface Street {
  id: string;
  name: string;
  nodes: NodeId[];
}

/** Street names (TO VERIFY): none says anything about the way being known or not. */
export const STREETS: readonly Street[] = [
  { id: "harbor", name: "Harbor Road", nodes: ["11", "21", "31", "41", "51", "61"] },
  { id: "mill", name: "Mill Road", nodes: ["11", "12", "13", "14", "15"] },
  { id: "station", name: "Station Road", nodes: ["50", "51", "52"] },
  { id: "parade", name: "North Parade", nodes: ["30", "40", "50", "60"] },
  { id: "pier", name: "Pier Street", nodes: ["40", "41"] },
  { id: "market", name: "Market Street", nodes: ["52", "42", "32"] },
  { id: "chapel", name: "Chapel Street", nodes: ["30", "31", "32", "33"] },
  { id: "school", name: "School Lane", nodes: ["13", "23", "33"] },
  { id: "bridge", name: "Bridge Street", nodes: ["23", "22", "21"] },
  { id: "camp", name: "Camp Road", nodes: ["13", "03", "04", "05", "15"] },
  { id: "beacon", name: "Beacon Road", nodes: ["61", "60"] },
  { id: "lantern", name: "Lantern Lane", nodes: ["32", "22", "12"] },
  { id: "orchard", name: "Orchard Road", nodes: ["15", "25", "35", "45", "44", "43", "42", "41"] },
  { id: "breakwater", name: "Breakwater Road", nodes: ["30", "20", "10", "11"] },
  { id: "cliff", name: "Cliff Road", nodes: ["52", "62", "61"] },
  { id: "garden", name: "Garden Street", nodes: ["52", "53", "43", "33"] },
  { id: "weaver", name: "Weaver Street", nodes: ["23", "24", "14"] },
  { id: "dune", name: "Dune Road", nodes: ["03", "02", "01", "11"] },
];

export const edgeId = (a: NodeId, b: NodeId): string => (a < b ? `${a}-${b}` : `${b}-${a}`);

export interface Edge {
  id: string;
  a: NodeId;
  b: NodeId;
  street: Street;
  /** Center line from a to b. */
  pts: Pt[];
  /** Length up to each point. */
  cum: number[];
  length: number;
}

const STEP = 48;
export const dist = (p: Pt, q: Pt) => Math.hypot(p.x - q.x, p.y - q.y);

export function cumulative(pts: readonly Pt[]): number[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + dist(pts[i - 1]!, pts[i]!));
  return cum;
}

function makeEdge(a: NodeId, b: NodeId, street: Street): Edge {
  if (a > b) [a, b] = [b, a];
  const p = gridPoint(a);
  const q = gridPoint(b);
  const n = Math.max(2, Math.round(dist(p, q) / STEP));
  const pts = Array.from({ length: n + 1 }, (_, i) => bend({ x: p.x + ((q.x - p.x) * i) / n, y: p.y + ((q.y - p.y) * i) / n }));
  const cum = cumulative(pts);
  return { id: edgeId(a, b), a, b, street, pts, cum, length: cum[cum.length - 1]! };
}

export const EDGES: ReadonlyMap<string, Edge> = new Map(
  STREETS.flatMap((s) =>
    s.nodes.slice(1).map((b, i) => {
      const e = makeEdge(s.nodes[i]!, b, s);
      return [e.id, e] as const;
    }),
  ),
);

export function edge(a: NodeId, b: NodeId): Edge {
  const e = EDGES.get(edgeId(a, b));
  if (!e) throw new Error(`no street between ${a} and ${b}`);
  return e;
}

export const NODES: readonly NodeId[] = [...new Set([...EDGES.values()].flatMap((e) => [e.a, e.b]))].sort();

/** The crossings next to each crossing. */
export const NEIGHBORS: ReadonlyMap<NodeId, NodeId[]> = new Map(
  NODES.map((n) => [n, [...EDGES.values()].flatMap((e) => (e.a === n ? [e.b] : e.b === n ? [e.a] : []))]),
);

/** The harbor basin's streets and the sea front: where the player drives along the water. */
export const SEA_EDGES: ReadonlySet<string> = new Set(
  [
    ["11", "21"],
    ["21", "31"],
    ["31", "30"],
    ["30", "20"],
    ["20", "10"],
    ["10", "11"], // the harbor
    ["30", "40"],
    ["40", "50"],
    ["50", "60"], // north
    ["60", "61"],
    ["61", "62"], // east
    ["01", "02"],
    ["02", "03"],
    ["03", "04"],
    ["04", "05"],
    ["01", "11"], // west
  ].map(([a, b]) => edgeId(a!, b!)),
);

/** A place at the curb: `f` of the way along the edge from `from` to `to`. */
export interface Place {
  from: NodeId;
  to: NodeId;
  f: number;
}

export interface FarePlan {
  fare: number;
  /** Crossings passed on the way to the pickup, after the end of the edge where the last stop was. */
  approach: NodeId[];
  pickup: Place;
  /** Crossings of both routes, from the fork to the last one before the destination. */
  known: NodeId[];
  other: NodeId[] | null;
  /** The not-yet-driven street of `other`: from its crossing i to j. */
  street: { id: string; from: number; to: number } | null;
  destination: Place;
  /** After the drop-off: the way to the diner. */
  toDiner: NodeId[] | null;
}

export const START: Place = { from: "15", to: "14", f: 0.12 };
export const DINER: Place = { from: "31", to: "41", f: 0.5 };

export const FARES: readonly FarePlan[] = [
  {
    fare: 1,
    approach: [],
    pickup: { from: "15", to: "14", f: 0.55 },
    known: ["14", "13", "12", "11", "21", "31", "41", "51"],
    other: null,
    street: null,
    destination: { from: "51", to: "52", f: 0.5 },
    toDiner: ["52", "42", "32", "31"],
  },
  {
    fare: 2,
    approach: ["41", "40", "50"],
    pickup: { from: "50", to: "51", f: 0.4 },
    known: ["51", "41", "31", "21", "11", "12"],
    other: ["51", "52", "42", "32", "22", "12"],
    street: { id: "lantern", from: 3, to: 5 },
    destination: { from: "12", to: "13", f: 0.5 },
    toDiner: null,
  },
  {
    fare: 3,
    approach: ["13", "03", "04", "05"],
    pickup: { from: "05", to: "15", f: 0.5 },
    known: ["15", "14", "13", "12", "11", "21", "31", "41"],
    other: ["15", "25", "35", "45", "44", "43", "42", "41"],
    street: { id: "orchard", from: 0, to: 7 },
    destination: { from: "41", to: "40", f: 0.5 },
    toDiner: ["40", "30", "31"],
  },
  {
    fare: 4,
    approach: ["41", "51", "61", "60"],
    pickup: { from: "60", to: "50", f: 0.35 },
    known: ["50", "51", "41", "31", "21", "11"],
    other: ["50", "40", "30", "20", "10", "11"],
    street: { id: "breakwater", from: 2, to: 5 },
    destination: { from: "11", to: "12", f: 0.5 },
    toDiner: null,
  },
  {
    fare: 5,
    approach: ["12", "13", "23", "33"],
    pickup: { from: "33", to: "32", f: 0.45 },
    known: ["32", "31", "41", "51", "61"],
    other: ["32", "42", "52", "62", "61"],
    street: { id: "cliff", from: 2, to: 4 },
    destination: { from: "61", to: "60", f: 0.5 },
    toDiner: null,
  },
  {
    fare: 6,
    approach: ["60"],
    pickup: { from: "60", to: "50", f: 0.6 },
    known: ["50", "40", "30", "31", "32", "33"],
    other: ["50", "51", "52", "53", "43", "33"],
    street: { id: "garden", from: 2, to: 5 },
    destination: { from: "33", to: "23", f: 0.5 },
    toDiner: ["23", "22", "21", "31"],
  },
  {
    fare: 7,
    approach: ["41", "40", "30"],
    pickup: { from: "30", to: "31", f: 0.45 },
    known: ["31", "32", "33", "23", "13", "14"],
    other: ["31", "21", "22", "23", "24", "14"],
    street: { id: "weaver", from: 3, to: 5 },
    destination: { from: "14", to: "15", f: 0.45 },
    toDiner: null,
  },
  {
    fare: 8,
    approach: ["15", "05", "04"],
    pickup: { from: "04", to: "03", f: 0.5 },
    known: ["03", "13", "23", "22", "21"],
    other: ["03", "02", "01", "11", "21"],
    street: { id: "dune", from: 0, to: 3 },
    destination: { from: "21", to: "31", f: 0.45 },
    toDiner: ["31"],
  },
];

export const farePlan = (fare: number): FarePlan => FARES[fare - 1]!;

/** Center-line points from a crossing to the next. */
function walk(a: NodeId, b: NodeId): Pt[] {
  const e = edge(a, b);
  return e.a === a ? e.pts : [...e.pts].reverse();
}

export function pointAt(
  pts: readonly Pt[],
  cum: readonly number[],
  s: number,
): { x: number; y: number; angle: number; i: number } {
  const total = cum[cum.length - 1]!;
  const t = Math.min(total, Math.max(0, s));
  let lo = 0;
  let hi = cum.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (cum[m]! <= t) lo = m;
    else hi = m;
  }
  const p = pts[lo]!;
  const q = pts[hi]!;
  const d = cum[hi]! - cum[lo]! || 1;
  const f = (t - cum[lo]!) / d;
  return { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f, angle: Math.atan2(q.y - p.y, q.x - p.x), i: lo };
}

export function placeAt(p: Place): { x: number; y: number; angle: number } {
  const pts = walk(p.from, p.to);
  const cum = cumulative(pts);
  return pointAt(pts, cum, p.f * cum[cum.length - 1]!);
}

/** Points along a street from a place to the crossing ahead of it, or from the one behind up to it. */
export function placeToNode(p: Place): Pt[] {
  const pts = walk(p.from, p.to);
  const cum = cumulative(pts);
  const s = p.f * cum[cum.length - 1]!;
  const at = pointAt(pts, cum, s);
  return [{ x: at.x, y: at.y }, ...pts.filter((_, i) => cum[i]! > s + 1)];
}
export function nodeToPlace(p: Place): Pt[] {
  const pts = walk(p.from, p.to);
  const cum = cumulative(pts);
  const s = p.f * cum[cum.length - 1]!;
  const at = pointAt(pts, cum, s);
  return [...pts.filter((_, i) => cum[i]! < s - 1), { x: at.x, y: at.y }];
}

export function nodesPath(nodes: readonly NodeId[]): Pt[] {
  const out: Pt[] = [nodePoint(nodes[0]!)];
  for (let i = 1; i < nodes.length; i++) out.push(...walk(nodes[i - 1]!, nodes[i]!).slice(1));
  return out;
}

export interface Path {
  pts: Pt[];
  cum: number[];
  length: number;
}
export function makePath(...parts: Pt[][]): Path {
  const pts: Pt[] = [];
  for (const part of parts) for (const p of part) if (pts.length === 0 || dist(pts[pts.length - 1]!, p) > 0.5) pts.push(p);
  const cum = cumulative(pts);
  return { pts, cum, length: cum[cum.length - 1]! };
}

/** From one stop to the next: through the end of the first one's edge and the crossings given. */
export function drivePath(from: Place, via: readonly NodeId[], to: Place): Path {
  if (via.length === 0) {
    // both on one edge
    const pts = walk(from.from, from.to);
    const cum = cumulative(pts);
    const L = cum[cum.length - 1]!;
    const a = pointAt(pts, cum, from.f * L);
    const b = pointAt(pts, cum, to.f * L);
    return makePath(
      [{ x: a.x, y: a.y }],
      pts.filter((_, i) => cum[i]! > from.f * L && cum[i]! < to.f * L),
      [{ x: b.x, y: b.y }],
    );
  }
  return makePath(placeToNode(from), nodesPath(via), nodeToPlace(to));
}

/** The two routes of a fare, from the pickup to the destination. */
export function routePath(plan: FarePlan, which: "known" | "new"): Path {
  const nodes = which === "new" ? plan.other : plan.known;
  if (!nodes) throw new Error(`fare ${plan.fare} has one route`);
  return drivePath(plan.pickup, nodes, plan.destination);
}

export function edgesOf(nodes: readonly NodeId[]): Edge[] {
  return nodes.slice(1).map((b, i) => edge(nodes[i]!, b));
}

/** Length of a route from the fork to where the two meet again: what the ±5% rule compares. */
export function routeLength(nodes: readonly NodeId[]): number {
  return edgesOf(nodes).reduce((sum, e) => sum + e.length, 0);
}

export const seaShare = (nodes: readonly NodeId[]): number =>
  edgesOf(nodes).reduce((s, e) => s + (SEA_EDGES.has(e.id) ? e.length : 0), 0) / routeLength(nodes);

/** The route with more sea view (PRD §4.3: the scenic side). */
export function scenicSide(plan: FarePlan): "known" | "new" {
  return seaShare(plan.other!) > seaShare(plan.known) ? "new" : "known";
}

/** The route that needs no turn at the fork (logged as a covariate). */
export function straightSide(plan: FarePlan): "known" | "new" {
  const g = (a: NodeId, b: NodeId) => {
    const p = gridPoint(a);
    const q = gridPoint(b);
    return `${Math.sign(q.x - p.x)},${Math.sign(q.y - p.y)}`;
  };
  const ahead = g(plan.pickup.from, plan.pickup.to);
  return ahead === g(plan.other![0]!, plan.other![1]!) ? "new" : "known";
}

/**
 * The street name a route is shown with ("via Harbor Road"): its not-yet-driven street, or the
 * longest street of the known route that the other route does not use.
 */
export function viaStreet(plan: FarePlan, which: "known" | "new"): Street {
  if (which === "new") return STREETS.find((s) => s.id === plan.street!.id)!;
  const theirs = new Set((plan.other ? edgesOf(plan.other) : []).map((e) => e.street.id));
  const len = new Map<Street, number>();
  for (const e of edgesOf(plan.known)) if (!theirs.has(e.street.id)) len.set(e.street, (len.get(e.street) ?? 0) + e.length);
  return [...len].sort((a, b) => b[1] - a[1])[0]![0];
}
