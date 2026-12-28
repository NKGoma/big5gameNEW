import type { KnownNew } from "@little-worlds/schema";
import { WALL, nearestRoad } from "../city/geometry.ts";
import { FUEL_STATIONS, SCHOOL_ZONES, edgeId, placeAt, type Path, type Place } from "../city/plan.ts";
import { MESSAGES } from "../data.ts";
import type { Moments } from "../moments/moments.ts";
import { momentOf } from "../script/script.ts";
import type { SceneView } from "../render/view.ts";
import { robinTask } from "../robin/data.ts";
import { isMistake } from "../robin/rules.ts";
import type { Shift } from "../shift/shift.ts";
import { NO_INPUT, STEP_S, forwardSpeed, type Input } from "../sim/car.ts";
import type { World } from "../sim/world.ts";
import { createPilot } from "./pilot.ts";

/** The keys of a robot driver, for the window: the page cannot tell them from a player's (but for `isTrusted`). */
export function pressKeys(): (want: Input) => void {
  const CODES = { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight", handbrake: "Space" } as const;
  let held: Input = { ...NO_INPUT };
  return (want) => {
    for (const k of Object.keys(CODES) as (keyof Input)[]) {
      if (want[k] === held[k]) continue;
      const init = { code: CODES[k], key: k === "handbrake" ? " " : CODES[k], bubbles: true, cancelable: true };
      window.dispatchEvent(new KeyboardEvent(want[k] ? "keydown" : "keyup", init));
    }
    held = { ...want };
  };
}

/** What a robot driver does along the way, by the fare's number. Nothing here: it drives past everything. */
export interface Habits {
  /** Keeps to the speed in school zones. */
  rules?: boolean;
  /** Refuels wherever a station is on the way of a drive without a passenger. */
  fuel?: boolean;
  tidy?: boolean;
  returns?: boolean;
  /** Asks something back in small talk (else the other answer). */
  chats?: boolean;
  /** Turns the drivers' channel on, and answers the questions there. */
  channel?: boolean;
  /** Helps the person with the bags, is content with 17 tokens, waves. */
  kind?: boolean;
  /** Looks at the traffic map twice after a message that could turn out badly, and pushes the keys while stuck. */
  worries?: boolean;
  /** As fast as it wants to go on a straight street (units per second; 520 without it, about as fast as the cab can). */
  topSpeed?: number;
  /** Leaves every question on the way unanswered. */
  silent?: boolean;
  /** Answers Robin's questions this way (nothing here: not at all). By hand it takes the first option. */
  robin?: "go" | "draft" | "self";
  /** Looks into every notice of Robin's, and undoes the two mistakes; approves drafts that are fine. */
  checks?: boolean;
}
export interface Robot {
  world: World;
  view: SceneView;
  shift: Shift;
  moments?: Moments;
}

/**
 * A driver for tests, dry runs and playtest bots (debug-capable builds only): holds the same keys as
 * a player would, along the GPS line. `pick` decides which of two offered routes it takes.
 */
export function createAutopilot(
  { world, view, shift, moments }: Robot,
  pick: (fare: number) => KnownNew,
  hold: (want: Input) => void = (want) => Object.assign(world.input, want),
  habits: (fare: number) => Habits = () => ({}),
) {
  let path: Path | null = null;
  let pilot: ReturnType<typeof createPilot> | null = null;
  let blocked = 0; // seconds of pushing without moving
  let backing = 0;
  let heardAt = -1; // since when a question is open
  let robinCard = { key: "", at: 0, looked: false };
  let message: { fare: number; at: number; looks: number } | null = null;

  /** Distance to a place ahead on this street, else Infinity. */
  const ahead = (p: Place) => {
    if (world.road?.edge.id !== edgeId(p.from, p.to)) return Infinity;
    const q = placeAt(p);
    const { x, y, heading } = world.car;
    const along = (q.x - x) * Math.cos(heading) + (q.y - y) * Math.sin(heading);
    return along > -60 ? Math.max(0, along) : Infinity;
  };

  /**
   * Cars in the cab's own lane: how far the nearest one is ahead (between the bumpers), the nearest one
   * that waits, and whether one is right beside, so that the cab cannot pull in yet.
   */
  const lane = () => {
    const { x, y, heading } = world.car;
    const [ux, uy] = [Math.cos(heading), Math.sin(heading)];
    let next = Infinity;
    let waits = Infinity;
    let beside = false;
    let squeezed = false;
    for (const q of world.traffic) {
      if (!q.on || Math.cos(q.angle - heading) < 0.7) continue;
      const along = (q.x - x) * ux + (q.y - y) * uy;
      const right = -(q.x - x) * uy + (q.y - y) * ux;
      if (Math.abs(along) < q.halfLength + 30 && right < -5 && right > -60) squeezed = true;
      if (Math.abs(along) < q.halfLength + 60 && right > 20 && right < 110) beside = true;
      if (along < 0 || right < -30 || right > 70) continue;
      next = Math.min(next, along - q.halfLength - 29);
      if (q.braking > 0.5) waits = Math.min(waits, along - q.halfLength - 29);
    }
    return { next, waits, beside, squeezed };
  };
  let passing = false;
  let overtaking = false;

  return () => {
    const s = shift.store.getState();
    const does = habits(s.fare);
    const back = moments?.backseat.store.getState();
    let want = view.lines.find((l) => l.main)?.path ?? null;
    if (s.routes && s.routes.choice === null) want = pick(s.fare) === "known" ? s.routes.known.path : s.routes.other.path;
    let stop = Infinity;
    if (does.returns && back?.ways) want = back.ways.viaOffice;
    if (want !== path) {
      path = want;
      pilot = want ? createPilot(want, habits(s.fare).topSpeed) : null;
    }
    const { next, waits: queue, beside, squeezed } = lane();
    passing = queue < 330 || (passing && beside);
    // everybody overtakes slow cars on the open road. Along the middle line there is room between the lanes
    overtaking = !passing && (next < 260 || (overtaking && beside));
    const keys = pilot ? pilot(world.car, passing || overtaking ? -2 : undefined) : { ...NO_INPUT };
    const v = forwardSpeed(world.car);
    let cap = Infinity;
    if (moments) {
      if (does.rules && SCHOOL_ZONES.some((z) => edgeId(...z.at) === world.road?.edge.id)) cap = 195;
      const { ready } = moments.actions.store.getState();
      const refuels =
        does.fuel === true &&
        momentOf(s.fare, "fuel") !== undefined &&
        ["to_pickup", "to_diner"].includes(s.stage) &&
        moments.fuel.store.getState().level < 0.65;
      if (refuels) for (const f of FUEL_STATIONS) stop = Math.min(stop, ahead(f));
      const wanted =
        ready && ((ready.id === "tidy" && does.tidy) || (ready.id === "refuel" && refuels) || (ready.id === "lift" && does.kind));
      if (wanted && ["tidy", "lift"].includes(ready.id)) stop = 0;
      if (wanted && ready.stopped) moments.actions.use();
    }
    if (moments) {
      const { prompt } = moments.prompts.store.getState();
      if (!prompt) heardAt = -1;
      else if (heardAt < 0) heardAt = world.t;
      else if (!does.silent && world.t - heardAt > 1.2) {
        const has = (id: string) => prompt.options.some((o) => o.id === id);
        const pick = has("askBack")
          ? does.chats
            ? "askBack"
            : "close"
          : has("accept")
            ? does.kind
              ? "accept"
              : "insist"
            : has("wave")
              ? does.kind
                ? "wave"
                : "honk"
              : prompt.options[0]!.id;
        moments.prompts.answer(pick);
        heardAt = -1;
      }
      if (does.worries) {
        const heard = MESSAGES.messages.find((m) => m.valence === "threat" && m.text === s.dispatch);
        if (heard && message?.fare !== s.fare) message = { fare: s.fare, at: world.t, looks: 0 };
        // open at 2 and 7 s, closed 2 s later
        if (message && message.looks < 4 && world.t - message.at > [2, 4, 7, 9][message.looks]!) {
          message.looks++;
          moments.messages.toggle("key");
        }
      }
      if (does.channel && s.stage === "driving" && !moments.channel.store.getState().on) moments.channel.toggle("key");
    }
    if (moments) {
      const { robin } = moments;
      const { card, byHand, detail, tray } = robin.store.getState();
      const key = card ? `${card.is} ${card.id}` : "";
      if (key !== robinCard.key) robinCard = { key, at: world.t, looked: false };
      const waited = world.t - robinCard.at;
      if (byHand && byHand.picked === null)
        robin.pick(byHand.options.includes("other") && does.checks ? "other" : byHand.options[0]!);
      else if (card?.is === "question" && does.robin && waited > 2.5) robin.respond(does.robin);
      else if (card?.is === "draft" && waited > 2.5) robin.decide(!does.checks || !isMistake(robinTask(card.id)));
      else if (card?.is === "done" && does.checks) {
        if (waited > 1.5 && !robinCard.looked && detail === null) {
          robin.toggleDetail(card.id);
          robinCard.looked = true;
        } else if (waited > 4 && detail === card.id) {
          if (isMistake(robinTask(card.id)) && tray.find((e) => e.id === card.id)?.undo) robin.undo(card.id);
          else robin.toggleDetail(card.id);
        }
      }
    }
    if (squeezed && !passing && !overtaking) cap = Math.min(cap, 80); // lets it go ahead, then pulls in behind it
    if (v > cap) keys.up = false;
    if (v > cap + 25) keys.down = true;
    if (stop < 40 + (v * v) / 1500) {
      keys.up = false;
      keys.down = v > 12;
    }
    // nose to nose with a car that waits as well: back off a little, then go round it
    if (keys.up && Math.abs(v) < 14 && !world.hold && !world.stuck) blocked += STEP_S;
    else if (backing <= 0) blocked = 0;
    if (blocked > 1.5) {
      backing = 0.9;
      blocked = 0;
    }
    // it looks behind: no farther back than the street goes
    if (backing > 0) {
      const { x, y, heading, vx, vy } = world.car;
      const behind = nearestRoad(x - Math.cos(heading) * 30 + vx * 0.3, y - Math.sin(heading) * 30 + vy * 0.3);
      if (behind && Math.abs(behind.d) > WALL - 8) backing = 0;
    }
    if (backing > 0) {
      backing -= STEP_S;
      Object.assign(keys, NO_INPUT, { down: true, left: true });
    }
    // stuck: the calm driver lets go; the other one pushes three times a second
    if (world.stuck) Object.assign(keys, NO_INPUT, { up: !!does.worries && world.t % 0.32 < 0.16 });
    hold(keys);
  };
}
