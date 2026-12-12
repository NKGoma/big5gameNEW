import type { Landscape, WonderId } from "@little-worlds/schema";
import type { SkyPoint } from "../flight/sky.ts";
import { frameBox, subjectBox } from "./camera.ts";
import { WONDER_NAMES, wondersOf } from "./subjects.ts";

/**
 * Which wonder a weather event is about (photo journey spec §5.1): the landscape's wonder not yet
 * photographed if there is exactly one; otherwise (none or both still missing) the one nearest the
 * camera, among the missing ones if any. Nearest: the distance from the viewfinder's centre to the
 * wonder's centre at the current viewpoint. Ties go to the first listed. A pure function of the
 * album and the camera at the event's start: never of the player's history beyond that.
 */
export function chooseTarget(
  landscape: Landscape,
  photographed: ReadonlySet<string>,
  kite: SkyPoint,
  view: number,
): { target: WonderId; targetPhotographed: boolean } {
  const wonders = wondersOf(landscape);
  const missing = wonders.filter((w) => !photographed.has(w.id));
  const pool = missing.length > 0 ? missing : wonders;
  const f = frameBox(kite);
  const fx = f.x + f.w / 2;
  const fy = f.y + f.h / 2;
  let best = pool[0]!;
  let bestD = Infinity;
  for (const w of pool) {
    const b = subjectBox(w, view);
    const d = Math.hypot(b.x + b.w / 2 - fx, b.y + b.h / 2 - fy);
    if (d < bestD - 1e-12) {
      best = w;
      bestD = d;
    }
  }
  // wondersOf lists only the six wonders (the schema checks the id again when it is logged)
  return { target: best.id as WonderId, targetPhotographed: photographed.has(best.id) };
}

/** The wonder's short name for the weather card ("Lighthouse", "Old windmill"). */
export function shortName(id: string): string {
  const n = (WONDER_NAMES[id] ?? id.replace(/_/g, " ")).replace(/^the /, "");
  return n.charAt(0).toUpperCase() + n.slice(1);
}

/** Fills a caption or card template: {wonder} → "the lighthouse", {Wonder} → "Lighthouse". */
export function fillWonder(text: string, target: string | null): string {
  if (!target) return text;
  return text.replace(/\{wonder\}/g, WONDER_NAMES[target] ?? target).replace(/\{Wonder\}/g, shortName(target));
}
