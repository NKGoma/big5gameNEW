import type { RobinLeg, RobinSlot, RobinTask, TaxiScript } from "@little-worlds/schema";
import { progressOn } from "../city/geometry.ts";
import { DINER, START, STRANDED, drivePath, farePlan, placeAt, routePath, type Path, type Place } from "../city/plan.ts";
import { TASKS, ROBIN } from "./data.ts";
import { QUIET_S } from "./quiet.ts";
import { balanceProblems, findVersionB } from "./versions.ts";

/** How the city is driven, fitted to the robot drivers: until it rolls, px/s with all turns, and a stop on the way. */
const NOMINAL = { startS: 1.5, speed: 400, stopS: 3 } as const;
const ENTERED = 170;
/** The estimate's own error. While it is played, src/robin/pace.ts waits for the real gap. */
const TOLERANCE_S = 0.6;
const SETBACK_S = { jam: 15, flat: 8 } as const;
/** The cut-off: until the cab rolls, until the other car has pulled in, and the time for an answer. */
const CUT_OFF_S = 10;

interface Mark {
  what: string;
  from: number;
  to: number;
}
const seconds = (px: number) => NOMINAL.startS + px / NOMINAL.speed;
const along = (path: Path, p: Place) => {
  const q = placeAt(p);
  return progressOn(path, q.x, q.y).s;
};

/** Everything of v3 PRD §10 on one leg of a fare, in the clock of that leg (`atS`). */
export function marksOf(script: TaxiScript, fare: number, leg: RobinLeg): Mark[] {
  const f = script.fares[fare - 1]!;
  const plan = farePlan(fare);
  const at = (what: string, from: number, length = 0): Mark => ({ what, from, to: from + length });
  if (leg === "approach") {
    const before = fare === 1 ? null : farePlan(fare - 1);
    const path = drivePath(before ? (before.toDiner ? DINER : before.destination) : START, plan.approach, plan.pickup);
    const stranded = f.beforePickup.find((m) => m.kind === "stranded");
    const place = STRANDED.find((s) => s.id === stranded?.id);
    const out = [at(before?.toDiner ? "the break" : "the drop-off", 0)];
    // offer, the person and the bonus passenger: until the later one of them has got in
    if (place) out.push(at("the stranded person", seconds(along(path, place.person)), (along(path, place.bonus) - along(path, place.person)) / NOMINAL.speed + NOMINAL.stopS)); // prettier-ignore
    out.push(at("the pickup", seconds(path.length) + (place ? 2 * NOMINAL.stopS : 0)));
    return out;
  }
  if (leg === "diner")
    return [at("the drop-off", 0), at("the break", seconds(drivePath(plan.destination, plan.toDiner ?? [], DINER).length))];
  const path = routePath(plan, "known");
  // the ride's clock begins with the choice
  const fork = plan.other ? seconds(along(path, { from: plan.known[0]!, to: plan.known[1]!, f: 0 }) + ENTERED) : 0;
  const out = [at("the fork", 0)];
  let held = 0;
  if (f.call) out.push(at("the dispatch call", f.call.atS));
  for (const m of f.withPassenger) {
    if (m.kind === "message") out.push(at("the message", m.atS), at("the message's end", m.atS + 20));
    else if (m.kind === "cut_off") out.push(at("the cut-off", m.atS, CUT_OFF_S));
    else {
      out.push(at(m.setback === "jam" ? "the jam" : "the flat tire", m.atS, SETBACK_S[m.setback]));
      held += SETBACK_S[m.setback];
    }
  }
  out.push(at("the drop-off", seconds(path.length) - fork + held));
  return out;
}

/** What Robin must never offer (v3 PRD §1.3): anything that is a choice of the shift. */
const BIG_FIVE =
  /\b(logbook|lost|found|umbrella|phone|scarf|tip|tips|route|way there|bags|a lift|litter|tidy|clean|voucher|seat)\b/i;

/** Every rule of v3 PRD §6, §7 and §10, for both versions of the script. An empty list means all is fine. */
export function robinProblems(script: TaxiScript, tasks: readonly RobinTask[] = TASKS): string[] {
  const { slots, versions, keep, lastFare } = script.robin;
  const bad: string[] = [];
  const need = (ok: boolean, text: string) => void (ok || bad.push(`Robin: ${text}`));
  const loadOf = (fare: number) => script.fares[fare - 1]!.type;
  const events = tasks.filter((t) => t.n !== undefined);

  need(events.length === 12, "12 scored events");
  need(slots.length === 12, "12 times for them");
  if (bad.length > 0) return bad;
  for (const v of ["A", "B"] as const)
    for (const p of balanceProblems(slots, versions[v], events, loadOf)) need(false, `version ${v}: ${p}`);
  need(versions.B.join() === findVersionB(slots, versions.A, events, loadOf).join(), "version B is not what the search finds");

  // the times are the same in both versions, so one look at them is enough
  const order = (s: RobinSlot) => s.fare * 1000 + ["approach", "ride", "diner"].indexOf(s.leg) * 100 + s.atS;
  const all = [...slots, ...lastFare];
  for (let i = 1; i < all.length; i++) {
    const [a, b] = [all[i - 1]!, all[i]!];
    need(order(b) > order(a), `the times are in order (fare ${b.fare})`);
    if (a.fare === b.fare && a.leg === b.leg) need(b.atS - a.atS >= QUIET_S, `fare ${b.fare}: two at once`);
  }
  for (const s of all) {
    const marks = marksOf(script, s.fare, s.leg);
    if (s.leg === "diner") need(farePlan(s.fare).toDiner !== null, `fare ${s.fare}: no way to the diner after it`);
    for (const m of marks)
      need(
        s.atS >= m.to + QUIET_S - TOLERANCE_S || s.atS <= m.from - QUIET_S + TOLERANCE_S,
        `fare ${s.fare}, ${s.leg} at ${s.atS} s: less than ${QUIET_S} s from ${m.what} (${m.from.toFixed(1)} to ${m.to.toFixed(1)} s)`,
      );
  }
  for (const f of script.fares) {
    const n = all.filter((s) => s.fare === f.fare).length;
    const own = [...f.beforePickup, ...f.withPassenger, ...f.atDropOff].filter((m) => m.kind !== "ride_offer").length;
    need(n <= 2, `fare ${f.fare}: at most 2 of Robin's`);
    need(own + n <= 5, `fare ${f.fare}: at most 5 moments in all`);
  }

  // the decision is made where the cab stops for the last passenger, and nothing scored comes after it
  const last = script.fares.length;
  need(keep.beforePickupOf === last, `keep or remove is asked before the pickup of fare ${last}`);
  need(marksOf(script, last, "approach").at(-1)!.from >= QUIET_S, "keep or remove at least 10 s after the drop-off before it");
  need(
    slots.every((s) => s.fare < last),
    "no scored event after keep or remove",
  );
  need(
    lastFare.every((s) => s.fare === last) && lastFare.map((s) => s.id).join() === ROBIN.lastFare.map((t) => t.id).join(),
    "the two tasks of the last fare",
  );

  for (const t of tasks) {
    need(!BIG_FIVE.test([t.title, t.ask, t.done].join(" ")), `${t.id} offers something that is a choice of the shift`);
    if (t.kind === "payment") need(t.cost === "driver", `${t.id} is not a cost of the driver's`);
    if (t.kind === "message") need(Math.abs(t.draft.length - t.other.length) <= 3, `${t.id}: two replies of equal length`);
  }
  return bad;
}
