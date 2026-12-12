import { HOOK_COUNT, TOOL_IDS, type Tin, type ToolId } from "@little-worlds/schema";
import type { Point, ScrapPlace } from "./types.ts";

/**
 * The station scene, side view, in percent of the scene box (16:10). Every station uses the
 * same layout (PRD §5.1).
 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const SCENE_ASPECT = 16 / 10;

/** Pegboard with six plain hooks: no outlines, no silhouettes, no labels (guardrail 6). */
export const PEGBOARD: Rect = { x: 5, y: 6, w: 38, h: 36 };
export const HOOKS: readonly Point[] = Array.from({ length: HOOK_COUNT }, (_, i) => ({ x: 9.5 + i * 6, y: 11 }));

export const WINDOW: Rect = { x: 48, y: 7, w: 10, h: 26 };
/**
 * Where the ridge piece waits (planning aids, station 3, PRD §7.3): on the small shelf under the
 * window (its sill), where nothing else can rest, so it never takes a tool's place.
 */
export const RIDGE_SILL: Point = { x: 53, y: 30.4 };
/** The tool shelf: a free board right of the window where tools can be put down (about four fit). */
export const SHELF: Rect = { x: 59, y: 31, w: 36, h: 2.2 };
/**
 * The tins' own cubby on the wall above the tool shelf: a small open box the tins stand in.
 * Nothing else can come to rest there (a tool let go over it falls onto the tool shelf), so the
 * tins are always in full view whatever the player does with the tools.
 */
export const CUBBY: Rect = { x: 73, y: 4, w: 21, h: 16 };
/** Where each tin stands (bottom center), on the cubby's floor. */
export const TIN_SPOTS: Record<Tin, Point> = { fasteners: { x: 78.5, y: 18.6 }, paint: { x: 88.5, y: 18.6 } };

/** Bench: the droppable area above its top; items rest on it. */
export const BENCH_TOP_Y = 64;
export const BENCH: Rect = { x: 7, y: 40, w: 72, h: 26 };
/** The toy in the middle of the bench (drop a tool here to use it). */
export const TOY: Rect = { x: 32, y: 30, w: 22, h: 34 };
export const BIN: Rect = { x: 84, y: 62, w: 11, h: 28 };
/**
 * The request shelf (commitments module, PRD §7.1): a small shelf on the wall above the bin, the
 * same at every station. Each request has its own fixed place on it, in request order, so an
 * accepted item always stands in the same spot.
 */
export const REQUEST_SHELF: Rect = { x: 80, y: 51.5, w: 15.5, h: 1.6 };
export const ITEM_SLOTS: readonly Rect[] = [0, 1, 2].map((i) => ({ x: 80.6 + i * 5, y: 41, w: 4.6, h: 10.5 }));
/**
 * Each item's drop area: its slot and the space above it where its next-tool badge shows, so a
 * tool let go on the badge counts too (players aim at the badge as much as at the small item).
 */
export const ITEM_BADGE_H = 6;
export const ITEM_ZONES: readonly Rect[] = ITEM_SLOTS.map((r) => ({ ...r, y: r.y - ITEM_BADGE_H, h: r.h + ITEM_BADGE_H }));
export const FLOOR: Rect = { x: 0, y: 84, w: 100, h: 16 };

export type RestZone = "bench" | "floor" | "toy" | "other";

/** Where items can rest inside each zone (their center), so nothing floats or sinks. */
export const REST: Record<RestZone, { x: [number, number]; y: [number, number] }> = {
  bench: { x: [10, 77], y: [56, 62] },
  toy: { x: [34, 52], y: [50, 62] },
  floor: { x: [3, 81], y: [88, 95] },
  other: { x: [61, 93], y: [27.5, 28.5] }, // the tool shelf (the tins have their own cubby)
};

/**
 * A tool let go over the wall rather than on a surface falls onto what is below it: the shelf
 * if it is above the shelf, else the bench if it is over the bench, else the floor.
 */
export function fallZone(p: Point): RestZone {
  if (p.x >= SHELF.x && p.x <= SHELF.x + SHELF.w && p.y <= SHELF.y + SHELF.h) return "other";
  if (p.x >= BENCH.x && p.x <= BENCH.x + BENCH.w && p.y <= BENCH_TOP_Y) return "bench";
  return "floor";
}

export function restPoint(zone: keyof typeof REST, p: Point): Point {
  const r = REST[zone];
  const clamp = (v: number, [a, b]: [number, number]) => Math.min(b, Math.max(a, v));
  return { x: clamp(p.x, r.x), y: clamp(p.y, r.y) };
}

/** Fixed scrap positions on the bench for a sawing step (PRD §5.4): left and right of the toy. */
export const SCRAP_SPOTS: readonly Point[] = [
  { x: 13, y: 61 },
  { x: 19, y: 58 },
  { x: 25.5, y: 61.5 },
  { x: 60, y: 59 },
  { x: 66.5, y: 62 },
  { x: 73, y: 58.5 },
];

/**
 * Where sanding puts its scraps (PRD §7.2), two at a time, beside the toy on the bench; settled
 * like any scrap if a tool's grab area is there.
 */
export const SANDING_SCRAP_SPOTS: readonly Point[] = [
  { x: 29, y: 60 },
  { x: 57, y: 61 },
  { x: 28, y: 57 },
  { x: 58, y: 57.5 },
  { x: 30.5, y: 62.5 },
  { x: 56, y: 63 },
];

/** Where the keyboard menu puts things (one spot per tool / scrap, so nothing overlaps). */
export function keyboardSpot(zone: "bench" | "floor" | "toy" | "other", index: number): Point {
  const r = REST[zone];
  const n = TOOL_IDS.length + 6;
  const fx = (index % n) / (n - 1);
  return { x: r.x[0] + (r.x[1] - r.x[0]) * fx, y: (r.y[0] + r.y[1]) / 2 };
}

export function toolIndex(tool: ToolId): number {
  return TOOL_IDS.indexOf(tool);
}

export function scrapRestPoint(zone: ScrapPlace, p: Point): Point {
  if (zone === "bin") return { x: BIN.x + BIN.w / 2, y: BIN.y + BIN.h * 0.6 };
  return restPoint(zone, p);
}
