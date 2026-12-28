import type { TaxiConfig } from "@little-worlds/schema";
import { START, placeAt } from "./city/plan.ts";
import { counterbalance, type Counterbalance } from "./measurement/assign.ts";
import { createPauseClock, type PauseClock } from "./lib/pauseClock.ts";
import type { TaxiSession } from "./measurement/session.ts";
import { createMoments, type Moments } from "./moments/moments.ts";
import { emptyView, type SceneView } from "./render/view.ts";
import { createShift, type Shift } from "./shift/shift.ts";
import { NO_INPUT } from "./sim/car.ts";
import { createStepper, createWorld, type World } from "./sim/world.ts";

/** The running game outside React and outside the renderer: the city, the shift and what connects them. */
export interface Game {
  world: World;
  view: SceneView;
  shift: Shift;
  balance: Counterbalance;
  /** What the script puts along the way. */
  moments: Moments;
  /** The game's own time: it stands still in a pause. */
  clock: PauseClock;
  /** Everything stands still: the city, the timers, the diner. */
  pause(): void;
  resume(): void;
  /** One animation frame of `seconds`. */
  tick(seconds: number): void;
  /** Called before every step: a robot driver (tests and dry runs) holds the keys here. */
  driver: (() => void) | null;
  /** True while the arrow keys drive the cab. */
  driving(): boolean;
  /** From the first pickup to the last stop, but not in the diner: the cab's radio and channel can be heard. */
  inCab(): boolean;
}

export interface GameHooks {
  door(): void;
  bump(speed: number): void;
  tick(): void;
  honk(): void;
  work(kind: "tidy" | "refuel" | "flat"): void;
  voice(id: string | null): void;
  onBreak(n: number): void;
  onDone(): void;
}

export function createGame(session: TaxiSession, config: TaxiConfig, hooks: GameHooks): Game {
  const world = createWorld(placeAt(START));
  world.hold = true; // parked at the depot until the shift starts
  const view = emptyView("plain");
  const balance = counterbalance(session.seed, config.robin.script);
  const clock = createPauseClock(session.clockTimers, () => session.now());
  world.onBounce = hooks.bump;
  world.onBump = hooks.bump;
  world.onCurb = (speed) => hooks.bump(speed * 0.4);
  const shift = createShift({
    logger: session.logger,
    opportunities: session.opportunities,
    now: clock.now,
    enterPhase: (p) => session.enterPhase(p),
    config,
    balance,
    world,
    view,
    sounds: { door: hooks.door, voice: hooks.voice },
    onBreak: hooks.onBreak,
    onDone: hooks.onDone,
  });
  const moments = createMoments({
    logger: session.logger,
    opportunities: session.opportunities,
    now: clock.now,
    config,
    balance,
    world,
    view,
    shift,
    sounds: { tick: hooks.tick, door: hooks.door, honk: hooks.honk, work: hooks.work, voice: hooks.voice },
  });
  session.progress = () => {
    const { tokens, delivered } = shift.store.getState();
    return { tokens, faresCompleted: delivered };
  };
  const step = createStepper(world, config.timeScale, () => game.driver?.());
  const driving = () =>
    !clock.paused && ["to_pickup", "boarding", "driving", "dropping", "to_diner"].includes(shift.store.getState().stage);
  // Riding along without a key (rolling, a passenger getting in) is not idleness; standing still is.
  let endHold: (() => void) | null = null;
  const game: Game = {
    world,
    view,
    shift,
    balance,
    moments,
    clock,
    driver: null,
    driving,
    inCab: () => !clock.paused && !["ready", "at_diner", "done"].includes(shift.store.getState().stage),
    pause() {
      if (clock.paused) return;
      session.logger.log("pause_open", {});
      clock.pause();
      Object.assign(world.input, NO_INPUT);
    },
    resume() {
      if (clock.paused) session.logger.log("pause_close", { pausedMs: Math.round(clock.resume()) });
    },
    tick(seconds) {
      if (clock.paused) return;
      if (!driving()) Object.assign(world.input, NO_INPUT);
      step(seconds);
      const riding = driving() && (world.hold || Math.hypot(world.car.vx, world.car.vy) > 8);
      if (riding && !endHold) endHold = session.activity.watch();
      else if (!riding && endHold) {
        endHold();
        endHold = null;
      }
    },
  };
  return game;
}
