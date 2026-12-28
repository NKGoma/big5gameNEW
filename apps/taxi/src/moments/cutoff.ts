import { LANE, progressOn } from "../city/geometry.ts";
import { pointAt } from "../city/plan.ts";
import { COPY } from "../copy.ts";
import { momentOf } from "../script/script.ts";
import type { ShiftSystem } from "../shift/shift.ts";
import { STEP_S, forwardSpeed } from "../sim/car.ts";
import { sideAt, type Prompts } from "./prompts.ts";
import type { Schedule } from "./schedule.ts";
import type { MomentDeps } from "./types.ts";

/** Waits this long at most until the cab is rolling. */
const WAIT = 2;
const ROLLING = 110;
/** The other car next to the cab, by seconds: [time, distance ahead, place across the lane]. */
const MOVE: readonly (readonly [number, number, number])[] = [
  [0, -420, -14],
  [1.1, 10, -14],
  [1.4, 78, -14],
  [1.9, 112, LANE],
  [2.6, 116, LANE],
  [7.8, 260, LANE], // in sight for as long as the question is open
  [10.2, 1700, LANE],
];
const IN_FRONT = 1.7;
const GONE = 10.2;
/** This close to a slower car in its lane it takes the middle of the street. */
const NEAR = 150;
const NEAR_FAST = 420; // while it drives off

function move(t: number) {
  const i = Math.max(
    1,
    MOVE.findIndex(([at]) => at >= t),
  );
  const [t0, a0, c0] = MOVE[i - 1]!;
  const [t1, a1, c1] = MOVE[i]!;
  const f = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
  const e = t > 7.8 ? f * f : f * f * (3 - 2 * f);
  return { ahead: a0 + (a1 - a0) * e, across: c0 + (c1 - c0) * e };
}

/**
 * A car overtakes and cuts in (v2 PRD §7). It keeps to the cab's own distance, so it never touches it or
 * slows it down; then `cutoffPromptMs` for "Honk" or "Wave", with no countdown; no answer is missing, not a
 * choice. The other driver answers neither.
 */
export function createCutOff(d: MomentDeps, schedule: Schedule, prompts: Prompts) {
  const { world: w, view } = d;
  let met = 0;
  let fare = 0;
  let from: number | null = null; // city time when it set out
  let waitFrom: number | null = null;
  let asked = false;
  let middle = 0; // 0: in its lane, 1: in the middle, passing someone

  schedule.plan((f) => {
    const m = momentOf(f, "cut_off");
    return m
      ? [
          {
            atS: m.atS,
            run() {
              fare = f;
              waitFrom = w.t;
            },
          },
        ]
      : [];
  });
  function ask() {
    asked = true;
    const wavePosition = d.balance.sides.wave[met++]!;
    d.logger.log("cutoff_offer", { fare, wavePosition });
    d.opportunities.encounter({ opportunityId: `cut_off:${fare}`, kind: "cut_off", context: { fare } });
    const honk = { id: "honk", label: COPY.cutoff.honk };
    const wave = { id: "wave", label: COPY.cutoff.wave };
    prompts.ask({
      id: "cutoff",
      who: COPY.cutoff.who,
      text: COPY.cutoff.line,
      options: wavePosition === "left" ? [wave, honk] : [honk, wave],
      seconds: d.config.cutoffPromptMs / 1000,
      done(answer, position, latencyMs) {
        const choice = (answer ?? "none") as "honk" | "wave" | "none";
        d.logger.log("cutoff_choice", {
          fare,
          choice,
          position: answer === null ? null : sideAt(position),
          latencyMs: answer === null ? null : latencyMs,
        });
        if (choice === "honk") d.sounds.honk();
        else if (choice === "wave") view.waveUntil = w.t + 1.6;
      },
    });
  }
  const system: ShiftSystem = {
    arrived() {
      from = waitFrom = null;
      view.cutter = null;
    },
    step() {
      if (waitFrom !== null && (forwardSpeed(w.car) > ROLLING || w.t - waitFrom > WAIT)) {
        waitFrom = null;
        from = w.t;
        asked = false;
        middle = 0;
      }
      if (from === null) return;
      const t = w.t - from;
      const path = view.lines[0]?.path;
      if (t > GONE || !path) {
        from = null;
        view.cutter = null;
        return;
      }
      const { ahead, across } = move(t);
      const { s } = progressOn(path, w.car.x, w.car.y);
      const p = pointAt(path.pts, path.cum, s + ahead);
      // room for the cab, wherever in the street it drives
      const q = pointAt(path.pts, path.cum, s);
      const cab = (w.car.y - q.y) * Math.cos(q.angle) - (w.car.x - q.x) * Math.sin(q.angle);
      const slower = w.traffic.some((v) => {
        const [dx, dy] = [v.x - p.x, v.y - p.y];
        const before = dx * Math.cos(p.angle) + dy * Math.sin(p.angle);
        const beside = dy * Math.cos(p.angle) - dx * Math.sin(p.angle);
        return v.on && beside > 10 && beside < 75 && before > -NEAR && before < (t > 7.8 ? NEAR_FAST : NEAR);
      });
      middle = Math.min(1, Math.max(0, middle + (slower ? STEP_S : -STEP_S) * 4));
      const side = t < 1.4 ? Math.min(across, cab - 50) : across * (1 - middle * middle * (3 - 2 * middle));
      view.cutter = {
        x: p.x - Math.sin(p.angle) * side,
        y: p.y + Math.cos(p.angle) * side,
        angle: p.angle + (t > 1.4 && t < 1.9 ? 0.22 * Math.sin(((t - 1.4) / 0.5) * Math.PI) : 0),
        braking: t > IN_FRONT && t < 2.6 ? 1 : 0,
      };
      if (!asked && t > IN_FRONT) ask();
    },
  };
  /** The other car is on its way, and has not pulled in yet. */
  return { system, pending: () => waitFrom !== null || (from !== null && !asked) };
}
export type CutOff = ReturnType<typeof createCutOff>;
