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
  markers: [],
});
