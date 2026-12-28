import type { RobinLeg, RobinSlot, RobinTask, TaxiScript } from "@little-worlds/schema";
import { progressOn } from "../city/geometry.ts";
import {
  DINER,
  FUEL_STATIONS,
  OFFICES,
  START,
  STRANDED,
  drivePath,
  farePlan,
  itemWays,
  nodePoint,
  placeAt,
  routePath,
  type Path,
  type Place,
} from "../city/plan.ts";
import { TASKS, ROBIN } from "./data.ts";
import { MESSAGE_S, QUIET_S } from "./quiet.ts";
import { balanceProblems, findVersionB } from "./versions.ts";

/** How the city is driven, fitted to the robot drivers: until it rolls, px/s with all turns, and a stop on the way. */
const NOMINAL = { startS: 1.5, speed: 400, stopS: 3 } as const;
const ENTERED = 170;
/** The estimate's own error. While it is played, src/robin/pace.ts waits for the real gap. */
const TOLERANCE_S = 0.6;
const SETBACK_S = { jam: 15, flat: 8 } as const;
/** A fuel station: from where it is on the screen until the cab is past it. Refueling moves all that follows. */
const STATION_S = 900 / NOMINAL.speed;
/** The cut-off: until the cab rolls, until the other car has pulled in, and the time for an answer. */
const CUT_OFF_S = 10;
/** As in src/shift/shift.ts (a test compares them): the passenger walks away, and the next one gets in. */
export const STAND_S = { leaves: 2.6, boards: 1.4 } as const;
/** A question is open this long (config.robin.answerMs). */
const ANSWER_S = 8;
/** What the message itself waits at most, after a task by hand or the decision at the pickup. */
const MESSAGE_WAITS_S = 3;

const OFFICE_TURN = "the way to the office";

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

const stationOn = (id: string | undefined, path: Path): Mark[] =>
  FUEL_STATIONS.filter((s) => s.id === id).map((s) => {
    const to = seconds(along(path, s));
    return { what: "the fuel station", from: Math.max(0, to - STATION_S), to };
  });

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
    // the clock starts when the cab may leave: after a drop-off the passenger has walked away by then
    const out = [at(before?.toDiner ? "the break" : "the drop-off", before?.toDiner === null ? -STAND_S.leaves - (f.waitS ?? 0) : 0)]; // prettier-ignore
    const forgotten = script.fares[fare - 2]?.atDropOff.find((m) => m.kind === "forgotten_item");
    if (forgotten && before) {
      const office = OFFICES.find((o) => o.id === forgotten.office)!;
      const ways = itemWays(before.destination, plan.approach, plan.pickup, office);
      // where the way to the office turns off; if the cab has to turn round for it, that is at the drop-off
      if (!ways.behind) {
        const corner = nodePoint(ways.corner);
        out.push(at(OFFICE_TURN, seconds(progressOn(path, corner.x, corner.y).s)));
      }
    }
    // offer, the person and the bonus passenger: until the later one of them has got in
    if (place) out.push(at("the stranded person", seconds(along(path, place.person)), (along(path, place.bonus) - along(path, place.person)) / NOMINAL.speed + NOMINAL.stopS)); // prettier-ignore
    out.push(...stationOn(f.beforePickup.find((m) => m.kind === "fuel")?.station, path));
    out.push(at("the pickup", seconds(path.length) + (place ? 2 * NOMINAL.stopS : 0)));
    return out;
  }
  if (leg === "diner") {
    const path = drivePath(plan.destination, plan.toDiner ?? [], DINER);
    const station = stationOn(f.toDiner?.[0]?.station, path);
    return [at("the drop-off", -STAND_S.leaves), ...station, at("the break", seconds(path.length))];
  }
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

/** Seconds from the start of a leg to dispatch's uncertain message on the same fare (below zero: it was before). */
function messageAt(script: TaxiScript, fare: number, leg: RobinLeg): number | null {
  const message = script.fares[fare - 1]!.withPassenger.find((m) => m.kind === "message");
  if (!message) return null;
  const plan = farePlan(fare);
  const path = routePath(plan, "known");
  const choice = seconds(along(path, { from: plan.known[0]!, to: plan.known[1]!, f: 0 }) + ENTERED);
  if (leg === "approach") return marksOf(script, fare, leg).at(-1)!.from + STAND_S.boards + choice + message.atS;
  if (leg === "ride") return message.atS;
  return message.atS - marksOf(script, fare, "ride").at(-1)!.from - STAND_S.leaves;
}
/**
 * The windows in which the openings of the map are compared are free of Robin: nothing of Robin's, scored
 * or not, may be on in the 20 s before or after an uncertain message, the time for an answer included.
 */
