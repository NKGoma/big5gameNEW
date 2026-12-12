import { SvoFileSchema, type SvoItemDef, type SvoPayoff } from "@little-worlds/schema";
import { hashString, mulberry32, shuffle } from "@little-worlds/measurement";
import raw from "../../data/svo-primary.json";

/** The six primary SVO items (PRD §6.3), from `data/svo-primary.json`. */
export const SVO_ITEMS: readonly SvoItemDef[] = SvoFileSchema.parse(raw).items;

export type Direction = "forward" | "reversed";

export interface SvoPlan {
  /** Item numbers in the order shown. */
  order: number[];
  /** Per item: options left to right as in the data file, or reversed. */
  directions: Record<number, Direction>;
  /** The item paid (drawn before the first manifest; the same whatever the answers). */
  paidItem: number;
}

const rng = (salt: string, seed: number) => mulberry32(hashString(`${salt}:${seed}`));

/** Item order, option directions and the paid item for one participant (seeded). */
export function svoPlan(seed: number): SvoPlan {
  const order = shuffle(
    SVO_ITEMS.map((i) => i.item),
    rng("svo-order", seed),
  );
  const dir = rng("svo-direction", seed);
  const directions: Record<number, Direction> = {};
  for (const it of SVO_ITEMS) directions[it.item] = dir() < 0.5 ? "forward" : "reversed";
  const paidItem = SVO_ITEMS[Math.floor(rng("svo-paid", seed)() * SVO_ITEMS.length)]!.item;
  return { order, directions, paidItem };
}

/** The options of an item as shown, left to right. */
export function shownOptions(item: number, direction: Direction): SvoPayoff[] {
  const def = SVO_ITEMS.find((i) => i.item === item);
  if (!def) throw new Error(`unknown SVO item ${item}`);
  return direction === "forward" ? [...def.options] : [...def.options].reverse();
}

/** Index in the data file's order of the option shown at `shownIndex`. */
export const itemOptionIndex = (shownIndex: number, direction: Direction) =>
  direction === "forward" ? shownIndex : 8 - shownIndex;
