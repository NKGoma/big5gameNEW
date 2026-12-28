import type { BoatDesign } from "@little-worlds/schema";

/** Six boat colors and six lantern colors (PRD §4.1), all equally warm and saturated. */
export const BOAT_HEX: Record<BoatDesign["boatColor"], string> = {
  coral: "#e0755f",
  teal: "#2f8f8a",
  sky: "#5b9bd5",
  sun: "#e8b443",
  plum: "#8e5a9b",
  cream: "#efe2c4",
};
export const LANTERN_HEX: Record<BoatDesign["lanternColor"], string> = {
  amber: "#ffb347",
  rose: "#ff8fa3",
  mint: "#8fe3b4",
  lilac: "#c3a5f5",
  gold: "#ffd84d",
  pearl: "#fff3df",
};
export const BOAT_COLOR_LABELS: Record<BoatDesign["boatColor"], string> = {
  coral: "Coral",
  teal: "Teal",
  sky: "Sky blue",
  sun: "Sunflower",
  plum: "Plum",
  cream: "Cream",
};
export const LANTERN_COLOR_LABELS: Record<BoatDesign["lanternColor"], string> = {
  amber: "Amber",
  rose: "Rose",
  mint: "Mint",
  lilac: "Lilac",
  gold: "Gold",
  pearl: "Pearl",
};
export const SAIL_LABELS: Record<BoatDesign["sail"], string> = { classic: "Classic", curved: "Curved", twin: "Twin" };

export const hexNumber = (hex: string) => parseInt(hex.slice(1), 16);
