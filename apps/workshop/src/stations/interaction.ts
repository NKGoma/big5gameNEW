import type { ToolPlace } from "@little-worlds/schema";

/**
 * How picking something up works, per place it is picked up from. Tidiness must never make
 * building faster (PRD §5.2): taking a tool from the bench, the floor or the toy is exactly as
 * easy as taking it from the wall. A unit test checks that every entry is identical, and the
 * drag sensors and lift animation read their values from here.
 */
export interface PickupProfile {
  /** Pointer movement (px) before a press becomes a drag. */
  activationDistance: number;
  /** Lift animation when an item is picked up (ms). */
  liftMs: number;
  /** Settle animation when an item is put down (ms). */
  settleMs: number;
  /** Minimum hit area of a draggable item (px). */
  minHitPx: number;
}

const SAME: PickupProfile = { activationDistance: 4, liftMs: 120, settleMs: 160, minHitPx: 44 };

export const PICKUP: Record<ToolPlace, PickupProfile> = {
  hook: { ...SAME },
  bench: { ...SAME },
  floor: { ...SAME },
  toy: { ...SAME },
  other: { ...SAME },
};

/** Scraps behave the same wherever they lie. */
export const SCRAP_PICKUP: Record<"bench" | "floor", PickupProfile> = { bench: { ...SAME }, floor: { ...SAME } };

/** The one profile the drag sensor uses (all entries are identical, see the test). */
export const DRAG_PROFILE: PickupProfile = PICKUP.hook;
