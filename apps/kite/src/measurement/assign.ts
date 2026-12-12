import type { KiteConfig, KiteVersion, SequenceId } from "@little-worlds/schema";
import { hashString, mulberry32 } from "@little-worlds/measurement";

/**
 * Seeded assignment (wind traveller PRD §6.3, §7). Each draw has its own salt, so adding one never
 * changes another. Version: fixed by the config, or randomized between participants. Sequence:
 * S1 or S2 counterbalanced (R1 or R2 in the retest), or fixed by the config.
 */
export function versionFor(config: Pick<KiteConfig, "version">, seed: number): KiteVersion {
  if (config.version !== "randomized") return config.version;
  return mulberry32(hashString(`kite-version:${seed}`))() < 0.5 ? "A" : "B";
}

export function sequenceFor(config: Pick<KiteConfig, "sequencePolicy" | "retest">, seed: number): SequenceId {
  if (config.sequencePolicy !== "counterbalanced") return config.sequencePolicy;
  const first = mulberry32(hashString(`kite-sequence:${seed}`))() < 0.5;
  if (config.retest) return first ? "R1" : "R2";
  return first ? "S1" : "S2";
}
