import { LIGHTS, edgeId, type NodeId } from "../city/plan.ts";
import { ROAD_HALF } from "../city/geometry.ts";
import type { World } from "./world.ts";
import { STEP_S, forwardSpeed, speedOf, turnTo } from "./car.ts";

/**
 * Traffic lights (v2 PRD §6.5), scripted for the cab: every light turns red ahead of it. Both routes of
 * a fare have equally many, so every player meets the same. Once passed, a light stays green until the
 * next leg of the shift, so that a detour or a wrong turn adds none. The other cars keep to the lamps and queue at red
 * (`traffic.ts`). Nothing happens to a cab that drives on.
 */
export type LampColor = "green" | "amber" | "red";
export interface Approach {
  node: NodeId;
  /** The crossing the cab comes from. */
  from: NodeId;
  red: boolean;
  color: LampColor;
  /** How far to the line. */
  distance: number;
}
export interface Passed {
  node: NodeId;
  red: boolean;
  color: LampColor;
  /** The highest speed over the last stretch before the line. */
  approachSpeed: number;
  stopped: boolean;
  /** The most cars that stood between the cab and the line. */
  carsAhead: number;
}

/** The light changes this far ahead of the cab, so that cars are waiting when the cab comes. */
const CHANGES = 1500;
/** The cab has met the light from here on; a red one lasts `AMBER_S + RED_S` from that moment. */
const REACTS = 820;
const AMBER_S = 1.2;
const RED_S = 5.2;
/** A cab that stops far away does not keep it red for ever. */
const LONGEST_S = 24;
/** The line at the entry of a crossing, from its middle. */
export const LINE = ROAD_HALF + 62;
/** Other cars wait with their nose here. */
export const CARS_WAIT = LINE + 46;
/** The stretch before the line on which speed and stopping count. */
const STRETCH = 320;
/** Standing still for this long is a stop. */
const STOP_S = 0.4;

/** Which streets a crossing's lamps stand for: up and down the map, or across. */
const upright = (node: NodeId, from: NodeId) => node[0] === from[0];
/** What a crossing shows: the way the cab comes (`axis`) and the other one take turns. */
interface Cycle {
  axis: boolean;
  /** Since when, and whether it turns red for that way; `until`: green again (null: when the cab is near). */
  since: number;
  red: boolean;
  until: number | null;
}

export function createLights() {
  const passed = new Set<NodeId>(); // on this leg
  let now: (Approach & { met: boolean; top: number; still: number; stopped: boolean; cars: number }) | null = null;
  const cycles = new Map<NodeId, Cycle>();
  let t = 0;

  function colorFor(node: NodeId, from: NodeId): LampColor {
    const c = cycles.get(node);
    const mine = upright(node, from);
    if (!c) return mine ? "green" : "red";
    const s = t - c.since;
    const left = (c.until ?? Infinity) - t;
    if (!c.red || left <= 0) return mine === c.axis ? "green" : "red";
    if (mine === c.axis) return s < AMBER_S ? "amber" : "red";
    return s < AMBER_S + 0.4 ? "red" : left < 0.4 ? "red" : left < AMBER_S + 0.4 ? "amber" : "green";
  }

  /** Which crossing the cab drives toward, and how far it is. */
  function ahead(w: World): { node: NodeId; from: NodeId; d: number } | null {
    const r = w.road;
    if (!r) return null;
    const toB = Math.abs(turnTo(w.car.heading, r.angle)) < Math.PI / 2;
    return toB ? { node: r.edge.b, from: r.edge.a, d: r.edge.length - r.s } : { node: r.edge.a, from: r.edge.b, d: r.s };
  }
  /** Cars that stand in the cab's lane between it and the line. */
  function carsAhead(w: World, distance: number): number {
    const { x, y, heading } = w.car;
    const [ux, uy] = [Math.cos(heading), Math.sin(heading)];
    let n = 0;
    for (const v of w.traffic) {
      if (!v.on || Math.abs(v.x - x) > 500 || Math.abs(v.y - y) > 500) continue;
      const on = (v.x - x) * ux + (v.y - y) * uy;
      const beside = Math.abs(-(v.x - x) * uy + (v.y - y) * ux);
      if (on > 20 && on < distance + 60 && beside < 60 && v.braking > 0.5 && Math.cos(v.angle - heading) > 0.7) n++;
    }
    return n;
  }

  return {
    /** The light ahead of the cab, if it has one. */
    get ahead(): Approach | null {
      return now?.met ? now : null;
    },
    /** The lamp at a crossing for whoever comes from another one. */
    colorFor,
    /** A new leg of the shift: every light turns red again. */
    leg() {
      passed.clear();
      now = null;
    },
    step(w: World, onAhead: (a: Approach) => void, onPassed: (p: Passed) => void) {
      t = w.t;
      if (now) {
        const e = w.road?.edge;
        const mine = e?.id === edgeId(now.from, now.node);
        const s = mine ? (e.b === now.node ? e.length - w.road!.s : w.road!.s) : 0;
        if (mine) now.distance = Math.max(0, s - LINE);
        now.color = colorFor(now.node, now.from);
        if (mine && !now.met && s <= REACTS) {
          now.met = true;
          const c = cycles.get(now.node)!;
          if (c.red) c.until = t + AMBER_S + RED_S;
          onAhead(now);
        }
        if (mine && s < LINE + STRETCH && !w.hold && !w.stuck) {
          now.top = Math.max(now.top, speedOf(w.car));
          now.still = Math.abs(forwardSpeed(w.car)) < 12 ? now.still + STEP_S : 0;
          if (now.still > STOP_S) now.stopped = true; // not just a knock against another car
          if (w.tick % 12 === 0) now.cars = Math.max(now.cars, carsAhead(w, now.distance));
        }
        if (!mine && now.distance > 260)
          now = null; // left the street at its other end
        else if (s < LINE) {
          if (now.met) {
            passed.add(now.node);
            onPassed({
              node: now.node,
              red: now.red,
              color: now.color,
              approachSpeed: Math.round(now.top),
              stopped: now.stopped,
              carsAhead: now.cars,
            });
          }
          now = null;
        } else if (s > CHANGES + 200) now = null; // turned round
        return;
      }
      const a = ahead(w);
      if (!a || !LIGHTS.has(a.node)) return;
      const axis = upright(a.node, a.from);
      const c = cycles.get(a.node);
      // still out of sight: green for the street the cab is on
      if (a.d > CHANGES && (!c || c.axis !== axis)) cycles.set(a.node, { axis, since: t, red: false, until: 0 });
      if (a.d > CHANGES || a.d < LINE + 90 || speedOf(w.car) < 20) return;
      const red = !passed.has(a.node);
      const shown = colorFor(a.node, a.from);
      // a light that is red for this way already stays so; a green one comes after a moment
      if (red) cycles.set(a.node, { axis, since: shown === "green" ? t : t - AMBER_S, red, until: t + LONGEST_S });
      else if (shown !== "green") cycles.set(a.node, { axis, since: t - AMBER_S, red: true, until: t + AMBER_S });
      else cycles.set(a.node, { axis, since: t, red, until: 0 });
      now = {
        node: a.node,
        from: a.from,
        red,
        color: colorFor(a.node, a.from),
        distance: a.d - LINE,
        met: false,
        top: 0,
        still: 0,
        stopped: false,
        cars: 0,
      };
    },
  };
}
export type Lights = ReturnType<typeof createLights>;
