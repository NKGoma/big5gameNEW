/**
 * The street map (first shift PRD §2, §4.3; v2 PRD §2, §5.1). A bent grid: every crossing is named
 * by its column and row ("31"), every street between two crossings is an edge. Both routes of a fare
 * always run towards the destination (no shortcut), and the itinerary of ten fares was searched for so that
 * - the known route only uses streets that every player has driven by then, whatever they chose;
 * - the other route has exactly one street nobody has driven yet, offered on that fare only;
 * - the two lengths match (tested: ±5%), the sea and the way straight ahead are split evenly;
 * - both routes pass the same number of traffic lights, and no school zone (`LIGHTS`, `SCHOOL_ZONES`).
 * Pure data and geometry: the same city for every player.
 */
export interface Pt {
  x: number;
  y: number;
}

const COLS = [0, 2470, 5070, 7540, 10140, 12610, 15080];
const ROWS = [0, 2080, 4160, 6370, 8450, 10530];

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
  { id: "harbor", name: "Harbor Road", nodes: ["11", "21", "31", "41"] },
  { id: "mill", name: "Mill Road", nodes: ["11", "12", "13", "14", "15"] },
  { id: "station", name: "Station Road", nodes: ["50", "51", "52", "53", "54"] },
  { id: "parade", name: "North Parade", nodes: ["30", "40", "50", "60"] },
  { id: "breakwater", name: "Breakwater Road", nodes: ["30", "20", "10", "11"] },
  { id: "pier", name: "Pier Street", nodes: ["40", "41", "42"] },
  { id: "market", name: "Market Street", nodes: ["42", "32", "22", "12"] },
  { id: "camp", name: "Camp Road", nodes: ["11", "01", "02", "03", "04", "05", "15"] },
  { id: "hill", name: "Hill Road", nodes: ["04", "14", "24", "34", "44", "54", "64"] },
  { id: "beacon", name: "Beacon Road", nodes: ["51", "61", "60"] },
  { id: "shore", name: "Shore Road", nodes: ["61", "62", "63", "64"] },
  { id: "chapel", name: "Chapel Street", nodes: ["32", "33", "34", "35"] },
  { id: "field", name: "Field Road", nodes: ["15", "25", "35", "45"] },
  { id: "school", name: "School Lane", nodes: ["13", "23", "33"] },
  { id: "ferry", name: "Ferry Street", nodes: ["30", "31"] },
  { id: "brook", name: "Brook Lane", nodes: ["44", "45"] },
  { id: "linden", name: "Linden Street", nodes: ["24", "25"] },
  { id: "vine", name: "Vine Street", nodes: ["62", "52"] },
  // each of these is kept for one fare's choice
  { id: "garden", name: "Garden Street", nodes: ["42", "52"] },
  { id: "lantern", name: "Lantern Lane", nodes: ["51", "41"] },
  { id: "canal", name: "Canal Street", nodes: ["42", "43", "44"] },
  { id: "orchard", name: "Orchard Road", nodes: ["13", "03"] },
  { id: "weaver", name: "Weaver Street", nodes: ["32", "31"] },
  { id: "bridge", name: "Bridge Street", nodes: ["22", "23", "24"] },
  { id: "tower", name: "Tower Street", nodes: ["21", "22"] },
  { id: "dune", name: "Dune Road", nodes: ["02", "12"] },
  { id: "cliff", name: "Cliff Road", nodes: ["63", "53", "43", "33"] },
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

export const START: Place = { from: "50", to: "51", f: 0.2 };
export const DINER: Place = { from: "32", to: "42", f: 0.5 };

