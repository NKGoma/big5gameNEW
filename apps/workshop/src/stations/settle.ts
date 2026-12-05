import { TINS, TOOL_IDS, type ToolId } from "@little-worlds/schema";
import { REST, SCENE_ASPECT, TIN_SPOTS, TOY, type RestZone } from "./layout.ts";
import type { Point, Scrap, ScrapLoc, ToolLoc } from "./types.ts";

/**
 * Where a put-down item comes to rest (workshop PRD §5.2: "taking a tool from the bench is
 * exactly as easy as from the wall", so a messy bench must never make building slower).
 *
 * Every lying tool keeps a **grab area** in its middle that nothing else lies on, so it can be
 * picked up with one press wherever it lies, and no tool is more than half covered by other
 * tools. A tool goes where it was dropped when that keeps those rules; otherwise it slides to the
 * nearest spot on the same surface that does (on the tool shelf: the nearest of its four places);
 * if that surface is full (the shelf holds four
 * tools), it falls to the surface below (shelf → bench or floor, toy → bench, bench → floor).
 * A tool that has just been used on the toy rests on the bench beside the toy, never over it
 * (`usedToolSpot`), so tools never cover the player's creation (PRD §5.2).
 *
 * Stacking (StationScreen): toy, bin and tins < tools < scraps. Scraps are small and lie on top,
 * so they never hide a tool's grab area and never cover each other's: tools keep their grab
 * areas off scraps (and off the spots where sawing will put scraps), tools never overlap a tin (the tins have their own cubby),
 * and a scrap that is put down keeps off every tool's grab area.
 *
 * All sizes are in scene percent (x of the width, y of the height), matching the CSS in
 * styles.css (`.tool--flat`, `.scrap`, `.tin`). Pure and deterministic.
 */

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Half sizes. A lying tool is 11% of the scene wide and a third of that high (3:1). */
export const TOOL_HALF = { w: 5.5, h: ((11 / 3) * SCENE_ASPECT) / 2 };
/** The grab area in the middle of a lying tool (about a third of its length). */
export const TOOL_GRAB_HALF = { w: 2, h: 1.2 };
/** A scrap is 4% of the scene wide, 34:20. */
export const SCRAP_HALF = { w: 2, h: ((4 * 20) / 34) * SCENE_ASPECT * 0.5 };
export const SCRAP_GRAB_HALF = { w: 1, h: 0.9 };
/** A tin is 7.5% wide, 80:70, standing on its spot (CSS `.tin`). */
const TIN_HALF_W = 3.75;
const TIN_H = 7.5 * (70 / 80) * SCENE_ASPECT;
/** The most of a tool's area that other tools may cover, in total. */
export const MAX_COVER = 0.5;
/** Where tools lie on the tool shelf: four places, evenly spread along it (about four fit, by design). */
export const SHELF_SLOTS: readonly Point[] = [0, 1, 2, 3].map((i) => ({
  x: REST.other.x[0] + ((REST.other.x[1] - REST.other.x[0]) * i) / 3,
  y: (REST.other.y[0] + REST.other.y[1]) / 2,
}));
/** Search grid step (scene percent). */
const STEP = 0.5;

export const box = (c: Point, half: { w: number; h: number }): Box => ({
  x0: c.x - half.w,
  y0: c.y - half.h,
  x1: c.x + half.w,
  y1: c.y + half.h,
});

const overlapArea = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/** Strictly overlapping (touching edges do not count). */
const hits = (a: Box, b: Box): boolean => overlapArea(a, b) > 1e-9;

const TOOL_AREA = 4 * TOOL_HALF.w * TOOL_HALF.h;

export const toolBox = (c: Point): Box => box(c, TOOL_HALF);
export const toolGrab = (c: Point): Box => box(c, TOOL_GRAB_HALF);
export const scrapBox = (c: Point): Box => box(c, SCRAP_HALF);
export const scrapGrab = (c: Point): Box => box(c, SCRAP_GRAB_HALF);

/** Each whole tin, as drawn (the tins stand in their own cubby; no tool may lie over any part of one). */
export const TIN_BOXES: readonly Box[] = TINS.map((t) => {
  const s = TIN_SPOTS[t];
  return { x0: s.x - TIN_HALF_W, y0: s.y - TIN_H, x1: s.x + TIN_HALF_W, y1: s.y };
});

