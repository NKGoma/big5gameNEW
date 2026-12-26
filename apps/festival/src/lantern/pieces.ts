import type { SceneId } from "../activities/activities.ts";
import { isQuietDock } from "../activities/activities.ts";

/**
 * The lantern's pieces (Lantern Night spec §2.2): every source gives its own piece once, on
 * completing its activity. Six stalls and two quiet spots: eight pieces in all. Names TO VERIFY
 * (spec §13 question 1).
 */
export const PIECE_NAMES: Record<SceneId, string> = {
  lanterns: "Paper shade",
  painting: "Painted pattern",
  music: "Little bell",
  boat_pond: "Float base",
  railway: "Bamboo frame",
  picnic: "Tea-light candle",
  lily_pond: "Lotus petal",
  willow_bend: "Willow ribbon",
};

export const PIECE_SOURCES = Object.keys(PIECE_NAMES) as SceneId[];

export const sourceType = (id: SceneId): "attraction" | "quiet" => (isQuietDock(id) ? "quiet" : "attraction");

/** The pieces still missing at the bell, which the lantern makers add (spec §2.4). */
export const missingAtBell = (have: number, required: number): number => Math.max(0, required - have);
