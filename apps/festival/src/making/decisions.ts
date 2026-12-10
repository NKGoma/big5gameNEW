import { GroupDecisionsFileSchema, type ActivityId, type GroupDecisionDef, type VillagerId } from "@little-worlds/schema";
import { hashString, mulberry32 } from "@little-worlds/measurement";
import raw from "../../data/group-decisions.json";

export type { GroupDecisionDef };

/** The three group decisions of phase A (PRD §5.3), from `data/group-decisions.json`. */
export const GROUP_DECISIONS: readonly GroupDecisionDef[] = GroupDecisionsFileSchema.parse(raw).decisions;

/** How long the group stays at its destination after arriving (afternoon ms). */
export const GROUP_STAY_MS = 40_000;
/** How long the group's answer ("Let's try the …!") stays on screen before they head off. */
export const DECIDED_MS = 2_000;

/**
 * The pair actually offered: the usual one, or (the player is at one of its attractions) the
 * first fallback without the player's attraction. Never the attraction the player is at.
 */
export function pairFor(
  def: GroupDecisionDef,
  current: ActivityId | null,
): { pair: [ActivityId, ActivityId]; fallback: boolean } {
  if (!current || !def.pair.includes(current)) return { pair: [...def.pair], fallback: false };
  const f = def.fallbacks.find((p) => !p.includes(current));
  if (!f) throw new Error(`group decision ${def.decisionId}: no fallback without ${current}`);
  return { pair: [...f], fallback: true };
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
