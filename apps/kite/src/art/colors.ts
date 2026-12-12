import type { KiteDesign } from "@little-worlds/schema";

/** The eight kite colors (all readable against the sky). */
export const KITE_HEX: Record<KiteDesign["colors"][number], string> = {
  coral: "#e8735a",
  saffron: "#f2b33d",
  leaf: "#6aa84f",
  sky: "#4f9fd8",
  indigo: "#4b5bb5",
  plum: "#8e4f8f",
  rose: "#e68bb0",
  cream: "#f6ecd2",
};

export const COLOR_NAMES: Record<KiteDesign["colors"][number], string> = {
  coral: "Coral",
  saffron: "Saffron",
  leaf: "Leaf green",
  sky: "Sky blue",
  indigo: "Indigo",
  plum: "Plum",
  rose: "Rose",
  cream: "Cream",
};

export const SHAPE_NAMES: Record<KiteDesign["shape"], string> = { diamond: "Diamond", delta: "Delta", box: "Box", bird: "Bird" };
export const TAIL_NAMES: Record<KiteDesign["tail"], string> = { ribbons: "Ribbons", bows: "Bows", streamer: "Streamer" };
export const PATTERN_NAMES: Record<KiteDesign["pattern"], string> = {
  plain: "Plain",
  stripes: "Stripes",
  dots: "Dots",
  sun: "Sun",
};

export function hexNumber(hex: string): number {
  return parseInt(hex.slice(1), 16);
}
