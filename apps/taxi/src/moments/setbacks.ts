import { createStore } from "zustand/vanilla";
import { LANE, progressOn } from "../city/geometry.ts";
import { pointAt } from "../city/plan.ts";
import { momentOf } from "../script/script.ts";
import type { ShiftSystem } from "../shift/shift.ts";
import { STEP_S, forwardSpeed } from "../sim/car.ts";
import type { Schedule } from "./schedule.ts";
import type { MomentDeps } from "./types.ts";

export interface SetbackState {
  /** Why the cab stands still or crawls. One calm line for all of them. */
  now: "jam" | "flat" | "slow" | null;
}
/** The first car of the queue stands this far ahead when it comes into view. */
const QUEUE_AHEAD = 620;
const GAPS = [0, 82, 170];
/** Without driving up to the queue, the cab is part of it after this long. */
const QUEUE_WAIT = 6;
const RECOVERY_MS = 10_000;

/**
 * The jam and the flat tire (v2 PRD §8.2): the cab stands still for exactly as long as the config says.
 * The keys work, are counted and change nothing. Then it drives as before.
 */
export function createSetbacks(d: MomentDeps, schedule: Schedule) {
  const { world: w, view } = d;
  const store = createStore<SetbackState>()(() => ({ now: null }));
  let due: { fare: number; type: "jam" | "flat"; since: number; queueAt: number | null } | null = null;
  let stuck: { fare: number; type: "jam" | "flat"; s: number; startedAt: number; presses: number[] } | null = null;
  let after: { fare: number; type: "jam" | "flat"; durationMs: number; presses: number[]; freeAt: number } | null = null;
  let queue: { at: number; speed: number } | null = null; // the last car of the queue along the route
  let until = -1; // the slow stretch or the open lane

  schedule.plan((fare) => {
    const m = momentOf(fare, "setback");
    return m
      ? [
          {
            atS: m.atS,
            run() {
              due = { fare, type: m.setback, since: w.t, queueAt: null };
            },
          },
        ]
      : [];
  });

  const here = () => {
    const path = view.lines[0]?.path;
    return path ? { path, s: progressOn(path, w.car.x, w.car.y).s } : null;
  };
  const anyKey = () => Object.values(w.input).some(Boolean);
  function release(recoveryMs: number | null) {
    if (!after) return;
    const { fare, type, durationMs, presses } = after;
    after = null;
    d.logger.log("setback_end", {
      fare,
      type,
      durationMs,
      keyPresses: presses.reduce((a, b) => a + b, 0),
      pressesPerS: presses.slice(0, 20),
      recoveryMs,
    });
  }
  function start() {
    const { fare, type } = due!;
    due = null;
    w.stuck = true;
    stuck = { fare, type, s: 0, startedAt: d.now(), presses: [] };
    store.setState({ now: type });
    d.logger.log("setback_start", { fare, type, plannedMs: d.config.setbackMs[type] });
    d.opportunities.encounter({ opportunityId: `setback:${fare}`, kind: "setback", context: { fare, type } });
    if (type === "flat") {
      d.sounds.work("flat");
      const side = w.car.heading + Math.PI / 2;
      const x = w.car.x + Math.cos(side) * 34 - Math.cos(w.car.heading) * 16;
      const y = w.car.y + Math.sin(side) * 34 - Math.sin(w.car.heading) * 16;
      view.others = [{ look: 9, x, y, angle: side + Math.PI, walking: false, waving: false }];
    }
  }
  /** The cars ahead: the queue of the jam, or slow traffic that keeps its distance. */
  function drawQueue(dt: number) {
    if (!queue) return;
    const h = here();
    if (!h || (queue.speed > 0 && queue.at - h.s > 1500)) {
      queue = null;
      view.queue = [];
      return;
    }
    if (queue.speed > 0) {
      queue.speed = Math.min(620, queue.speed + 260 * dt);
      queue.at += queue.speed * dt;
    }
    view.queue = GAPS.map((gap) => {
      const p = pointAt(h.path.pts, h.path.cum, queue!.at + gap);
      return {
        x: p.x - Math.sin(p.angle) * LANE,
        y: p.y + Math.cos(p.angle) * LANE,
        angle: p.angle,
        braking: queue!.speed > 0 ? 0 : 1,
      };
    });
  }
  const system: ShiftSystem = {
    arrived() {
      due = null;
      queue = null;
      view.queue = [];
      until = -1;
      w.pace = 1;
      view.fastLane = false;
      release(null);
      if (!stuck) store.setState({ now: null });
    },
    step(dt) {
      if (due && !w.stuck && !w.hold) {
        const h = here();
        if (due.type === "flat" || !h) start();
        else {
          if (due.queueAt === null) {
            due.queueAt = h.s + QUEUE_AHEAD;
            queue = { at: due.queueAt, speed: 0 };
          }
          const v = Math.max(0, forwardSpeed(w.car));
          if (due.queueAt - h.s < 84 + (v * v) / 1750 || w.t - due.since > QUEUE_WAIT) start();
        }
      }
      if (stuck) {
        stuck.s += STEP_S;
        if (stuck.s >= d.config.setbackMs[stuck.type] / 1000 - STEP_S / 2) {
          const { fare, type, startedAt, presses } = stuck;
          stuck = null;
          w.stuck = false;
          store.setState({ now: null });
          if (type === "flat") view.others = [];
          else if (queue) queue.speed = 180;
          after = { fare, type, durationMs: Math.round(d.now() - startedAt), presses, freeAt: d.now() };
          if (anyKey()) release(0);
        }
      } else if (after) {
        const ms = d.now() - after.freeAt;
        if (anyKey()) release(Math.round(ms));
        else if (ms * d.config.timeScale >= RECOVERY_MS) release(null);
      }
      if (until > 0 && w.t >= until) {
        until = -1;
        w.pace = 1;
        view.fastLane = false;
        if (queue) queue.speed = 180;
        if (store.getState().now === "slow") store.setState({ now: null });
      }
      if (queue && store.getState().now === "slow") queue.at = (here()?.s ?? 0) + 110;
      drawQueue(dt);
    },
  };
  return {
    store,
    system,
    /** The cab is on its way into one: the queue is ahead, but the cab still rolls. */
    pending: () => due !== null,
    /** A driving key went down. While the cab stands still it is counted, second by second. */
    press() {
      if (!stuck) return;
      const second = Math.floor(stuck.s);
      while (stuck.presses.length <= second) stuck.presses.push(0);
      stuck.presses[second]!++;
    },
    /** A slow stretch: the cab crawls behind other cars. */
    slow(seconds: number) {
      until = w.t + seconds;
      w.pace = 0.3;
      queue = { at: (here()?.s ?? 0) + 110, speed: 0 };
      store.setState({ now: "slow" });
    },
    /** A second lane opens: the cab runs a little faster on it. */
    fast(seconds: number) {
      until = w.t + seconds;
      w.pace = 1.3;
      view.fastLane = true;
    },
  };
}
export type Setbacks = ReturnType<typeof createSetbacks>;
