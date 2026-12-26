import { GroupDecisionsFileSchema, type ActivityId, type GroupDecisionDef, type VillagerId } from "@little-worlds/schema";
import { hashString, mulberry32 } from "@little-worlds/measurement";
import raw from "../../data/group-decisions.json";

export type { GroupDecisionDef };

/** The three group decisions of phase A (PRD §5.3), from `data/group-decisions.json`. */
export const GROUP_DECISIONS: readonly GroupDecisionDef[] = GroupDecisionsFileSchema.parse(raw).decisions;

/** How long the group stays at its destination after arriving (phase clock ms). */
export const GROUP_STAY_MS = 40_000;
/** How long the group's answer ("Let's try the …!") stays on screen before they head off. */
export const DECIDED_MS = 2_000;

/**
 * The pair actually offered (Lantern Night spec §2.3): the first two attractions of the decision's
 * priority whose piece the player does not have yet, never the one the player is at, so following
 * the group never costs progress (`bothUseful`). With fewer than two such attractions, the first
 * fallback pair without the player's attraction (`fallback`, and `bothUseful: false`).
 */
export function pairFor(
  def: GroupDecisionDef,
  current: ActivityId | null,
  have: readonly string[] = [],
): { pair: [ActivityId, ActivityId]; fallback: boolean; bothUseful: boolean } {
  const useful = def.priority.filter((a) => a !== current && !have.includes(a));
  if (useful.length >= 2) return { pair: [useful[0]!, useful[1]!], fallback: false, bothUseful: true };
  const f = def.fallbacks.find((p) => !current || !p.includes(current));
  if (!f) throw new Error(`group decision ${def.decisionId}: no fallback without ${current}`);
  return { pair: [...f], fallback: true, bothUseful: false };
}

/** Per participant (seeded): the two suggestions in the data file's order, or swapped. Logged as `options`. */
export function decisionSwapFor(seed: number): boolean {
  return mulberry32(hashString(`decision-order:${seed}`))() < 0.5;
}

/** No suggestion: the group's own pick, seeded per participant and decision. */
export function groupPickFor(seed: number, decisionId: number): 0 | 1 {
  return mulberry32(hashString(`group-pick:${seed}:${decisionId}`))() < 0.5 ? 0 : 1;
}

/** The villagers who ask: the scheduled two, with anyone already with the player replaced (alphabetical). */
export function askersFor(
  def: GroupDecisionDef,
  taken: readonly VillagerId[],
  all: readonly VillagerId[],
): [VillagerId, VillagerId] {
  const out: VillagerId[] = [];
  for (const id of def.villagers)
    out.push(taken.includes(id) ? all.find((v) => !taken.includes(v) && !out.includes(v) && !def.villagers.includes(v))! : id);
  return [out[0]!, out[1]!];
}
