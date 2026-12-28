import { TOOL_IDS, type StationId, type Tin, type ToolId, type ToolPlace } from "@little-worlds/schema";

/** A point in the station scene, in percent of the scene's width (x) and height (y). */
export interface Point {
  x: number;
  y: number;
}

/** Where a tool is: on a hook (by index) or lying somewhere, at a point. */
export type ToolLoc = { at: "hook"; hook: number } | ({ at: Exclude<ToolPlace, "hook"> } & Point);

export type ScrapPlace = "bench" | "floor" | "bin";
export type ScrapLoc = { at: ScrapPlace } & Point;

export interface Scrap {
  id: number;
  loc: ScrapLoc;
  /** What made it: the saw (a building step; the default) or sanding (a module, kept out of the residue measures). */
  source?: "saw" | "sanding";
}

/** Everything the snapshot is computed from (PRD §8). */
export interface StationTraceState {
  stationId: StationId;
  tools: Record<ToolId, ToolLoc>;
  tins: Record<Tin, boolean>;
  scraps: readonly Scrap[];
  /** All scraps that appeared at this station so far (saw and sanding; also the next scrap id). */
  scrapsSpawned: number;
  /** Session time (ms) when Test was pressed; null before. */
  testPressedAt: number | null;
}

/** Each tool's own hook on the tool wall: the same order at every station. */
export function homeHook(tool: ToolId): number {
  return TOOL_IDS.indexOf(tool);
}

/** The standardized clean start of every station: every tool on its own hook, tins closed, no scraps. */
export function cleanStart(stationId: StationId): StationTraceState {
  return {
    stationId,
    tools: Object.fromEntries(TOOL_IDS.map((t) => [t, { at: "hook", hook: homeHook(t) }])) as Record<ToolId, ToolLoc>,
    tins: { fasteners: false, paint: false },
    scraps: [],
    scrapsSpawned: 0,
    testPressedAt: null,
  };
}
