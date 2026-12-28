import type { DockId, VillagerId } from "@little-worlds/schema";
import { nodePoint, pointAlong, route, snapToCanal, travelMs, type Point, type Route } from "../canals/graph.ts";

export interface Villager {
  id: VillagerId;
  name: string;
  /** Boat and figure color. */
  color: string;
}

/** The 8 villagers (PRD §4.3). Names only; no personalities, no relationship values. */
export const VILLAGERS: readonly Villager[] = [
  { id: "aki", name: "Aki", color: "#d9825b" },
  { id: "bea", name: "Bea", color: "#6a9fd4" },
  { id: "cal", name: "Cal", color: "#8bb56a" },
  { id: "dina", name: "Dina", color: "#c77fb3" },
  { id: "emil", name: "Emil", color: "#e2b04a" },
  { id: "fen", name: "Fen", color: "#5bb0a6" },
  { id: "gio", name: "Gio", color: "#a68bd9" },
  { id: "hal", name: "Hal", color: "#d66a6a" },
];

export function villager(id: VillagerId): Villager {
  const v = VILLAGERS.find((x) => x.id === id);
  if (!v) throw new Error(`unknown villager ${id}`);
  return v;
}

/**
 * Each villager's afternoon: a fixed list of stops (dock, afternoon second at which they leave it).
 * Between stops they sail the shortest canal route at the player's speed and wait at the next dock
 * until its leave time. Everyone is at the square for the lantern bell (4:30–5:30) and from just
 * before sunset. Identical for every player (guardrail D1 6): positions depend only on the
 * afternoon clock, plus the detour of a group that heads off after a group decision.
 */
const STOPS: Record<VillagerId, readonly [DockId, number][]> = {
  aki: [
    ["lanterns", 100],
    ["music", 180],
    ["picnic", 262],
    ["square", 340],
    ["boat_pond", 420],
    ["lanterns", 500],
    ["railway", 585],
    ["square", Infinity],
  ],
  bea: [
    ["square", 70],
    ["picnic", 160],
    ["willow_bend", 262],
    ["square", 345],
    ["lanterns", 430],
    ["painting", 510],
    ["boat_pond", 588],
    ["square", Infinity],
  ],
  cal: [
    ["boat_pond", 110],
    ["railway", 200],
    ["lanterns", 262],
    ["square", 350],
    ["picnic", 440],
    ["lily_pond", 520],
    ["music", 588],
    ["square", Infinity],
  ],
  dina: [
    ["picnic", 90],
    ["lily_pond", 180],
    ["boat_pond", 262],
    ["square", 336],
    ["music", 420],
    ["lanterns", 500],
    ["willow_bend", 588],
    ["square", Infinity],
  ],
  emil: [
    ["painting", 110],
    ["lanterns", 200],
    ["picnic", 262],
    ["square", 335],
    ["boat_pond", 410],
    ["willow_bend", 500],
    ["picnic", 585],
    ["square", Infinity],
  ],
  fen: [
    ["music", 100],
    ["boat_pond", 190],
    ["painting", 262],
    ["square", 345],
    ["railway", 425],
    ["picnic", 505],
    ["lily_pond", 588],
    ["square", Infinity],
  ],
  gio: [
    ["willow_bend", 120],
    ["square", 190],
    ["boat_pond", 262],
    ["square", 340],
    ["lanterns", 430],
    ["picnic", 515],
    ["boat_pond", 588],
    ["square", Infinity],
  ],
  hal: [
    ["railway", 110],
    ["picnic", 200],
    ["lanterns", 262],
    ["square", 350],
    ["music", 425],
    ["lily_pond", 505],
    ["painting", 588],
    ["square", Infinity],
  ],
};

/** One leg of a schedule: moored at a dock, or sailing between two. Times in afternoon ms. */
export type Leg =
  | { kind: "moored"; dock: DockId; from: number; to: number }
  | { kind: "sailing"; from: number; to: number; route: Route; fromDock: DockId; toDock: DockId };