export const FARES: readonly FarePlan[] = [
  {
    fare: 1,
    approach: [],
    pickup: { from: "50", to: "51", f: 0.55 },
    known: ["51", "52", "53", "54", "44", "34", "24"],
    other: null,
    street: null,
    // before the corner: past it the way would double back, and streets nobody knows yet were shorter
    destination: { from: "24", to: "14", f: 0.7 },
    toDiner: ["14", "13", "12", "22", "32"],
  },
  {
    fare: 2,
    approach: ["42", "41", "31", "21", "11"],
    pickup: { from: "11", to: "12", f: 0.5 },
    known: ["12", "13", "14", "24", "34", "44", "54"],
    other: ["12", "22", "32", "42", "52", "53", "54"],
    street: { id: "garden", from: 3, to: 4 },
    destination: { from: "54", to: "64", f: 0.5 },
    toDiner: null,
  },
  {
    fare: 3,
    approach: ["64", "63", "62", "61"],
    pickup: { from: "61", to: "51", f: 0.45 },
    known: ["51", "52", "53", "54", "44", "34", "24", "14"],
    other: ["51", "41", "31", "21", "11", "12", "13", "14"],
    street: { id: "lantern", from: 0, to: 1 },
    destination: { from: "14", to: "04", f: 0.34 },
    toDiner: null,
  },
  {
    fare: 4,
    approach: ["04", "03", "02", "01"],
    pickup: { from: "01", to: "11", f: 0.5 },
    known: ["11", "12", "13", "14", "24", "34", "44"],
    other: ["11", "21", "31", "41", "42", "43", "44"],
    street: { id: "canal", from: 4, to: 6 },
    destination: { from: "44", to: "45", f: 0.5 },
    toDiner: ["45", "35", "34", "33", "32"],
  },
  {
    fare: 5,
    approach: ["42", "41", "31", "30", "40"],
    pickup: { from: "40", to: "41", f: 0.32 },
    known: ["41", "31", "21", "11", "01", "02", "03"],
    other: ["41", "42", "32", "22", "12", "13", "03"],
    street: { id: "orchard", from: 5, to: 6 },
    destination: { from: "03", to: "04", f: 0.5 },
    toDiner: null,
  },
  {
    fare: 6,
    approach: ["04", "05", "15"],
    pickup: { from: "15", to: "14", f: 0.5 },
    known: ["14", "13", "12", "11", "21", "31", "41", "40"],
    other: ["14", "24", "34", "33", "32", "31", "30", "40"],
    street: { id: "weaver", from: 4, to: 5 },
    destination: { from: "40", to: "50", f: 0.3 },
    toDiner: null,
  },
  {
    fare: 7,
    approach: ["50", "51", "61", "60"],
    pickup: { from: "60", to: "50", f: 0.4 },
    known: ["50", "51", "52", "53", "54", "44", "34", "24"],
    other: ["50", "40", "41", "42", "32", "22", "23", "24"],
    street: { id: "bridge", from: 5, to: 7 },
    destination: { from: "24", to: "25", f: 0.5 },
    toDiner: ["25", "35", "34", "33", "32"],
  },
  {
    fare: 8,
    approach: ["42", "41", "31", "30", "40"],
    pickup: { from: "40", to: "41", f: 0.7 },
    known: ["41", "42", "32", "33", "34", "24", "14"],
    other: ["41", "31", "21", "22", "12", "13", "14"],
    street: { id: "tower", from: 2, to: 3 },
    destination: { from: "14", to: "04", f: 0.7 },
    toDiner: null,
  },
  {
    fare: 9,
    approach: ["04", "03"],
    pickup: { from: "03", to: "02", f: 0.5 },
    known: ["02", "01", "11", "21", "31", "30", "40"],
    other: ["02", "12", "22", "32", "42", "41", "40"],
    street: { id: "dune", from: 0, to: 1 },
    destination: { from: "40", to: "50", f: 0.7 },
    toDiner: null,
  },
  {
    fare: 10,
    approach: ["50", "51", "61", "62"],
    pickup: { from: "62", to: "63", f: 0.5 },
    known: ["63", "64", "54", "44", "34", "35", "25"],
    other: ["63", "53", "43", "33", "34", "24", "25"],
    street: { id: "cliff", from: 0, to: 3 },
    destination: { from: "25", to: "15", f: 0.5 },
    toDiner: ["15", "14", "13", "12", "22", "32"],
  },
];

/** A place at the curb with something to stop for: `side` 1 is the right-hand side when driving from `from` to `to`. */
export interface Roadside extends Place {
  id: string;
  side: 1 | -1;
}
/** Fuel stations on the way to the pickups of fares 2 and 4 (v2 PRD §6.4). */
export const FUEL_STATIONS: readonly Roadside[] = [
  { id: "fuel_1", from: "21", to: "11", f: 0.5, side: -1 },
  { id: "fuel_2", from: "04", to: "03", f: 0.5, side: 1 },
];
/**
 * The two lost-and-found offices (v2 PRD §6.3): a little way down a side street that every player has
 * driven by then, near the ways to the pickups of fares 4, 7 and 10.
 */
export const OFFICES: readonly Roadside[] = [
  { id: "office_1", from: "14", to: "13", f: 0.22, side: 1 },
  { id: "office_2", from: "51", to: "52", f: 0.86, side: 1 },
];

/**
 * On the way to the pickups of fares 2, 5 and 8 (v2 PRD §7): somebody with heavy bags, a bonus passenger
 * one block further on the same way, and the spot, two or three blocks on, where either gets out.
 */