function messageProblems(script: TaxiScript, moments: readonly (RobinSlot & { id: string })[]): string[] {
  const bad = moments.flatMap((s) => {
    const at = messageAt(script, s.fare, s.leg);
    const free = at === null || s.atS + ANSWER_S <= at - MESSAGE_S || s.atS >= at + MESSAGE_S;
    return free ? [] : [`fare ${s.fare}, ${s.id}: within ${MESSAGE_S} s of the message`];
  });
  // tasks by hand and the decision are at the pickup; the message waits for them, but not for long
  for (const f of script.fares) {
    const at = messageAt(script, f.fare, "approach");
    const stop = marksOf(script, f.fare, "approach").at(-1)!.from;
    if (at !== null && at - stop + MESSAGE_WAITS_S < MESSAGE_S)
      bad.push(`fare ${f.fare}: the message comes too soon after the pickup`);
  }
  return bad;
}

/**
 * After a forgotten item, the drive to the next pickup has a turn-off to the lost-and-found office. Seconds from
 * the start of that drive until the driver decides: at the turn-off, or at once if the cab has to turn round.
 */
export function officeTurnAt(script: TaxiScript, fare: number): number | null {
  const before = fare > 1 ? script.fares[fare - 2]!.atDropOff.find((m) => m.kind === "forgotten_item") : undefined;
  if (!before) return null;
  return marksOf(script, fare, "approach").find((m) => m.what === OFFICE_TURN)?.from ?? 0;
}
/** Nothing of Robin's may be on in the 10 s before that decision either, the time for an answer included. */
function turnProblems(script: TaxiScript, moments: readonly (RobinSlot & { id: string })[]): string[] {
  return script.fares.flatMap(({ fare, waitS = 0 }) => {
    const turn = officeTurnAt(script, fare);
    if (turn === null) return [];
    // the clock of the ride before it: the drop-off, the passenger leaves, the wait, the drive to the turn-off
    const inRide = marksOf(script, fare - 1, "ride").at(-1)!.from + STAND_S.leaves + waitS + turn;
    return moments.flatMap((s) => {
      const at = s.fare === fare && s.leg === "approach" ? turn : s.fare === fare - 1 && s.leg === "ride" ? inRide : null;
      const free = at === null || s.atS >= at || s.atS + ANSWER_S <= at - QUIET_S;
      return free ? [] : [`fare ${s.fare}, ${s.id}: within ${QUIET_S} s before the turn-off to the lost-and-found office`];
    });
  });
}

/**
 * The fuel stations lie on the way of the drives the script says, and nothing of Robin's is on within 10 s of
 * one: no event on such a drive at all, and the decision before the last pickup far enough after it.
 */
function fuelProblems(script: TaxiScript, moments: readonly RobinSlot[]): string[] {
  const bad: string[] = [];
  for (const f of script.fares)
    for (const [leg, m] of [
      ["approach", f.beforePickup.find((x) => x.kind === "fuel")],
      ["diner", f.toDiner?.[0]],
    ] as const) {
      if (!m) continue;
      const what = `fare ${f.fare}, ${m.station}`;
      const from = f.fare > 1 ? farePlan(f.fare - 1) : null;
      const plan = farePlan(f.fare);
      const path =
        leg === "diner"
          ? drivePath(plan.destination, plan.toDiner ?? [], DINER)
          : drivePath(from ? (from.toDiner ? DINER : from.destination) : START, plan.approach, plan.pickup);
      const station = FUEL_STATIONS.find((s) => s.id === m.station);
      const q = station && placeAt(station);
      if (!q || progressOn(path, q.x, q.y).d > 1) {
        bad.push(`${what}: not on the way`);
        continue;
      }
      if (moments.some((s) => s.fare === f.fare && s.leg === leg)) bad.push(`${what}: Robin has something on the same drive`);
      const marks = marksOf(script, f.fare, leg);
      const { to } = marks.find((x) => x.what === "the fuel station")!;
      if (leg === "approach" && f.fare === script.robin.keep.beforePickupOf && marks.at(-1)!.from - to < QUIET_S)
        bad.push(`${what}: less than ${QUIET_S} s before keep or remove`);
    }
  return bad;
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
  for (const v of ["A", "B"] as const) {
    const moments = [...slots.map((s, i) => ({ ...s, id: versions[v][i]! })), ...lastFare];
    for (const p of [...messageProblems(script, moments), ...turnProblems(script, moments)]) need(false, `version ${v}: ${p}`);
  }
  for (const p of fuelProblems(script, all)) need(false, p);
  for (const f of script.fares) {
    const n = all.filter((s) => s.fare === f.fare).length;
    const own = [...f.beforePickup, ...f.withPassenger, ...f.atDropOff, ...(f.toDiner ?? [])].filter(
      (m) => m.kind !== "ride_offer",
    ).length;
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
