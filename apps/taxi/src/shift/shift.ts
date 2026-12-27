import type { KnownNew, PayloadFor, TaxiConfig } from "@little-worlds/schema";
import type { Logger, OpportunityTracker } from "@little-worlds/measurement";
import { createStore } from "zustand/vanilla";
import { ROAD_HALF, nearestRoad, progressOn } from "../city/geometry.ts";
import {
  DINER,
  EDGES,
  FARES,
  START,
  dist,
  drivePath,
  edgeId,
  makePath,
  edgesOf,
  farePlan,
  nodePoint,
  placeAt,
  routeLength,
  routePath,
  scenicSide,
  straightSide,
  viaStreet,
  type FarePlan,
  type Path,
  type Place,
} from "../city/plan.ts";
import { reroute } from "../city/reroute.ts";
import { passengersOf, fareText, voiceSeconds } from "../data.ts";
import type { Counterbalance } from "../measurement/assign.ts";
import { createDrivingMeter } from "../measurement/driving.ts";
import type { Guest, SceneView } from "../render/view.ts";
import { SCRIPT, fareScript } from "../script/script.ts";
import { STEP_S } from "../sim/car.ts";
import { stopped, type World } from "../sim/world.ts";

/**
 * The shift (v2 PRD §2, §3): ten fares and the breaks at the diner, as `data/shift-script.json` says.
 * Runs on the city's fixed steps, so nothing here depends on the frame rate. This is the frame:
 * driving to a pickup, the ride, the drop-off, the pay. What happens on the way (the moments of the
 * script) lives in systems of their own, which hang on to `ShiftSystem`.
 */
export type Stage =
  "ready" | "offer" | "to_pickup" | "boarding" | "driving" | "paying" | "dropping" | "to_diner" | "at_diner" | "done";

export interface RouteView {
  known: { path: Path; label: string };
  other: { path: Path; label: string };
  highlighted: KnownNew;
  choice: KnownNew | "other" | null;
}

export type StopKind = "pickup" | "drop_off" | "diner";
export type TokenReason = PayloadFor<"tokens_update">["reason"];
export type PassengerGroup = "solo" | "group";

export interface ShiftState {
  stage: Stage;
  fare: number;
  group: PassengerGroup;
  delivered: number;
  tokens: number;
  /** What the player is asked to do ("Pick up Emil: Fish market"). */
  task: string;
  /** The passenger's line, as a subtitle. */
  line: { who: string; text: string } | null;
  /** Dispatch on the taxi radio: its own line, with a voice. */
  dispatch: string | null;
  routes: RouteView | null;
}

/** What happens on the way hangs on to the shift here. Every part is optional. */
export interface ShiftSystem {
  /** Before the drive to a pickup: true holds the shift (the ride offer) until `go()`. */
  before?(fare: number): boolean;
  /** On the way to the pickup. */
  approach?(fare: number): void;
  /** The passengers are gone, and the cab leaves for the diner. */
  toDiner?(fare: number): void;
  /** The cab has stopped, and nobody has got in or out yet: true keeps everything as it is until this is false. */
  stop?(where: StopKind, fare: number): boolean;
  /** The passenger is at the cab: what could be done before the pickup is over. */
  pickup?(fare: number): void;
  aboard?(fare: number): void;
  /** The route is chosen (fare 1, which has one route: the ride began). Moments with the passenger count from here. */
  chosen?(fare: number): void;
  /** At the destination, before the pay. */
  arrived?(fare: number): void;
  /** What this fare's passenger pays: null while that is still being talked about, undefined: no say in it. */
  pays?(fare: number): number | null | undefined;
  /** The passenger has paid and gets out. */
  delivered?(fare: number): void;
  step?(dt: number): void;
  /** At the diner, before the break's screens. */
  parked?(breakNo: number): void;
}

export interface ShiftSounds {
  door(): void;
  /** Dispatch reads a line aloud (`id`: the voice file). */
  voice(id: string): void;
}

