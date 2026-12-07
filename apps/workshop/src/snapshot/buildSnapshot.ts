import {
  TINS,
  TOOL_IDS,
  TOOLS_REQUIRED,
  type SnapshotTrigger,
  type StationSnapshot,
  type ToolId,
  type ToolPlace,
} from "@little-worlds/schema";
import { requiredTools, type ProjectDef } from "../projects/projects.ts";
import { homeHook, type StationTraceState } from "../stations/types.ts";

/**
 * The state a station is in, as logged in a `snapshot` event (PRD §8.2). A pure function of the
 * station state: no clock reads, no randomness. Computes counts only; the indices (return
 * rate, …) are computed offline (analysis), never in the game.
 *
 * Sanding (module, Achievement-Striving) stays out of the Orderliness residue: `scraps*` count
 * only the saw's scraps (6 per station), and `extraToolsOut` and `clutterItems` leave out the
 * sanding block and sanding scraps. Those are reported apart, in `sandingScraps*` and
 * `sandingBlockOut`.
 */
export function buildSnapshot(
  state: StationTraceState,
  project: ProjectDef,
  trigger: SnapshotTrigger,
  now: number,
): StationSnapshot {
  const required = new Set(requiredTools(project));
  if (required.size !== TOOLS_REQUIRED) throw new Error(`${project.id} needs ${required.size} tools, not ${TOOLS_REQUIRED}`);

  const onHook = (t: ToolId) => state.tools[t].at === "hook";
  const onHome = (t: ToolId) => {
    const loc = state.tools[t];
    return loc.at === "hook" && loc.hook === homeHook(t);
  };
  const toolLocations = Object.fromEntries(TOOL_IDS.map((t) => [t, state.tools[t].at])) as Record<ToolId, ToolPlace>;

  const requiredList = TOOL_IDS.filter((t) => required.has(t));
  const residueTools = TOOL_IDS.filter((t) => t !== "sanding_block");
  const extraList = residueTools.filter((t) => !required.has(t));
  const toolsOut = residueTools.filter((t) => !onHook(t)).length;
  const tinsOpen = TINS.filter((k) => state.tins[k]).length;
  const loose = (s: { loc: { at: string } }) => s.loc.at !== "bin";
  const sanding = state.scraps.filter((s) => s.source === "sanding");
  const saw = state.scraps.filter((s) => s.source !== "sanding");
  const scrapsRemaining = saw.filter(loose).length;

  return {
    stationId: state.stationId,
    trigger,
    toolsRequired: TOOLS_REQUIRED,
    requiredToolsStored: requiredList.filter(onHook).length,
    requiredToolsOnHomeHook: requiredList.filter(onHome).length,
    extraToolsOut: extraList.filter((t) => !onHook(t)).length,
    toolLocations,
    tinsOpen,
    scrapsSpawned: state.scrapsSpawned - sanding.length,
    scrapsRemaining,
    clutterItems: toolsOut + tinsOpen + scrapsRemaining,
    sandingScrapsSpawned: sanding.length,
    sandingScrapsRemaining: sanding.filter(loose).length,
    sandingBlockOut: !onHook("sanding_block"),
    msSinceTestPressed: state.testPressedAt === null ? null : Math.max(0, Math.round(now - state.testPressedAt)),
  };
}
