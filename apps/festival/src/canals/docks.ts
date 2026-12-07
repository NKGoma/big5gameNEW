import type { DockId } from "@little-worlds/schema";

/** Dock names as shown on the map and in the keyboard list (PRD §4.3). */
export const DOCK_LABELS: Record<DockId, string> = {
  square: "Square",
  lanterns: "Lanterns",
  boat_pond: "Boat pond",
  music: "Music",
  painting: "Painting",
  picnic: "Picnic",
  railway: "Miniature railway",
  lily_pond: "Lily pond",
  willow_bend: "Willow bend",
};

/**
 * Attraction docks open in this build: the square and the three day 1 MVP attractions (PRD §15,
 * F2). Music, Painting and the railway come with F4; until then their places on the map are plain
 * canal bends.
 */
export const OPEN_DOCKS: readonly DockId[] = ["square", "lanterns", "boat_pond", "picnic"];

/** The quiet docks (PRD §4.1): as pretty and as long-lasting as attractions, nobody else there. */
export const QUIET_DOCKS: readonly DockId[] = ["lily_pond", "willow_bend"];

/** Every dock on the day 1 map. */
export const MAP_DOCKS: readonly DockId[] = [...OPEN_DOCKS, ...QUIET_DOCKS];

/** The keyboard list of destinations: fixed alphabetical order of the names (PRD §4.2). */
export function docksAlphabetical(docks: readonly DockId[] = OPEN_DOCKS): DockId[] {
  return [...docks].sort((a, b) => DOCK_LABELS[a].localeCompare(DOCK_LABELS[b], "en"));
}
