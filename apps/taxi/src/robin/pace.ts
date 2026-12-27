import { progressOn } from "../city/geometry.ts";
import { OFFICES, nodePoint, placeAt } from "../city/plan.ts";
import { BEFORE_STOP_S, QUIET_S } from "./quiet.ts";
import type { Backseat } from "../moments/backseat.ts";
import type { CutOff } from "../moments/cutoff.ts";
import type { Messages } from "../moments/messages.ts";
import type { Prompts } from "../moments/prompts.ts";
import type { Schedule } from "../moments/schedule.ts";
import type { Setbacks } from "../moments/setbacks.ts";
import type { Stranded } from "../moments/stranded.ts";
import type { Shift, ShiftSystem } from "../shift/shift.ts";
import type { World } from "../sim/world.ts";
import type { SceneView } from "../render/view.ts";

/** Steps and sums of seconds are not exact. */
const EPS = 0.05;
/** The cab's usual speed on an open road (px/s): how soon it will be somewhere. */
const CRUISE = 400;
/** So close to the way that the way leads past it. */
const ON_THE_WAY = 160;

/**
 * When Robin may speak: at least `QUIET_S` after the last dispatch line, fork, stranded person, cut-off,
 * setback, passenger short of money, forgotten item, pickup, drop-off or break, and before the next one.
 * What lies ahead is estimated from the way that is left. It only looks; it changes nothing.
 */
export function createPace(d: {
  world: World;
  view: SceneView;
  shift: Shift;
  schedule: Schedule;
  prompts: Prompts;
  setbacks: Setbacks;
  cutoff: CutOff;
  backseat: Backseat;
  stranded: Stranded;
  messages: Messages;
}) {
  let last = 0;
  let was = { dispatch: null as string | null, stage: "", left: null as string | null };
  const mark = () => (last = d.world.t);

  /** Seconds until the cab is at a place on its way; Infinity when the way does not lead there. */
  function until(q: { x: number; y: number }): number {
    const path = d.view.lines[0]?.path;
    if (!path) return 0;
    const there = progressOn(path, q.x, q.y);
    const { s } = progressOn(path, d.world.car.x, d.world.car.y);
    return there.d < ON_THE_WAY && there.s > s ? (there.s - s) / CRUISE : Infinity;
  }
  /** Seconds until the next stop, and until the next other thing. */
  function ahead(): { stop: number; other: number } {
    const none = { stop: 0, other: 0 };
    const { stage, routes } = d.shift.store.getState();
    if (!["to_pickup", "driving", "to_diner"].includes(stage) || routes?.choice === null) return none;
    if (d.setbacks.pending() || d.cutoff.pending()) return none;
    const path = d.view.lines[0]?.path;
    const { item, ways } = d.backseat.store.getState();
    if (!path) return none;
    let stop = (path.length - progressOn(path, d.world.car.x, d.world.car.y).s) / CRUISE;
    if (d.view.lines.length > 1) {
      // two lines, one of them past the lost-and-found office: only well before they part, like before a stop
      const corner = ways && !ways.behind ? until(nodePoint(ways.corner)) : Infinity;
      if (corner === Infinity) return none;
      stop = Math.min(stop, corner);
    }
    const places = [...d.stranded.ahead(), ...(item ? OFFICES : [])].map(placeAt);
    return { stop, other: Math.min(d.schedule.next() - d.world.t, ...places.map(until)) };
  }
  const system: ShiftSystem = {
    chosen: () => void mark(),
    delivered: () => void mark(),
    parked: () => void mark(),
    step() {
      const s = d.shift.store.getState();
      const { left } = d.backseat.store.getState();
      if (s.dispatch !== was.dispatch && s.dispatch !== null) mark();
      if (s.stage !== was.stage && ["boarding", "driving", "at_diner"].includes(s.stage)) mark();
      if (left !== was.left && left !== null) mark();
      was = { dispatch: s.dispatch, stage: s.stage, left };
      const asked = d.prompts.store.getState().prompt?.id;
      if (asked === "cutoff" || asked === "short") mark();
      if (d.setbacks.store.getState().now !== null || d.stranded.boarding()) mark();
    },
  };
  return {
    system,
    since: () => d.world.t - last,
    /** The time around an uncertain message of dispatch's, which is kept free of Robin altogether. */
    nearMessage: () => d.messages.near(),
    quiet() {
      if (d.messages.near()) return false;
      if (d.world.t - last < QUIET_S - EPS || d.prompts.store.getState().prompt !== null) return false;
      const { stop, other } = ahead();
      return stop >= BEFORE_STOP_S - EPS && other >= QUIET_S - EPS;
    },
  };
}
export type Pace = ReturnType<typeof createPace>;
