import { hashString, mulberry32 } from "@little-worlds/measurement";

/**
 * The puzzle boxes (PRD §4.4): a row of dials, each with a mark to turn to the top. Turning a dial
 * also turns the one after it. Both boxes follow the same rule; the intricate one has more dials.
 */
export const DIAL_STEPS = 6;

export function scrambled(dials: number, seed: number, salt: string): number[] {
  const rnd = mulberry32(hashString(`taxi-puzzle:${salt}:${seed}`));
  return Array.from({ length: dials }, () => 1 + Math.floor(rnd() * (DIAL_STEPS - 1)));
}
export function turnDial(at: readonly number[], i: number): number[] {
  return at.map((v, k) => (k === i || k === i + 1 ? (v + 1) % DIAL_STEPS : v));
}
export const isOpen = (at: readonly number[]) => at.every((v) => v === 0);

/** The turns that open the box, first dial first (tests and bots). */
export function solution(at: readonly number[]): number[] {
  const out: number[] = [];
  let now = [...at];
  for (let i = 0; i < now.length; i++)
    while (now[i] !== 0) {
      now = turnDial(now, i);
      out.push(i);
    }
  return out;
}
