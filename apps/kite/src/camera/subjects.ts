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

/**
 * Bonus subjects (spec §4): three per landscape, always there, never appearing or leaving with the
 * weather. Photographs of them fill the album's bonus slots (optional). Names TO VERIFY.
 */
export const BONUS: readonly Subject[] = [
  { id: "fish_kite", type: "bonus", landscape: "meadow", x: 0.52, y: 0.14, w: 0.08, h: 0.05, depth: 0.05 },
  { id: "dog", type: "bonus", landscape: "meadow", x: 0.4, y: 0.84, w: 0.07, h: 0.05, depth: 1 },
  { id: "beehives", type: "bonus", landscape: "meadow", x: 0.92, y: 0.68, w: 0.06, h: 0.05, depth: 0.6 },
  { id: "sailboat", type: "bonus", landscape: "coast", x: 0.46, y: 0.64, w: 0.06, h: 0.08, depth: 0.2 },
  { id: "dragon_kite", type: "bonus", landscape: "coast", x: 0.3, y: 0.12, w: 0.09, h: 0.06, depth: 0.05 },
  { id: "sandcastle", type: "bonus", landscape: "coast", x: 0.7, y: 0.86, w: 0.07, h: 0.05, depth: 1 },
  { id: "box_kite", type: "bonus", landscape: "summit", x: 0.8, y: 0.14, w: 0.06, h: 0.07, depth: 0.05 },
  { id: "goats", type: "bonus", landscape: "summit", x: 0.38, y: 0.84, w: 0.1, h: 0.05, depth: 1 },
  { id: "hut", type: "bonus", landscape: "summit", x: 0.86, y: 0.64, w: 0.07, h: 0.08, depth: 0.55 },
];

export const BONUS_NAMES: Record<string, string> = {
  fish_kite: "a fish-shaped kite",
  dog: "a dog with a ball",
  beehives: "the beehives",
  sailboat: "a red sailboat",
  dragon_kite: "a dragon kite",
  sandcastle: "a sandcastle",
  box_kite: "a box kite",
  goats: "the mountain goats",
  hut: "the mountain hut",
};

export const wondersOf = (l: Landscape): Subject[] => WONDERS.filter((s) => s.landscape === l);

/** Everything the camera can photograph in a landscape: its two wonders and its three bonus subjects. */
export const subjectsOf = (l: Landscape): Subject[] => [...wondersOf(l), ...BONUS.filter((s) => s.landscape === l)];

export const WONDER_COUNT = WONDERS.length;

/** Bonus slots per landscape in the album (spec §2). */
export const BONUS_SLOTS = 3;

/** A subject's name as the player reads it. */
export const subjectName = (id: string): string => WONDER_NAMES[id] ?? BONUS_NAMES[id] ?? id.replace(/_/g, " ");