/** What the settle rules look at: lying tools, scraps outside the bin, and spots reserved for scraps still to come. */
export interface SettleScene {
  tools: Readonly<Record<ToolId, ToolLoc>>;
  scraps: readonly Scrap[];
  /** Where sawing will still put scraps (PRD §5.4: fixed positions). */
  reserved: readonly Point[];
}

type Lying = { tool: ToolId; c: Point };

function lyingTools(tools: Readonly<Record<ToolId, ToolLoc>>, except?: ToolId): Lying[] {
  return TOOL_IDS.flatMap((t) => {
    const l = tools[t];
    return t === except || l.at === "hook" ? [] : [{ tool: t, c: { x: l.x, y: l.y } }];
  });
}

const looseScraps = (scraps: readonly Scrap[], except?: number): Point[] =>
  scraps.filter((s) => s.loc.at !== "bin" && s.id !== except).map((s) => ({ x: s.loc.x, y: s.loc.y }));

/** Share of tool `c`'s area covered by the others (summed, so an upper bound of the union). */
function coverOf(c: Point, others: readonly Point[]): number {
  const b = toolBox(c);
  return others.reduce((sum, o) => sum + overlapArea(b, toolBox(o)), 0) / TOOL_AREA;
}

/** Why tool `c` may not lie there (empty: it may). */
export function toolSpotProblems(
  c: Point,
  others: readonly Point[],
  scraps: readonly Point[],
  reserved: readonly Point[],
): string[] {
  const p: string[] = [];
  const b = toolBox(c);
  const g = toolGrab(c);
  for (const o of others) {
    if (hits(g, toolBox(o))) p.push("grab area under another tool");
    if (hits(b, toolGrab(o))) p.push("covers another tool's grab area");
  }
  if (coverOf(c, others) > MAX_COVER + 1e-9) p.push("more than half covered");
  for (const o of others) {
    if (coverOf(o, [...others.filter((x) => x !== o), c]) > MAX_COVER + 1e-9) p.push("another tool more than half covered");
  }
  for (const s of [...scraps, ...reserved]) if (hits(g, scrapBox(s))) p.push("grab area under a scrap");
  for (const tin of TIN_BOXES) if (hits(b, tin)) p.push("overlaps a tin");
  return p;
}

/** Why scrap `c` may not lie there (empty: it may). */
export function scrapSpotProblems(c: Point, tools: readonly Point[], others: readonly Point[]): string[] {
  const p: string[] = [];
  const b = scrapBox(c);
  for (const t of tools) if (hits(b, toolGrab(t))) p.push("covers a tool's grab area");
  for (const o of others) {
    if (hits(scrapGrab(c), scrapBox(o)) || hits(b, scrapGrab(o))) p.push("overlaps another scrap's grab area");
  }
  return p;
}

export function clampTo(zone: RestZone, p: Point): Point {
  const r = REST[zone];
  return { x: Math.min(r.x[1], Math.max(r.x[0], p.x)), y: Math.min(r.y[1], Math.max(r.y[0], p.y)) };
}

/** Distance as it looks on screen (the scene is 16:10). */
const dist2 = (a: Point, b: Point) => (a.x - b.x) ** 2 + ((a.y - b.y) / SCENE_ASPECT) ** 2;

/**
 * The nearest spot to `wanted` in `zone` that `ok` accepts: `wanted` itself (clamped to the
 * zone) if it is fine, else the nearest point of a 0.5% grid; null if the zone is full.
 */
