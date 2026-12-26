import type { TaxiConfig } from "@little-worlds/schema";
import { START, placeAt } from "./city/plan.ts";
import { counterbalance, type Counterbalance } from "./measurement/assign.ts";
import type { TaxiSession } from "./measurement/session.ts";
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
  /** One animation frame of `seconds`. */
  tick(seconds: number): void;
  /** Called before every step: a robot driver (tests and dry runs) holds the keys here. */
  driver: (() => void) | null;
  /** True while the arrow keys drive the cab. */
  driving(): boolean;
}

export interface GameHooks {
  door(): void;
  chime(): void;
  bump(speed: number): void;
  voice(id: string): void;
  onBreak(n: number): void;
  onDone(): void;
}

export function createGame(session: TaxiSession, config: TaxiConfig, hooks: GameHooks): Game {
  const world = createWorld(placeAt(START));
  world.hold = true; // parked at the depot until the shift starts
  const view = emptyView("plain");
  const balance = counterbalance(session.seed);
  world.onBounce = hooks.bump;
  world.onBump = hooks.bump;
  const shift = createShift({
    logger: session.logger,
    opportunities: session.opportunities,
    now: () => session.now(),
    enterPhase: (p) => session.enterPhase(p),
    config,
    balance,
    world,
    view,
    sounds: { door: hooks.door, chime: hooks.chime, voice: hooks.voice },
    onBreak: hooks.onBreak,
    onDone: hooks.onDone,
  });
  const step = createStepper(world, config.timeScale, () => game.driver?.());
  const driving = () => ["to_pickup", "boarding", "driving", "dropping", "to_diner"].includes(shift.store.getState().stage);
  // Riding along without a key (rolling, a passenger getting in) is not idleness; standing still is.
  let endHold: (() => void) | null = null;
  const game: Game = {
    world,
    view,
    shift,
    balance,
    driver: null,
    driving,
    tick(seconds) {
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
