import type { DockId, VillagerId } from "@little-worlds/schema";
import { nodePoint, pointAlong, route, travelMs, type Point, type Route } from "../canals/graph.ts";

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
 * Each villager's afternoon: a fixed list of stops (dock, seconds moored). Between stops they sail
 * the shortest canal route at the same speed as the player. Identical for every player
 * (guardrail D1 6): positions depend only on the afternoon clock, never on the seed or on what the
 * player does. The last stop lasts until sunset.
 */
const STOPS: Record<VillagerId, readonly [DockId, number][]> = {
  aki: [
    ["lanterns", 100],
    ["music", 90],
    ["picnic", 110],
    ["square", 80],
    ["boat_pond", 120],
    ["lanterns", 999],
  ],
  bea: [
    ["square", 70],
    ["picnic", 120],
    ["willow_bend", 90],
    ["lanterns", 110],
    ["painting", 100],
    ["boat_pond", 999],
  ],
  cal: [
    ["boat_pond", 120],
    ["railway", 100],
    ["lanterns", 90],
    ["picnic", 110],
    ["lily_pond", 999],
  ],
  dina: [
    ["picnic", 90],
    ["lily_pond", 110],
    ["boat_pond", 100],
    ["music", 120],
    ["lanterns", 999],
  ],
  emil: [
    ["painting", 110],
    ["lanterns", 100],
    ["square", 90],
    ["picnic", 100],
    ["boat_pond", 120],
    ["willow_bend", 999],
  ],
  fen: [
    ["music", 100],
    ["boat_pond", 110],
    ["picnic", 120],
    ["railway", 90],
    ["square", 999],
  ],
  gio: [
    ["willow_bend", 120],
    ["square", 80],
    ["boat_pond", 100],
    ["lanterns", 110],
    ["picnic", 999],
  ],
  hal: [
    ["railway", 110],
    ["picnic", 100],
    ["lanterns", 120],
    ["lily_pond", 90],
    ["music", 999],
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
    stops.forEach(([dock, seconds], i) => {
      const last = i === stops.length - 1;
      const to = last ? Infinity : t + seconds * 1000;
      legs.push({ kind: "moored", dock, from: t, to });
      if (last) return;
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

/** Where a villager is at afternoon time `t` (ms): a map point, and the dock if moored. */
export function villagerAt(id: VillagerId, t: number): { at: Point; dock: DockId | null } {
  const leg = legAt(id, Math.max(0, t));
  if (leg.kind === "sailing") return { at: pointAlong(leg.route, t - leg.from), dock: null };
  const p = nodePoint(leg.dock);
  const o = mooringOffset(id);
  return { at: { x: p.x + o.x, y: p.y + o.y }, dock: leg.dock };
}

/** The villagers moored at a dock at afternoon time `t`, in a fixed order. */
export function villagersAtDock(dock: DockId, t: number): VillagerId[] {
  return VILLAGERS.filter((v) => villagerAt(v.id, t).dock === dock).map((v) => v.id);
}