function nearestOk(zone: RestZone, wanted: Point, ok: (c: Point) => boolean): Point | null {
  const w = clampTo(zone, wanted);
  if (zone === "other") {
    // the tool shelf: four resting places side by side, the nearest free one
    const free = SHELF_SLOTS.filter(ok).sort((a, b) => dist2(a, w) - dist2(b, w) || a.x - b.x);
    return free[0] ?? null;
  }
  if (ok(w)) return w;
  const r = REST[zone];
  let best: Point | null = null;
  let bestD = Infinity;
  for (let y = r.y[0]; y <= r.y[1] + 1e-9; y += STEP) {
    for (let x = r.x[0]; x <= r.x[1] + 1e-9; x += STEP) {
      const c = { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
      const d = dist2(c, w);
      if (d < bestD - 1e-9 && ok(c)) {
        best = c;
        bestD = d;
      }
    }
  }
  return best;
}

/** The surface below, for an item that finds no room. */
function below(zone: RestZone, x: number): RestZone | null {
  if (zone === "other") return x >= REST.bench.x[0] && x <= REST.bench.x[1] ? "bench" : "floor";
  if (zone === "toy") return "bench";
  if (zone === "bench") return "floor";
  return null;
}

/**
 * The zone and point where a tool put down at `wanted` in `zone` comes to rest. `avoid`: areas
 * the tool may not overlap at all this time (a tool just used rests beside the toy, never on it).
 */
export function settleTool(
  tool: ToolId,
  zone: RestZone,
  wanted: Point,
  scene: SettleScene,
  avoid: readonly Box[] = [],
): { at: RestZone } & Point {
  const others = lyingTools(scene.tools, tool).map((o) => o.c);
  const scraps = looseScraps(scene.scraps);
  const ok = (c: Point) =>
    toolSpotProblems(c, others, scraps, scene.reserved).length === 0 && !avoid.some((a) => hits(toolBox(c), a));
  for (let z: RestZone | null = zone; z; z = below(z, wanted.x)) {
    const c = nearestOk(z, wanted, ok);
    if (c) return { at: z, ...c };
  }
  // The floor alone holds well over six tools, so this is not reached; stay deterministic anyway.
  return { at: "floor", ...clampTo("floor", wanted) };
}

/** Where a scrap put down at `wanted` on the bench or floor comes to rest. */
export function settleScrap(id: number, zone: "bench" | "floor", wanted: Point, scene: SettleScene): ScrapLoc {
  const tools = lyingTools(scene.tools).map((o) => o.c);
  const others = looseScraps(scene.scraps, id);
  const ok = (c: Point) => scrapSpotProblems(c, tools, others).length === 0;
  for (let z: RestZone | null = zone; z; z = below(z, wanted.x)) {
    const c = nearestOk(z, wanted, ok);
    if (c) return { at: z as "bench" | "floor", ...c };
  }
  return { at: "floor", ...clampTo("floor", wanted) };
}

/**
 * Every rule above, checked over a whole station (for tests): each lying tool's grab area is
 * free (of tools, scraps and spots still reserved for scraps), no tool is more than half covered
 * by other tools, no tool overlaps a tin, and no scrap covers a tool's or another scrap's grab
 * area.
 */
export function layoutProblems(scene: SettleScene): string[] {
  const tools = lyingTools(scene.tools);
  const scraps = scene.scraps.filter((s) => s.loc.at !== "bin");
  const out: string[] = [];
  for (const t of tools) {
    const others = tools.filter((o) => o !== t).map((o) => o.c);
    for (const p of toolSpotProblems(
      t.c,
      others,
      scraps.map((s) => s.loc),
      scene.reserved,
    ))
      out.push(`${t.tool}: ${p}`);
  }
  for (const s of scraps) {
    const others = scraps.filter((o) => o !== s).map((o) => o.loc);
    for (const p of scrapSpotProblems(
      s.loc,
      tools.map((t) => t.c),
      others,
    ))
      out.push(`scrap ${s.id}: ${p}`);
  }
  return [...new Set(out)];
}

/** The toy as drawn on the bench (layout `TOY`): a tool just used may not lie over any of it. */
export const TOY_BOX: Box = { x0: TOY.x, y0: TOY.y, x1: TOY.x + TOY.w, y1: TOY.y + TOY.h };

/**
 * Where a tool that was just used on the toy comes to rest: on the bench, beside the toy on the
 * side where it was dropped (left of the toy's middle: left), as close to the toy as the settle
 * rules allow; if that side has no room, the nearest free spot of the bench off the toy, else the
 * floor.
 */
export function usedToolSpot(tool: ToolId, dropped: Point, scene: SettleScene): { at: RestZone } & Point {
  const left = dropped.x < TOY.x + TOY.w / 2;
  const wanted = {
    x: left ? TOY_BOX.x0 - TOOL_HALF.w - 0.5 : TOY_BOX.x1 + TOOL_HALF.w + 0.5,
    y: Math.min(REST.bench.y[1], Math.max(REST.bench.y[0], dropped.y)),
  };
  return settleTool(tool, "bench", wanted, scene, [TOY_BOX]);
}

/**
 * Where a tool that was just used on a requested item (on the request shelf) comes to rest: on
 * the bench, at its end nearest the shelf, never over the toy; else the floor.
 */
export function itemToolSpot(tool: ToolId, scene: SettleScene): { at: RestZone } & Point {
  return settleTool(tool, "bench", { x: REST.bench.x[1], y: REST.bench.y[1] }, scene, [TOY_BOX]);
}
