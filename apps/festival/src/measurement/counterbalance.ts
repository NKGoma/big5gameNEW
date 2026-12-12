import { CONFIGURATIONS, type ButtonOrder, type Configuration, type SocialOrder } from "@little-worlds/schema";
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

/**
 * Left/right order of the social and the solitary answer of the float test and of the parade
 * position (Lantern Night spec §2.3, §5), each drawn on its own.
 */
export function socialOrderFor(seed: number, moment: "float_test" | "finale"): SocialOrder {
  return mulberry32(hashString(`social-order:${moment}:${seed}`))() < 0.5 ? "social_first" : "solo_first";
}
