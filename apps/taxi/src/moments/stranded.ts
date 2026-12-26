import { STRANDED, placeAt, type Place } from "../city/plan.ts";
import { COPY } from "../copy.ts";
import { MESSAGES } from "../data.ts";
import type { Guest } from "../render/view.ts";
import { momentOf } from "../script/script.ts";
import { TIMES, curb, inZone, type ShiftSystem } from "../shift/shift.ts";
import { stopped } from "../sim/world.ts";
import type { CabAction } from "./actions.ts";
import type { MomentDeps } from "./types.ts";

/** Close enough to see who stands there. */
const IN_VIEW = 900;
/** This far past the person with the bags, the player has driven on. */
const PASSED = 260;

type Rider = "person" | "bonus";
type Now =
  | { is: "nothing" }
  /** Neither has been seen yet, the person is in view, or the cab has driven past. */
  | { is: "coming" | "seen" | "passed" }
  /** Getting in: the cab stands still. */
  | { is: "boarding"; who: Rider; from: number }
  | { is: "riding"; who: Rider }
  | { is: "leaving"; who: Rider; from: number };

/**
 * Somebody with heavy bags, and a bonus passenger one block further down the same street (v2 PRD §7).
 * Whoever gets in rides to the same spot on the way to the pickup, with the same two stops: the only
 * difference is the bonus.
 */
export function createStranded(d: MomentDeps) {
  const { world: w, view } = d;
  let now: Now = { is: "nothing" };
  let fare = 0;
  let at: (typeof STRANDED)[number] | null = null;
  let seenAt = 0;
  let person: Guest | null = null;
  let bonus: Guest | null = null;

  const standing = (p: Place, look: number, bags: boolean): Guest => {
    const c = curb(p);
    return { look, x: c.x, y: c.y, angle: c.angle - Math.PI / 2, walking: false, waving: true, bags };
  };
  const show = () => (view.others = [person, bonus].filter((g) => g !== null));
  /** How far the cab is past a place, along the street; -Infinity on another street. */
  const past = (p: Place) => {
    const q = placeAt(p);
    const dx = w.car.x - q.x;
    const dy = w.car.y - q.y;
    return Math.hypot(dx, dy) > 1300 ? -Infinity : dx * Math.cos(q.angle) + dy * Math.sin(q.angle);
  };
  const decide = (helped: boolean) =>
    d.logger.log("stranded_choice", {
      fare,
      id: at!.id,
      helped,
      tokensForgone: helped ? d.config.strandedBonus : 0,
      latencyMs: Math.round(d.now() - seenAt),
    });
  const board = (who: Rider) => {
    now = { is: "boarding", who, from: w.t };
    w.stuck = true;
  };

  const action: CabAction = {
    id: "lift",
    label: COPY.actions.lift,
    seconds: 0.01,
    here: () => now.is === "seen" && inZone(w, at!.person, 150),
    done() {
      decide(true);
      board("person");
    },
  };

  const system: ShiftSystem = {
    approach(f) {
      const m = momentOf(f, "stranded");
      if (!m) return;
      fare = f;
      at = STRANDED.find((s) => s.id === m.id)!;
      person = standing(at.person, at.looks[0], true);
      bonus = standing(at.bonus, at.looks[1], false);
      now = { is: "coming" };
      show();
    },
    /** Another way round led to the pickup without the spot: whoever sits in the cab gets out here. */
    pickup() {
      if (now.is === "seen") decide(false);
      if (now.is === "riding" && now.who === "bonus") d.shift.pay(d.config.strandedBonus, "bonus_pickup");
      now = { is: "nothing" };
      person = bonus = null;
      show();
    },
    step() {
      if (!at) return;
      switch (now.is) {
        case "coming": {
          const p = past(at.person);
          if (p < -IN_VIEW || p > 0) return;
          now = { is: "seen" };
          seenAt = d.now();
          d.logger.log("stranded_offer", { fare, id: at.id, bonus: d.config.strandedBonus });
          d.opportunities.encounter({ opportunityId: `stranded:${fare}`, kind: "stranded", context: { fare, id: at.id } });
          d.shift.dispatch(MESSAGES.stranded.offer.text, MESSAGES.stranded.offer.id);
          return;
        }
        case "seen":
          if (past(at.person) < PASSED) return;
          now = { is: "passed" };
          decide(false);
          return;
        case "passed":
          if (inZone(w, at.bonus)) board("bonus");
          return;
        case "boarding": {
          if (!stopped(w)) {
            now.from = w.t;
            return;
          }
          const guest = now.who === "person" ? person : bonus;
          const k = (w.t - now.from) / TIMES.walkIn;
          if (guest && k < 1) {
            const c = curb(now.who === "person" ? at.person : at.bonus);
            guest.x = c.x + (w.car.x - c.x) * k;
            guest.y = c.y + (w.car.y - c.y) * k;
            guest.angle = Math.atan2(w.car.y - c.y, w.car.x - c.x);
            guest.walking = true;
            guest.waving = false;
          } else if (guest) {
            if (now.who === "person") person = null;
            else bonus = null;
            d.sounds.door();
            show();
          }
          if (w.t - now.from < TIMES.boarding) return;
          const { who } = now;
          if (who === "person") {
            bonus = null;
            show();
            d.shift.dispatch(MESSAGES.stranded.gone.text, MESSAGES.stranded.gone.id);
          }
          d.shift.say(COPY.riders[who], [COPY.riderIn[who]]);
          w.stuck = false;
          now = { is: "riding", who };
          return;
        }
        case "riding":
          if (!inZone(w, at.drop)) return;
          now = { is: "leaving", who: now.who, from: w.t };
          w.stuck = true;
          return;
        case "leaving": {
          if (!stopped(w)) {
            now.from = w.t;
            return;
          }
          if (w.t - now.from < TIMES.boarding) return;
          const c = curb(at.drop, 40);
          const out: Guest = {
            ...standing(at.drop, at.looks[now.who === "person" ? 0 : 1], now.who === "person"),
            x: c.x,
            y: c.y,
          };
          if (now.who === "person") person = out;
          else bonus = out;
          show();
          d.sounds.door();
          d.shift.say(COPY.riders[now.who], [COPY.riderOut]);
          if (now.who === "bonus") d.shift.pay(d.config.strandedBonus, "bonus_pickup");
          w.stuck = false;
          now = { is: "nothing" };
          at = null;
          return;
        }
        default:
          return;
      }
    },
  };
  return { action, system };
}