export interface ShiftDeps {
  logger: Pick<Logger, "log">;
  opportunities: Pick<OpportunityTracker, "encounter">;
  now: () => number;
  enterPhase: (phase: "fare" | "break") => void;
  config: Pick<TaxiConfig, "tokensPerFare" | "driving" | "timeScale">;
  balance: Counterbalance;
  world: World;
  view: SceneView;
  sounds: ShiftSounds;
  /** The cab is parked at the diner: the break's screens follow, then `leaveDiner()`. */
  onBreak: (n: number) => void;
  onDone: () => void;
}

/** Seconds of city time for the scripted moments: the same at every stop. */
export const TIMES = { walkIn: 0.9, boarding: 1.4, walkOut: 2.6, paid: 3, line: 4.2, dispatch: 5.5 } as const;
/** How far into a street counts as having entered it. */
export const ENTERED = 170;
/** This close to the fork its street-name signs are on the screen. */
const SIGNS_SEEN = 430;
export const BIN = 60;
const HALF_ZONE = 92;

/** Is the cab in the stopping zone at a place? */
export function inZone(w: World, p: Place, half = HALF_ZONE): boolean {
  const q = placeAt(p);
  const dx = w.car.x - q.x;
  const dy = w.car.y - q.y;
  const along = dx * Math.cos(q.angle) + dy * Math.sin(q.angle);
  const across = -dx * Math.sin(q.angle) + dy * Math.cos(q.angle);
  return Math.abs(along) < half && Math.abs(across) < ROAD_HALF + 50;
}

/** A spot on the pavement at a place, `along` further down the street; `side` -1: the left-hand side. */
export function curb(p: Place, along = 0, side: 1 | -1 = 1) {
  const q = placeAt(p);
  return {
    x: q.x - Math.sin(q.angle) * 98 * side + Math.cos(q.angle) * along,
    y: q.y + Math.cos(q.angle) * 98 * side + Math.sin(q.angle) * along,
    angle: q.angle,
  };
}