/** The full timeline of one villager, from 0 to Infinity. */
export const SCHEDULES: Record<VillagerId, readonly Leg[]> = Object.fromEntries(
  VILLAGERS.map((v) => {
    const legs: Leg[] = [];
    let t = 0;
    const stops = STOPS[v.id];
    stops.forEach(([dock, leaveSec], i) => {
      const to = leaveSec * 1000;
      legs.push({ kind: "moored", dock, from: t, to });
      if (to === Infinity) return;
      const [next] = stops[i + 1]!;
      const r = route({ node: dock }, { node: next });
      const ms = travelMs(r.length);
      legs.push({ kind: "sailing", from: to, to: to + ms, route: r, fromDock: dock, toDock: next });
      t = to + ms;
    });
    return [v.id, legs];
  }),
) as unknown as Record<VillagerId, readonly Leg[]>;

function legAt(id: VillagerId, t: number): Leg {
  const legs = SCHEDULES[id];
  return legs.find((l) => t >= l.from && t < l.to) ?? legs[legs.length - 1]!;
}

/** Small fixed offsets so villagers moored at the same dock don't sit on top of each other. */
function mooringOffset(id: VillagerId): Point {
  const i = VILLAGERS.findIndex((v) => v.id === id);
  const a = (i / VILLAGERS.length) * Math.PI * 2;
  return { x: Math.cos(a) * 0.018, y: Math.sin(a) * 0.018 };
}

function moored(id: VillagerId, dock: DockId): Point {
  const p = nodePoint(dock);
  const o = mooringOffset(id);
  return { x: p.x + o.x, y: p.y + o.y };
}

export interface VillagerPlace {
  at: Point;
  /** The dock if moored, null while sailing. */
  dock: DockId | null;
}

/** Where a villager is at afternoon time `t` (ms) on their schedule. */
export function villagerAt(id: VillagerId, t: number): VillagerPlace {
  const leg = legAt(id, Math.max(0, t));
  if (leg.kind === "sailing") return { at: pointAlong(leg.route, t - leg.from), dock: null };
  return { at: moored(id, leg.dock), dock: leg.dock };
}

/**
 * A group heading off after a group decision (PRD §5.3): from `from` the villager sails to `dock`,
 * stays until `until`, then sails back to where the schedule has them and follows it again.
 */
export interface Detour {
  from: number;
  dock: DockId;
  until: number;
}

/** When a detour's villager arrives at the destination (afternoon ms). */
export function detourArrival(id: VillagerId, d: Pick<Detour, "from" | "dock">): number {
  const start = snapToCanal(villagerAt(id, d.from).at)!.loc;
  return d.from + travelMs(route(start, { node: d.dock }).length);
}

/** Where a villager is at afternoon time `t`, with an optional detour. Deterministic. */
export function villagerPlace(id: VillagerId, t: number, d?: Detour | null): VillagerPlace {
  if (!d || t < d.from) return villagerAt(id, t);
  const start = snapToCanal(villagerAt(id, d.from).at)!.loc;
  const out = route(start, { node: d.dock });
  const arrive = d.from + travelMs(out.length);
  if (t < arrive) return { at: pointAlong(out, t - d.from), dock: null };
  if (t < d.until) return { at: moored(id, d.dock), dock: d.dock };
  const leg = legAt(id, d.until);
  const target = leg.kind === "moored" ? leg.dock : leg.toDock;
  const back = route({ node: d.dock }, { node: target });
  const home = d.until + travelMs(back.length);
  if (t < home) return { at: pointAlong(back, t - d.until), dock: null };
  return villagerAt(id, t);
}

/** The villagers moored at a dock at afternoon time `t`, in a fixed order. */
export function villagersAtDock(dock: DockId, t: number, detours: Partial<Record<VillagerId, Detour>> = {}): VillagerId[] {
  return VILLAGERS.filter((v) => villagerPlace(v.id, t, detours[v.id]).dock === dock).map((v) => v.id);
}
