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
  const extraList = TOOL_IDS.filter((t) => !required.has(t));
  const toolsOut = TOOL_IDS.filter((t) => !onHook(t)).length;
  const tinsOpen = TINS.filter((k) => state.tins[k]).length;
  const scrapsRemaining = state.scraps.filter((s) => s.loc.at !== "bin").length;

  return {
    stationId: state.stationId,
    trigger,
    toolsRequired: TOOLS_REQUIRED,
    requiredToolsStored: requiredList.filter(onHook).length,
    requiredToolsOnHomeHook: requiredList.filter(onHome).length,
    extraToolsOut: extraList.filter((t) => !onHook(t)).length,
    toolLocations,
    tinsOpen,
    scrapsSpawned: state.scrapsSpawned,
    scrapsRemaining,
    clutterItems: toolsOut + tinsOpen + scrapsRemaining,
    msSinceTestPressed: state.testPressedAt === null ? null : Math.max(0, Math.round(now - state.testPressedAt)),
  };
}
