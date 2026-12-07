import { CONFIGURATIONS, type ButtonOrder, type Configuration } from "@little-worlds/schema";
import { hashString, mulberry32, shuffle } from "@little-worlds/measurement";

/**
 * Per-participant counterbalancing (seeded; festival PRD §5.3, §11). Each draw has its own salt,
 * so adding one never changes another.
 */
export function spotOrderFor(seed: number): Configuration[] {
  return shuffle(CONFIGURATIONS, mulberry32(hashString(`spot-order:${seed}`)));
}

/** Left/right order of "Sure" / "Maybe later" for every villager question of this participant. */
export function buttonOrderFor(seed: number): ButtonOrder {
  return mulberry32(hashString(`button-order:${seed}`))() < 0.5 ? "accept_first" : "decline_first";
}