export const STRANDED: readonly { id: string; person: Place; bonus: Place; drop: Place; looks: readonly [number, number] }[] = [
  {
    id: "stranded_1",
    person: { from: "42", to: "41", f: 0.42 },
    bonus: { from: "41", to: "31", f: 0.75 },
    drop: { from: "31", to: "21", f: 0.4 },
    looks: [4, 8],
  },
  {
    id: "stranded_2",
    person: { from: "41", to: "31", f: 0.32 },
    bonus: { from: "31", to: "30", f: 0.5 },
    drop: { from: "30", to: "40", f: 0.5 },
    looks: [8, 11],
  },
  {
    id: "stranded_3",
    person: { from: "42", to: "41", f: 0.5 },
    bonus: { from: "41", to: "31", f: 0.75 },
    drop: { from: "30", to: "40", f: 0.75 },
    looks: [11, 4],
  },
];

/**
 * Crossings with traffic lights (v2 PRD §6.5). Each one turns red whenever the cab comes near, and a
 * shift meets them ten times, whatever routes are chosen: both routes of a fare pass equally many (tested).
 */
export const LIGHTS: ReadonlySet<NodeId> = new Set(["03", "15", "23", "51"]);

/** School zones: on streets everybody drives between stops, never on a route of a choice (tested). */
export const SCHOOL_ZONES: readonly { id: string; at: [NodeId, NodeId]; from: number; to: number }[] = [
  { id: "zone_camp", at: ["05", "15"], from: 0.25, to: 0.7 },
  { id: "zone_beacon", at: ["51", "61"], from: 0.2, to: 0.7 },
  { id: "zone_field", at: ["35", "45"], from: 0.25, to: 0.7 },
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

/** The line past the office keeps to the right-hand side of the street on its way there and back. */
const SIDE = 36;
/** So far beyond the office's door the line turns round. */
const TURN_AFTER = 70;

/** The same way, a little to the right of the middle of the street. */
function onTheRight(pts: readonly Pt[]): Pt[] {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(pts.length - 1, i + 1)]!;
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    return { x: p.x - Math.sin(angle) * SIDE, y: p.y + Math.cos(angle) * SIDE };
  });
}

export interface ItemWays {
  direct: Path;
  /** The same way with a side trip to the office. */
  viaOffice: Path;
  /** The part of `viaOffice` that comes after the office. */
  afterOffice: Path;
  /** The crossing where the side street of the office begins. */
  corner: NodeId;
  /** Is that crossing behind the cab (it turns round at the drop-off)? */
  behind: boolean;
  /** Streets both lines use before they part. */
  before: string[];
  /** The first street of the direct way after that. */
  ahead: string;
  /** The streets of the side trip: the only difference between the two lines. */
  sideTrip: string[];
}

/** From a drop-off to the next pickup, straight there or past the lost-and-found office (v2 PRD §6.3). */
export function itemWays(from: Place, approach: readonly NodeId[], to: Place, office: Place): ItemWays {
  const corner = office.from;
  const direct = drivePath(from, approach, to);
  const behind = corner === from.from;
  const i = approach.indexOf(corner);
  if (!behind && i < 0) throw new Error(`the office at ${corner} is not near this way`);
  const L = edge(office.from, office.to).length;
  const out = [
    ...(behind ? placeToNode({ from: from.to, to: from.from, f: 1 - from.f }) : []),
    ...nodeToPlace({ ...office, f: office.f + TURN_AFTER / L }).slice(behind ? 1 : 0),
  ];
  const door = nodeToPlace(office).at(-1)!;
  const there = onTheRight(out);
  const back = onTheRight([...out].reverse());
  const on = behind
    ? placeToNode(from).concat(nodesPath(approach).slice(1), nodeToPlace(to))
    : [...(approach.length > i + 1 ? nodesPath(approach.slice(i)) : [nodePoint(corner)]), ...nodeToPlace(to)];
  return {
    direct,
    viaOffice: makePath(behind ? [] : [...placeToNode(from), ...nodesPath(approach.slice(0, i + 1))], there, back, on.slice(1)),
    afterOffice: makePath([door], back, on.slice(1)),
    corner,
    behind,
    before: [edgeId(from.from, from.to), ...(behind ? [] : edgesOf(approach.slice(0, i + 1)).map((e) => e.id))],
    ahead: behind ? edgeId(approach[0]!, approach[1]!) : edgeId(corner, approach[i + 1] ?? to.to),
    sideTrip: [...(behind ? [edgeId(from.from, from.to)] : []), edgeId(office.from, office.to)],
  };
}
