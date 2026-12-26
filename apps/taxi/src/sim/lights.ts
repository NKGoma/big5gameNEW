import { LIGHTS, edgeId, type NodeId } from "../city/plan.ts";
import { ROAD_HALF } from "../city/geometry.ts";
import type { World } from "./world.ts";
import { STEP_S, forwardSpeed, speedOf, turnTo } from "./car.ts";

/**
 * Traffic lights (v2 PRD §6.5), scripted for the cab: on every leg of the shift the first light turns
 * red ahead of it, the second stays green, the third turns red, and so on. Both routes of a fare have
 * equally many, so every player meets the same. Nothing happens to a cab that drives on.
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
}

/** The light reacts this far ahead of the cab. */
const REACTS = 820;
const AMBER_S = 1.2;
const RED_S = 5.2;
/** The line at the entry of a crossing, from its middle. */
export const LINE = ROAD_HALF + 62;
/** The stretch before the line on which speed and stopping count. */
const STRETCH = 320;
/** Standing still for this long is a stop. */
const STOP_S = 0.4;

export function createLights() {
  let count = 0; // lights met on this leg
  let now: (Approach & { since: number; top: number; still: number; stopped: boolean }) | null = null;

  /** Which crossing the cab drives toward, and how far it is. */
  function ahead(w: World): { node: NodeId; from: NodeId; d: number } | null {
    const r = w.road;
    if (!r) return null;
    const toB = Math.abs(turnTo(w.car.heading, r.angle)) < Math.PI / 2;
    return toB ? { node: r.edge.b, from: r.edge.a, d: r.edge.length - r.s } : { node: r.edge.a, from: r.edge.b, d: r.s };
  }

  return {
    /** The light ahead of the cab, if it has one. */
    get ahead(): Approach | null {
      return now;
    },
    /** A new leg of the shift: the count starts again. */
    leg() {
      count = 0;
      now = null;
    },
    step(w: World, onAhead: (a: Approach) => void, onPassed: (p: Passed) => void) {
      if (now) {
        const e = w.road?.edge;
        const mine = e?.id === edgeId(now.from, now.node);
        const s = mine ? (e.b === now.node ? e.length - w.road!.s : w.road!.s) : 0;
        if (mine) now.distance = Math.max(0, s - LINE);
        if (now.red) {
          const t = w.t - now.since;
          now.color = t < AMBER_S ? "amber" : t < AMBER_S + RED_S ? "red" : "green";
        }
        if (mine && s < LINE + STRETCH && !w.hold && !w.stuck) {
          now.top = Math.max(now.top, speedOf(w.car));
          now.still = Math.abs(forwardSpeed(w.car)) < 12 ? now.still + STEP_S : 0;
          if (now.still > STOP_S) now.stopped = true; // not just a knock against another car
        }
        if (!mine && now.distance > 260)
          now = null; // left the street at its other end
        else if (s < LINE) {
          onPassed({ node: now.node, red: now.red, color: now.color, approachSpeed: Math.round(now.top), stopped: now.stopped });
          now = null;
        } else if (s > REACTS + 200) now = null; // turned round
        return;
      }
      const a = ahead(w);
      if (!a || !LIGHTS.has(a.node) || a.d > REACTS || a.d < LINE + 90 || speedOf(w.car) < 20) return;
      count++;
      const red = count % 2 === 1;
      now = {
        node: a.node,
        from: a.from,
        red,
        color: red ? "amber" : "green",
        distance: a.d - LINE,
        since: w.t,
        top: 0,
        still: 0,
        stopped: false,
      };
      onAhead(now);
    },
  };
}
export type Lights = ReturnType<typeof createLights>;
