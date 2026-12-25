import type { KnownNew, TaxiConfig } from "@little-worlds/schema";
import type { Logger, OpportunityTracker } from "@little-worlds/measurement";
import { createStore } from "zustand/vanilla";
import { ROAD_HALF, nearestRoad, progressOn } from "../city/geometry.ts";
import {
  DINER,
  EDGES,
  FARES,
  START,
  drivePath,
  edgeId,
  edgesOf,
  farePlan,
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
import { FARES_DATA, fareText } from "../data.ts";
import type { Counterbalance } from "../measurement/assign.ts";
import type { SceneView } from "../render/view.ts";
import { stopped, type World } from "../sim/world.ts";

/**
 * The shift (first shift PRD §3): eight fares, a break at the diner after fares 1, 3, 6 and 8. Runs
 * on the city's fixed steps, so nothing here depends on the frame rate. Everything the player is
 * paid, told or shown after a stop is the same whatever they chose or how they drove.
 */
export type Stage = "ready" | "to_pickup" | "boarding" | "driving" | "dropping" | "to_diner" | "at_diner" | "done";

export interface RouteView {
  known: { path: Path; label: string };
  other: { path: Path; label: string };
  highlighted: KnownNew;
  choice: KnownNew | "other" | null;
}

export interface ShiftState {
  stage: Stage;
  fare: number;
  delivered: number;
  earnings: number;
  /** What the player is asked to do ("Pick up Leo at the lido"). */
  task: string;
  /** The passenger's line, as a subtitle. */
  line: { who: string; text: string } | null;
  routes: RouteView | null;
  /** Shown for a moment after every fare: the same amount every time. */
  paid: boolean;
}

export interface ShiftSounds {
  door(): void;
  chime(): void;
}

export interface ShiftDeps {
  logger: Pick<Logger, "log">;
  opportunities: Pick<OpportunityTracker, "encounter">;
  now: () => number;
  enterPhase: (phase: "fare" | "break" | "end") => void;
  config: Pick<TaxiConfig, "breaksAfterFares">;
  balance: Counterbalance;
  world: World;
  view: SceneView;
  sounds: ShiftSounds;
  /** The cab is parked at the diner: the break's screens follow, then `leaveDiner()`. */
  onBreak: (n: number) => void;
  onDone: () => void;
}

/** Seconds of city time for the scripted moments: the same at every stop. */
export const TIMES = { walkIn: 0.9, boarding: 1.4, walkOut: 2.6, paid: 3, line: 4.2 } as const;
/** How far into a street counts as having entered it. */
const ENTERED = 170;
const BIN = 60;
const HALF_ZONE = 92;

export function createShift(d: ShiftDeps) {
  const { world: w, view } = d;
  const store = createStore<ShiftState>()(() => ({
    stage: "ready",
    fare: 0,
    delivered: 0,
    earnings: 0,
    task: "",
    line: null,
    routes: null,
    paid: false,
  }));
  const set = store.setState;
  const get = store.getState;

  let at: Place = START;
  let target: Place = START;
  let since = 0; // city time when the stage began
  let legFrom = 0; // session time when the drive to the pickup began
  let aboardAt = 0; // session time when the passenger got in
  let offeredAt = 0;
  let queue: { who: string; text: string; from: number; to: number }[] = [];
  let paidUntil = -1;
  let offRouteS = 0;
  let lastBounce = -Infinity;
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

  const enter = (stage: Stage) => {
    since = w.t;
    set({ stage });
  };
  const say = (who: string, texts: readonly string[], delay = 0) => {
    queue = texts.map((text, i) => ({ who, text, from: w.t + delay + i * TIMES.line, to: w.t + delay + (i + 1) * TIMES.line }));
  };
  const curb = (p: Place, along = 0) => {
    const q = placeAt(p);
    return {
      x: q.x - Math.sin(q.angle) * 98 + Math.cos(q.angle) * along,
      y: q.y + Math.cos(q.angle) * 98 + Math.sin(q.angle) * along,
      angle: q.angle,
    };
  };
  const goTo = (place: Place, path: Path) => {
    target = place;
    const q = placeAt(place);
    view.lines = [{ path, main: true }];
    view.target = { x: q.x, y: q.y, angle: q.angle };
    offRouteS = 0;
  };

  function nextFare() {
    const fare = get().fare + 1;
    const plan = farePlan(fare);
    const text = fareText(fare);
    d.enterPhase("fare");
    d.logger.log("phase_start", { phase: "fare", index: fare });
    legFrom = d.now();
    set({ fare, routes: null, task: `Pick up ${text.passenger}: ${text.pickup.label}` });
    enter("to_pickup");
    view.dayTime = (fare - 1) / (FARES.length - 1);
    goTo(plan.pickup, drivePath(at, plan.approach, plan.pickup));
    const c = curb(plan.pickup);
    view.guest = { look: fare * 5 + 1, x: c.x, y: c.y, angle: c.angle - Math.PI / 2, walking: false, waving: true };
    w.hold = false;
  }

  function aboard() {
    const { fare } = get();
    const plan = farePlan(fare);
    const text = fareText(fare);
    aboardAt = d.now();
    thisFare = new Map();
    view.guest = null;
    d.logger.log("fare_start", { fare, pickupId: text.pickup.id, destinationId: text.destination.id });
    say(text.passenger, text.pickupLines);
    set({ task: `Take ${text.passenger} to: ${text.destination.label}` });
    enter("driving");
    goTo(plan.destination, routePath(plan, "known"));
    if (plan.other) offer(plan);
    w.hold = false;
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
    if (!r || r.edge.id === edgeId(plan.pickup.from, plan.pickup.to)) return;
    const fork = plan.pickup.to;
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
    d.logger.log("route_choice", { fare: plan.fare, choice, latencyMs: Math.round(d.now() - offeredAt) });
    set({ routes: { ...routes, choice } });
    if (choice === "other") return newWay();
    view.lines = [{ path: choice === "known" ? routes.known.path : routes.other.path, main: true }];
  }

  function newWay() {
    const r = nearestRoad(w.car.x, w.car.y);
    if (r) goTo(target, reroute(r, w.car.heading, target, kept()));
  }

  function followRoute(dt: number) {
    const line = view.lines[0];
    if (!line || view.lines.length > 1) return;
    const { d: off } = progressOn(line.path, w.car.x, w.car.y, 0);
    offRouteS = off > 240 ? offRouteS + dt : 0;
    if (offRouteS > 0.5) newWay();
  }

  const arrived = () => {
    const q = placeAt(target);
    const dx = w.car.x - q.x;
    const dy = w.car.y - q.y;
    const along = dx * Math.cos(q.angle) + dy * Math.sin(q.angle);
    const across = -dx * Math.sin(q.angle) + dy * Math.cos(q.angle);
    return Math.abs(along) < HALF_ZONE && Math.abs(across) < ROAD_HALF + 50;
  };

  function delivered() {
    const { fare } = get();
    const plan = farePlan(fare);
    const text = fareText(fare);
    const total = FARES_DATA.earningsPerFare * fare;
    d.logger.log("fare_end", {
      fare,
      pickupId: text.pickup.id,
      destinationId: text.destination.id,
      durationMs: Math.round(d.now() - aboardAt),
      approachMs: Math.round(aboardAt - legFrom),
      newStreetShare: plan.street ? Math.round(share(streetEdges(plan), thisFare) * 100) / 100 : null,
    });
    d.logger.log("earnings_update", { fare, total });
    say(text.passenger, text.dropoffLines);
    d.sounds.door();
    d.sounds.chime();
    paidUntil = w.t + TIMES.paid;
    at = plan.destination;
    set({ earnings: total, delivered: fare, routes: null, paid: true, task: "" });
    view.lines = [];
    view.target = null;
    const side = curb(at, 0);
    guestGoes = { from: { x: w.car.x, y: w.car.y }, to: curb(at, 190) };
    view.guest = { look: fare * 5 + 1, x: w.car.x, y: w.car.y, angle: side.angle, walking: true, waving: false };
    enter("dropping");
  }

  function afterDrop() {
    view.guest = null;
    const { fare } = get();
    const n = (d.config.breaksAfterFares as readonly number[]).indexOf(fare);
    if (n < 0) return nextFare();
    set({ task: "Dispatch: take a break at the diner." });
    enter("to_diner");
    goTo(DINER, drivePath(at, farePlan(fare).toDiner!, DINER));
    w.hold = false;
  }

  /** Guests walk between the curb and the cab. */
  function moveGuest() {
    const g = view.guest;
    if (!g || !guestGoes) return;
    const k = Math.min(1, (w.t - since) / (get().stage === "boarding" ? TIMES.walkIn : TIMES.walkOut));
    const { from, to } = guestGoes;
    // out of the cab first to the curb, then along the pavement
    const mid = get().stage === "boarding" ? null : curb(at, 20);
    const [p, q, f] = mid ? (k < 0.4 ? [from, mid, k / 0.4] : [mid, to, (k - 0.4) / 0.6]) : [from, to, k];
    g.angle = Math.atan2(q.y - p.y, q.x - p.x);
    g.x = p.x + (q.x - p.x) * f;
    g.y = p.y + (q.y - p.y) * f;
    g.walking = true;
    g.waving = false;
  }

  function onStep() {
    const s = get();
    const dt = 1 / 120;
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
    if (s.paid && w.t > paidUntil) set({ paid: false });

    switch (s.stage) {
      case "to_pickup":
      case "driving":
      case "to_diner":
        if (!w.hold) {
          if (s.stage === "driving" && s.routes && s.routes.choice === null) detectChoice(farePlan(s.fare));
          else if (w.tick % 30 === 0) followRoute(dt * 30);
          if (arrived()) w.hold = true;
        } else if (stopped(w)) {
          if (s.stage === "to_pickup") {
            view.target = null;
            view.lines = [];
            const g = view.guest!;
            guestGoes = { from: { x: g.x, y: g.y }, to: { x: w.car.x, y: w.car.y } };
            enter("boarding");
          } else if (s.stage === "driving") delivered();
          else {
            view.target = null;
            view.lines = [];
            at = DINER;
            set({ task: "" });
            enter("at_diner");
            const n = (d.config.breaksAfterFares as readonly number[]).indexOf(s.fare) + 1;
            d.enterPhase("break");
            d.logger.log("phase_start", { phase: "break", index: n });
            d.onBreak(n);
          }
        }
        break;
      case "boarding":
        moveGuest();
        if (view.guest && w.t - since > TIMES.walkIn) {
          view.guest = null;
          d.sounds.door();
        }
        if (w.t - since > TIMES.boarding) aboard();
        break;
      case "dropping":
        moveGuest();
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
    if (now - lastBounce < 1000) return;
    lastBounce = now;
    d.logger.log("wall_bounce", { fare: get().fare });
  };

  return {
    store,
    /** The cab leaves the depot. */
    start() {
      if (get().stage === "ready") nextFare();
    },
    /** The break is over. After the last one the shift ends. */
    leaveDiner() {
      if (get().stage !== "at_diner") return;
      if (get().fare < FARES.length) return nextFare();
      enter("done");
      d.enterPhase("end");
      d.logger.log("phase_start", { phase: "end", index: 1 });
      d.onDone();
    },
  };
}
export type Shift = ReturnType<typeof createShift>;