export function createShift(d: ShiftDeps) {
  const { world: w, view } = d;
  const store = createStore<ShiftState>()(() => ({
    stage: "ready",
    fare: 0,
    group: "solo",
    delivered: 0,
    tokens: 0,
    task: "",
    line: null,
    dispatch: null,
    routes: null,
  }));
  const set = store.setState;
  const get = store.getState;
  const systems: ShiftSystem[] = [];

  let at: Place = START;
  let target: Place = START;
  let since = 0; // city time when the stage began
  let legFrom = 0; // session time when the drive to the pickup began
  let aboardAt = 0; // session time when the passenger got in
  let rideMs = 0;
  let stoppedAt: number | null = null; // session time when the cab came to a stop there
  let heldMs = 0; // what a system did at the pickup before anybody got in
  let offeredAt = 0;
  let signsShown = false;
  let queue: { who: string; text: string; from: number; to: number }[] = [];
  let dispatchUntil = -1;
  let offRouteS = 0;
  let through: { place: Place; rest: Path } | null = null; // the player is on the way past here
  let lastBounce = -Infinity;
  let meter = createDrivingMeter(d.config.driving);
  // seconds on the pavement since the last fare, and with the passenger aboard
  const offRoadS = { approach: 0, ride: 0 };
  let guestGoes: { from: { x: number; y: number }; to: { x: number; y: number } } | null = null;

  // which parts of each street the player has driven (all shift long)
  const driven = new Map<string, Set<number>>();
  const share = (edgeIds: readonly string[], since?: ReadonlyMap<string, Set<number>>) => {
    let n = 0;
    let all = 0;
    for (const id of edgeIds) {
      all += Math.ceil(EDGES.get(id)!.length / BIN);
      n += (since ?? driven).get(id)?.size ?? 0;
    }
    return all === 0 ? 0 : Math.min(1, n / all);
  };
  let thisFare = new Map<string, Set<number>>();
  /** Streets kept for this or a later fare's choice: rerouting avoids them. */
  const kept = () => {
    const out = new Set<string>();
    for (const f of FARES) if (f.street && f.fare > get().fare) for (const e of streetEdges(f)) out.add(e);
    return out;
  };
  const streetEdges = (f: FarePlan) => edgesOf(f.other!.slice(f.street!.from, f.street!.to + 1)).map((e) => e.id);
  const passengers = () => passengersOf(get().fare, get().group);
  const breakAfter = (fare: number) => SCRIPT.breaks.find((b) => b.afterFare === fare)?.break ?? null;

  const enter = (stage: Stage) => {
    since = w.t;
    stoppedAt = null;
    set({ stage });
  };
  const say = (who: string, texts: readonly string[], delay = 0) => {
    queue = texts.map((text, i) => ({ who, text, from: w.t + delay + i * TIMES.line, to: w.t + delay + (i + 1) * TIMES.line }));
  };
  const dispatch = (text: string, voice?: string) => {
    set({ dispatch: text });
    dispatchUntil = w.t + Math.max(TIMES.dispatch, voice ? voiceSeconds(voice) + 1.2 : 0);
    if (voice) d.sounds.voice(voice);
  };
  /**
   * Every change of the token counter goes through here; it never goes below zero. The number changes
   * and nothing else happens: no sound, no animation (GUARDRAILS.md, declared exception for real money).
   */
  const pay = (change: number, reason: TokenReason): number => {
    const total = Math.max(0, get().tokens + change);
    const real = total - get().tokens;
    d.logger.log("tokens_update", { fare: get().fare, change: real, reason, total });
    set({ tokens: total });
    return real;
  };
  const goTo = (place: Place, path: Path) => {
    target = place;
    const q = placeAt(place);
    view.lines = [{ path, main: true }];
    view.target = { x: q.x, y: q.y, angle: q.angle };
    offRouteS = 0;
    through = null;
  };
  /** The passengers of this fare on the pavement: one, or three side by side. */
  const guestsAt = (x: number, y: number, angle: number, go: Pick<Guest, "walking" | "waving">): Guest[] =>
    (get().group === "group" ? [0, 1, 2] : [0]).map((i) => ({
      look: passengers().look + i * 3,
      x: x + Math.cos(angle + Math.PI / 2) * (i ? (i === 1 ? 24 : -24) : 0),
      y: y + Math.sin(angle + Math.PI / 2) * (i ? (i === 1 ? 24 : -24) : 0),
      angle,
      ...go,
    }));

  let waitUntil: number | null = null; // the cab stands, and the next passenger is not known yet
  function nextFare() {
    const fare = get().fare + 1;
    d.enterPhase("fare");
    d.logger.log("phase_start", { phase: "fare", index: fare });
    set({ fare, group: "solo", routes: null, task: "" });
    view.dayTime = (fare - 1) / (FARES.length - 1);
    w.busy = fareScript(fare).type === "busy";
    enter("offer");
    w.hold = true;
    const { waitS } = fareScript(fare);
    if (!waitS) return ready();
    waitUntil = w.t + waitS;
    set({ task: "Wait here for the next passenger." });
  }
  function ready() {
    const { fare } = get();
    waitUntil = null;
    legFrom = d.now();
    if (!systems.map((s) => s.before?.(fare) ?? false).some(Boolean)) approach("solo");
  }

  function approach(group: PassengerGroup) {
    const { fare } = get();
    const plan = farePlan(fare);
    set({ group });
    set({ task: `Pick up ${passengers().passenger}: ${fareText(fare).pickup.label}` });
    enter("to_pickup");
    goTo(plan.pickup, drivePath(at, plan.approach, plan.pickup));
    const c = curb(plan.pickup);
    view.guests = guestsAt(c.x, c.y, c.angle - Math.PI / 2, { walking: false, waving: true });
    w.hold = false;
    for (const s of systems) s.approach?.(fare);
  }

  function aboard() {
    const { fare, group } = get();
    const plan = farePlan(fare);
    const text = fareText(fare);
    aboardAt = d.now();
    thisFare = new Map();
    meter = createDrivingMeter(d.config.driving);
    view.guests = [];
    d.logger.log("fare_start", {
      fare,
      type: fareScript(fare).type,
      passengerGroup: group,
      pickupId: text.pickup.id,
      destinationId: text.destination.id,
    });
    say(passengers().passenger, passengers().pickupLines);
    set({ task: `Take ${passengers().passenger} to: ${text.destination.label}` });
    enter("driving");
    goTo(plan.destination, routePath(plan, "known"));
    if (plan.other) offer(plan);
    w.hold = false;
    for (const s of systems) s.aboard?.(fare);
    if (!plan.other) for (const s of systems) s.chosen?.(fare);
  }

  function offer(plan: FarePlan) {
    const highlighted = d.balance.routeHighlight[plan.fare - 2]!;
    const known = { path: routePath(plan, "known"), label: `via ${viaStreet(plan, "known").name}` };
    const other = { path: routePath(plan, "new"), label: `via ${viaStreet(plan, "new").name}` };
    view.lines = [
      { path: known.path, main: highlighted === "known" },
      { path: other.path, main: highlighted === "new" },
    ];
    offeredAt = d.now();
    signsShown = false;
    set({ routes: { known, other, highlighted, choice: null } });
    d.logger.log("route_offer", {
      fare: plan.fare,
      knownRouteId: `f${plan.fare}_${viaStreet(plan, "known").id}`,
      newRouteId: `f${plan.fare}_${viaStreet(plan, "new").id}`,
      highlighted,
      scenic: scenicSide(plan),
      straightAhead: straightSide(plan),
      knownLength: Math.round(routeLength(plan.known)),
      newLength: Math.round(routeLength(plan.other!)),
      knownDriven: edgesOf(plan.known).every((e) => share([e.id]) > 0.6),
      newUntouched: share(streetEdges(plan)) < 0.1,
    });
    d.opportunities.encounter({ opportunityId: `route:${plan.fare}`, kind: "route", context: { fare: plan.fare, highlighted } });
  }

  /** PRD §4.3: the choice is the first street entered after the fork (or any other way out). */
  function detectChoice(plan: FarePlan) {
    const routes = get().routes!;
    const r = w.road;
    const fork = plan.pickup.to;
    if (!signsShown && dist(nodePoint(fork), w.car) < SIGNS_SEEN) signsShown = true;
    if (!r || r.edge.id === edgeId(plan.pickup.from, plan.pickup.to)) return;
    const back = plan.pickup.from;
    const e = r.edge;
    const from = e.a === fork || e.a === back ? r.s : e.b === fork || e.b === back ? e.length - r.s : Infinity;
    if (from < ENTERED) return;
    const choice =
      e.id === edgeId(plan.known[0]!, plan.known[1]!)
        ? "known"
        : e.id === edgeId(plan.other![0]!, plan.other![1]!)
          ? "new"
          : "other";
    d.logger.log("route_choice", { fare: plan.fare, choice, signsShown, latencyMs: Math.round(d.now() - offeredAt) });
    set({ routes: { ...routes, choice } });
    if (choice === "other") newWay();
    else view.lines = [{ path: choice === "known" ? routes.known.path : routes.other.path, main: true }];
    for (const s of systems) s.chosen?.(plan.fare);
  }

  /** From here to a place, not through streets kept for a choice. */
  function wayTo(place: Place): Path | null {
    const r = nearestRoad(w.car.x, w.car.y);
    return r && reroute(r, w.car.heading, place, kept());
  }
  function newWay() {
    const stop = through;
    const path = wayTo(stop?.place ?? target);
    if (!path) return;
    goTo(target, stop ? makePath(path.pts, stop.rest.pts) : path);
    through = stop;
  }

  function followRoute(dt: number) {
    const line = view.lines[0];
    if (!line || view.lines.length > 1) return;
    const { d: off } = progressOn(line.path, w.car.x, w.car.y, 0);
    offRouteS = off > 240 ? offRouteS + dt : 0;
    if (offRouteS > 0.5) newWay();
  }

  function arrivedAtDestination() {
    const { fare } = get();
    rideMs = Math.round(stoppedAt! - aboardAt);
    at = farePlan(fare).destination;
    set({ routes: null, task: "" });
    view.lines = [];
    view.target = null;
    enter("paying");
    for (const s of systems) s.arrived?.(fare);
  }

  const gameMs = (s: number) => Math.round((s * 1000) / d.config.timeScale);
  function paid(tokensPaid: number) {
    const { fare } = get();
    const plan = farePlan(fare);
    const text = fareText(fare);
    d.logger.log("fare_end", {
      fare,
      pickupId: text.pickup.id,
      destinationId: text.destination.id,
      durationMs: rideMs,
      approachMs: Math.round(aboardAt - legFrom - heldMs),
      newStreetShare: plan.street ? Math.round(share(streetEdges(plan), thisFare) * 100) / 100 : null,
      tokensPaid,
      offRoadMs: { ride: gameMs(offRoadS.ride), approach: gameMs(offRoadS.approach) },
      driving: meter.read(STEP_S, d.config.timeScale),
    });
    offRoadS.approach = offRoadS.ride = 0;
    set({ delivered: fare });
    pay(tokensPaid, "fare");
    say(passengers().passenger, passengers().dropoffLines);
    d.sounds.door();
    guestGoes = { from: { x: w.car.x, y: w.car.y }, to: curb(at, 190) };
    view.guests = guestsAt(w.car.x, w.car.y, curb(at).angle, { walking: true, waving: false });
    enter("dropping");
    for (const s of systems) s.delivered?.(fare);
  }

  function afterDrop() {
    view.guests = [];
    const { fare } = get();
    if (breakAfter(fare) === null) return nextFare();
    set({ task: "Dispatch: take a break at the diner." });
    enter("to_diner");
    goTo(DINER, drivePath(at, farePlan(fare).toDiner!, DINER));
    w.hold = false;
    for (const s of systems) s.toDiner?.(fare);
  }

  /** Passengers walk between the curb and the cab. */
  function moveGuests() {
    if (view.guests.length === 0 || !guestGoes) return;
    const boarding = get().stage === "boarding";
    const k = Math.min(1, (w.t - since) / (boarding ? TIMES.walkIn : TIMES.walkOut));
    const { from, to } = guestGoes;
    // out of the cab first to the curb, then along the pavement
    const mid = boarding ? null : curb(at, 20);
    const [p, q, f] = mid ? (k < 0.4 ? [from, mid, k / 0.4] : [mid, to, (k - 0.4) / 0.6]) : [from, to, k];
    const angle = Math.atan2(q.y - p.y, q.x - p.x);
    view.guests = guestsAt(p.x + (q.x - p.x) * f, p.y + (q.y - p.y) * f, angle, { walking: true, waving: false });
  }

  function onStep() {
    const s = get();
    const dt = STEP_S;
    // the street under the wheels
    const r = w.road;
    if (r && r.d < 128) {
      const bin = Math.floor(r.s / BIN);
      for (const m of [driven, thisFare]) {
        const set = m.get(r.edge.id);
        if (set) set.add(bin);
        else m.set(r.edge.id, new Set([bin]));
      }
    }
    // subtitles
    const line = queue.find((q) => w.t >= q.from && w.t < q.to);
    const shown = line ? { who: line.who, text: line.text } : null;
    if (shown?.text !== s.line?.text) set({ line: shown });
    if (s.dispatch !== null && w.t > dispatchUntil) set({ dispatch: null });
    if (w.car.onCurb && !w.hold && !w.stuck) offRoadS[s.stage === "driving" ? "ride" : "approach"] += dt;
    if (s.stage === "driving") meter.step(w.car, w.hold || w.stuck, dt);
    for (const x of systems) x.step?.(dt);
    if (get().stage !== s.stage) return;

    switch (s.stage) {
      case "to_pickup":
      case "driving":
      case "to_diner":
        if (w.stuck) break;
        if (!w.hold) {
          if (s.stage === "driving" && s.routes && s.routes.choice === null) detectChoice(farePlan(s.fare));
          else if (w.tick % 30 === 0) followRoute(dt * 30);
          if (inZone(w, target)) w.hold = true;
        } else if (stopped(w)) {
          stoppedAt ??= d.now();
          const where = s.stage === "to_pickup" ? "pickup" : s.stage === "driving" ? "drop_off" : "diner";
          if (systems.map((x) => x.stop?.(where, s.fare) ?? false).some(Boolean)) break;
          if (s.stage === "to_pickup") {
            heldMs = d.now() - stoppedAt;
            view.target = null;
            view.lines = [];
            for (const x of systems) x.pickup?.(s.fare);
            const g = view.guests[0]!;
            guestGoes = { from: { x: g.x, y: g.y }, to: { x: w.car.x, y: w.car.y } };
            enter("boarding");
          } else if (s.stage === "driving") arrivedAtDestination();
          else {
            view.target = null;
            view.lines = [];
            at = DINER;
            set({ task: "", dispatch: null });
            enter("at_diner");
            const n = breakAfter(s.fare)!;
            for (const x of systems) x.parked?.(n);
            d.enterPhase("break");
            d.logger.log("phase_start", { phase: "break", index: n });
            d.onBreak(n);
          }
        }
        break;
      case "offer":
        if (waitUntil !== null && w.t >= waitUntil) ready();
        break;
      case "boarding":
        moveGuests();
        if (view.guests.length > 0 && w.t - since > TIMES.walkIn) {
          view.guests = [];
          d.sounds.door();
        }
        if (w.t - since > TIMES.boarding) aboard();
        break;
      case "paying": {
        const says = systems.map((x) => x.pays?.(s.fare)).filter((x) => x !== undefined);
        if (!says.includes(null)) paid(says[0] ?? d.config.tokensPerFare);
        break;
      }
      case "dropping":
        moveGuests();
        if (w.t - since > TIMES.walkOut) afterDrop();
        break;
      default:
        break;
    }
  }

  w.onStep = onStep;
  const bounced = w.onBounce;
  w.onBounce = (speed) => {
    bounced?.(speed);
    const now = d.now();
    if (now - lastBounce < 1000 / d.config.timeScale) return;
    lastBounce = now;
    meter.bounce();
    d.logger.log("wall_bounce", { fare: get().fare });
  };
  const bumped = w.onBump;
  w.onBump = (speed) => {
    bumped?.(speed);
    meter.knock();
  };

  return {
    store,
    /** The parts of each street driven so far (`BIN` units each), for the worn look on the map. */
    driven: driven as ReadonlyMap<string, ReadonlySet<number>>,
    add: (...s: ShiftSystem[]) => void systems.push(...s),
    say,
    dispatch,
    pay,
    /** Puts the GPS line back to the current stop, from where the cab is now. */
    newWay,
    /** From here on the GPS leads past a place first (an empty `rest`: only there); null: straight to the stop again. */
    goPast(stop: { place: Place; rest: Path } | null) {
      through = stop;
    },
    /** The cab leaves the depot. */
    start() {
      if (get().stage === "ready") nextFare();
    },
    /** The ride offer is answered: on to the pickup. */
    go(group: PassengerGroup) {
      if (get().stage === "offer") approach(group);
    },
    /** The break is over. After the last one the shift ends. */
    leaveDiner() {
      if (get().stage !== "at_diner") return;
      if (get().fare < FARES.length) return nextFare();
      enter("done");
      d.onDone();
    },
  };
}
export type Shift = ReturnType<typeof createShift>;
