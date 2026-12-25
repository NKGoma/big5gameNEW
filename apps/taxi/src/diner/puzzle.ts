import { hashString, mulberry32 } from "@little-worlds/measurement";
import { DIAL_STEPS } from "./dials.ts";

export { DIAL_STEPS, isOpen, solution, turnDial } from "./dials.ts";

/** The dials at the start, from the seed; none is at the top. */
export function scrambled(dials: number, seed: number, salt: string): number[] {
  const rnd = mulberry32(hashString(`taxi-puzzle:${salt}:${seed}`));
  return Array.from({ length: dials }, () => 1 + Math.floor(rnd() * (DIAL_STEPS - 1)));
}
