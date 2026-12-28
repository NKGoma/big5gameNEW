import { STRANDED, drivePath, farePlan, makePath, placeAt, type Place } from "../city/plan.ts";
import { COPY } from "../copy.ts";
import { MESSAGES } from "../data.ts";
import { onScreen, type Guest } from "../render/view.ts";
import { momentOf } from "../script/script.ts";
import { TIMES, curb, inZone, type ShiftSystem } from "../shift/shift.ts";
import { stopped } from "../sim/world.ts";
import type { CabAction } from "./actions.ts";
import type { MomentDeps } from "./types.ts";

/** The camera shows more of the street from here on. */
const LOOKOUT = 1700;
/** On the screen for this long, and the player has met them: a glimpse at its edge does not count. */
const SEEN_S = 0.25;
/** This far past the person with the bags, the player has driven past. */
const PASSED = 100;
/** Then the lift can still be given for this long: long enough to brake and turn round. */
export const STILL_S = 15;

type Rider = "person" | "bonus";
type Now =
  | { is: "nothing" }
  /** The person has not been on the screen yet: `since` how long they are now. */
  | { is: "coming"; since: number | null }
  | { is: "seen" }
  /** Driven past; E still works until then. `back`: the player said yes and is on the way back. */
  | { is: "passed"; until: number; back: boolean }
  /** Driven on: only the bonus passenger is left. */
  | { is: "over" }
  /** Getting in: the cab stands still. */
  | { is: "boarding"; who: Rider; from: number }
  | { is: "riding"; who: Rider }
  | { is: "leaving"; who: Rider; from: number };

/**
 * Somebody with heavy bags, and a bonus passenger one block further down the same street (v2 PRD §7).
 * Whoever gets in rides to the same spot on the way to the pickup, with the same two stops: the only
 * difference is the bonus. Both wave in the same way. Whoever drives past the person can still press E for
 * a while and is led back there. A person who was never on the screen has not been met: no offer, no choice.
 */
export function createStranded(d: MomentDeps) {
  const { world: w, view } = d;
  let now: Now = { is: "nothing" };
  let fare = 0;
  let at: (typeof STRANDED)[number] | null = null;
  let seenAt = 0;
  let person: Guest | null = null;
  let bonus: Guest | null = null;
  let turnedBack = false; // the cab faces the other way once the person is in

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
    return Math.hypot(dx, dy) > 1800 ? -Infinity : dx * Math.cos(q.angle) + dy * Math.sin(q.angle);
  };
  const decide = (helped: boolean) =>
    d.logger.log("stranded_choice", {
      fare,
      id: at!.id,
      helped,
      turnedBack: helped && now.is === "passed",
      tokensForgone: helped ? d.config.strandedBonus : 0,
      latencyMs: Math.round(d.now() - seenAt),
    });
  /** Never on the screen: not met, so nothing to choose. */
  const missed = () => d.logger.log("stranded_missed", { fare, id: at!.id });
  const board = (who: Rider) => {
    now = { is: "boarding", who, from: w.t };
    w.stuck = true;
  };

  const near = () => inZone(w, at!.person, 150);
  const action: CabAction = {
    id: "lift",
    label: COPY.actions.lift,
    seconds: 0.01,
    here: () => (now.is === "seen" && near()) || (now.is === "passed" && !now.back),
    rolling: () => now.is === "passed" && !near(),
    done() {
      if (now.is === "passed" && !near()) {
        // back to the person, where the cab stops by itself; the line to the pickup comes after that
        now = { ...now, back: true };
        d.shift.goPast({ place: at!.person, rest: makePath([]) });
        d.shift.newWay();
        return;
      }
      pickUp();
    },
  };
  function pickUp() {
    const turned = now.is === "passed";
    decide(true);
    board("person");
    if (!turned) return;
    d.shift.goPast(null);
    turnedBack = true;
  }

  const system: ShiftSystem = {
    approach(f) {
      const m = momentOf(f, "stranded");
      if (!m) return;
      fare = f;
      at = STRANDED.find((s) => s.id === m.id)!;
      person = standing(at.person, at.looks[0], true);
      bonus = standing(at.bonus, at.looks[1], false);
      now = { is: "coming", since: null };
      turnedBack = false;
      show();
    },
    /** Another way round led to the pickup without the spot: whoever sits in the cab gets out here. */
    pickup() {
      if (now.is === "seen" || now.is === "passed") decide(false);
      if (now.is === "coming") missed();
      if (now.is === "riding" && now.who === "bonus") d.shift.pay(d.config.strandedBonus, "bonus_pickup");
      now = { is: "nothing" };
      person = bonus = null;
      view.lookout = false;
      show();
    },
    step() {
      if (!at) return;
      if (w.tick % 12 === 0) {
        const ahead = Math.max(past(at.person), past(at.bonus));
        const wide = (p: Place) => past(p) > -LOOKOUT && past(p) < 60;
        view.lookout = ahead > -Infinity && now.is !== "riding" && (wide(at.person) || wide(at.bonus));
      }
      switch (now.is) {
        case "coming": {
          const { x, y } = curb(at.person);
          if (inZone(w, at.bonus)) {
            missed();
            return board("bonus");
          }
          if (!onScreen(view, w.car, x, y)) {
            now.since = null;
            return;
          }
          now.since ??= w.t;
          if (w.t - now.since < SEEN_S) return;
          now = { is: "seen" };
          seenAt = d.now();
          d.logger.log("stranded_offer", { fare, id: at.id, bonus: d.config.strandedBonus });
          d.opportunities.encounter({ opportunityId: `stranded:${fare}`, kind: "stranded", context: { fare, id: at.id } });
          d.shift.dispatch(MESSAGES.stranded.offer.text, MESSAGES.stranded.offer.id);
          return;
        }
        case "seen":
          if (past(at.person) >= PASSED) now = { is: "passed", until: w.t + STILL_S, back: false };
          return;
        case "passed":
          if (now.back && near()) return pickUp();
          // the seat is taken by the other one, or the time is up
          if (inZone(w, at.bonus)) {
            decide(false);
            d.shift.goPast(null);
            return board("bonus");
          }
          if (w.t < now.until || now.back) return;
          decide(false);
          now = { is: "over" };
          return;
        case "over":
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
          if (turnedBack) {
            // facing the other way: round to the same spot as ever, and from there to the pickup
            const { approach, pickup } = farePlan(fare);
            const rest = drivePath(at.drop, approach.slice(approach.indexOf(at.drop.to)), pickup);
            d.shift.goPast({ place: at.drop, rest });
            d.shift.newWay();
          }
          return;
        }
        case "riding":
          if (!inZone(w, at.drop)) return;
          d.shift.goPast(null);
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
            waving: false,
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
  return {
    action,
    system,
    /** Somebody is getting in. */
    boarding: () => now.is === "boarding",
    /** Where somebody may still get in or out on this way. */
    ahead(): Place[] {
      if (!at) return [];
      if (now.is === "coming" || now.is === "seen") return [at.person, at.bonus];
      if (now.is === "passed") return now.back ? [at.person] : [at.bonus];
      if (now.is === "over") return [at.bonus];
      return now.is === "riding" ? [at.drop] : [];
    },
  };
}
export type Stranded = ReturnType<typeof createStranded>;
