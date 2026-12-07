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

/** The square and the six attraction docks (PRD §4.1). */
export const OPEN_DOCKS: readonly DockId[] = ["square", "lanterns", "boat_pond", "music", "painting", "picnic", "railway"];

/** The quiet docks (PRD §4.1): as pretty and as long-lasting as attractions, nobody else there. */
export const QUIET_DOCKS: readonly DockId[] = ["lily_pond", "willow_bend"];

/** Every dock on the day 1 map. */
export const MAP_DOCKS: readonly DockId[] = [...OPEN_DOCKS, ...QUIET_DOCKS];

/** The keyboard list of destinations: fixed alphabetical order of the names (PRD §4.2). */
export function docksAlphabetical(docks: readonly DockId[] = OPEN_DOCKS, labels: Record<DockId, string> = DOCK_LABELS): DockId[] {
  return [...docks].sort((a, b) => labels[a].localeCompare(labels[b], "en"));
}
