import type { Cab } from "@little-worlds/schema";
import type { Path } from "../city/plan.ts";
import type { Approach } from "../sim/lights.ts";

/**
 * What the shift asks the renderer to show besides the city itself. The renderer only reads this;
 * nothing is logged there.
 */
export interface SceneView {
  cab: Cab;
  /** GPS lines on the street, the main one last. */
  lines: { path: Path; main: boolean }[];
  /** The stop to drive to. */
  target: { x: number; y: number; angle: number } | null;
  /** This fare's passengers while they are outside the cab. */
  guests: Guest[];
  /** Other people of the script at the roadside. */
  others: Guest[];
  /** 0 (morning) to 1 (evening): by the number of fares driven, the same for every player. */
  dayTime: number;
  /** The traffic light ahead of the cab. */
  light: Approach | null;
  /** Places with something to do for a while: the lost-and-found box. */
  /** The car that cuts in. */
  cutter: { x: number; y: number; angle: number; braking: number } | null;
  /** Cars in front of the cab, in a jam or on a slow stretch. */
  queue: { x: number; y: number; angle: number; braking: number }[];
  /** The second lane is open: the line on the street runs faster. */
  fastLane: boolean;
  /** Until this city time a hand waves out of the cab's window. */
  waveUntil: number;
  /** Somebody waits by the road ahead: the camera shows more of the street. */
  lookout: boolean;
  /**
   * What the screen shows of the city (written by the renderer; null without one): how far the middle is
   * from the cab, so that it holds between two pictures however slowly they come, and half its size.
   */
  frame: { dx: number; dy: number; hw: number; hh: number } | null;
  markers: { kind: "box"; x: number; y: number }[];
}
export interface Guest {
  look: number;
  /** Standing at the curb, or walking between the curb and the cab. */
  x: number;
  y: number;
  angle: number;
  walking: boolean;
  waving: boolean;
  /** Heavy bags beside them. */
  bags?: boolean;
}

export const emptyView = (cab: Cab): SceneView => ({
  cab,
  lines: [],
  target: null,
  guests: [],
  others: [],
  dayTime: 0,
  light: null,
  cutter: null,
  queue: [],
  fastLane: false,
  waveUntil: -1,
  lookout: false,
  frame: null,
  markers: [],
});

/** Half the picture's size on a usual screen, for a game that runs without one. */
const USUAL = { hw: 760, hh: 430 };
/** Is this place on the screen, and not just at its edge? */
export function onScreen(view: SceneView, car: { x: number; y: number; vx: number; vy: number }, x: number, y: number): boolean {
  const f = view.frame ?? { dx: car.vx * 0.42, dy: car.vy * 0.36, ...USUAL };
  return Math.abs(x - car.x - f.dx) < f.hw - 45 && Math.abs(y - car.y - f.dy) < f.hh - 45;
}
