import type { KiteDesign } from "@little-worlds/schema";

/**
 * Kite outlines in a 100 × 100 box centred on (0, 0), shared by the SVG (designer, journal) and the
 * canvas (the landscapes), so the kite looks the same everywhere.
 */
export const OUTLINES: Record<KiteDesign["shape"], [number, number][]> = {
  diamond: [
    [0, -46],
    [32, -6],
    [0, 46],
    [-32, -6],
  ],
  delta: [
    [0, -40],
    [44, 26],
    [0, 14],
    [-44, 26],
  ],
  box: [
    [-30, -36],
    [30, -36],
    [30, 36],
    [-30, 36],
  ],
  bird: [
    [0, -30],
    [22, -14],
    [48, -20],
    [26, 8],
    [0, 34],
    [-26, 8],
    [-48, -20],
    [-22, -14],
  ],
};

/** Where the tail hangs from (the bottom of the outline). */
export function tailAnchor(shape: KiteDesign["shape"]): [number, number] {
  const pts = OUTLINES[shape];
  return pts.reduce((a, b) => (b[1] > a[1] ? b : a));
}
