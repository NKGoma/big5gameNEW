import type { Landscape } from "@little-worlds/schema";
import type { Subject } from "./camera.ts";

/**
 * What the camera can photograph (photo journey spec §2, §4). Boxes in view units at the middle
 * viewpoint (see camera.ts). Each landscape has two wonders (the album's required slots); some
 * stand off to one side and are best framed from a side viewpoint. Nothing here ever moves with
 * the weather or the player (spec §4: stationary).
 */
export const WONDERS: readonly Subject[] = [
  { id: "windmill", type: "wonder", landscape: "meadow", x: 0.17, y: 0.5, w: 0.09, h: 0.24, depth: 0.6 },
  { id: "ponies", type: "wonder", landscape: "meadow", x: 0.74, y: 0.76, w: 0.15, h: 0.08, depth: 1 },
  { id: "lighthouse", type: "wonder", landscape: "coast", x: 0.92, y: 0.48, w: 0.06, h: 0.17, depth: 0.6 },
  { id: "seal_rocks", type: "wonder", landscape: "coast", x: 0.14, y: 0.71, w: 0.16, h: 0.07, depth: 0.2 },
  { id: "stone_arch", type: "wonder", landscape: "summit", x: 0.6, y: 0.6, w: 0.12, h: 0.12, depth: 0.55 },
  { id: "mountain_lake", type: "wonder", landscape: "summit", x: 0.2, y: 0.78, w: 0.18, h: 0.06, depth: 1 },
];

/** The wonders' names as the player reads them (captions, the album, the weather card). TO VERIFY. */
export const WONDER_NAMES: Record<string, string> = {
  windmill: "the old windmill",
  ponies: "the wild ponies",
  lighthouse: "the lighthouse",
  seal_rocks: "the seal rocks",
  stone_arch: "the stone arch",
  mountain_lake: "the mountain lake",
};

export const wondersOf = (l: Landscape): Subject[] => WONDERS.filter((s) => s.landscape === l);

export const subjectsOf = (l: Landscape): Subject[] => wondersOf(l);

export const WONDER_COUNT = WONDERS.length;

/** Bonus slots per landscape in the album (spec §2). */
export const BONUS_SLOTS = 3;

/** A subject's name as the player reads it. */
export const subjectName = (id: string): string => WONDER_NAMES[id] ?? id.replace(/_/g, " ");
