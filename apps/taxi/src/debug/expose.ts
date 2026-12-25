import type { KnownNew } from "@little-worlds/schema";
import type { Game } from "../game.ts";
import { createAutopilot, pressKeys } from "./autopilot.ts";

export interface TaxiDebug {
  game: Game;
  /** Lets a robot driver take the wheel: it presses the arrow keys and turns into the picked street. */
  drive(pick: KnownNew | ((fare: number) => KnownNew)): void;
  stop(): void;
}

/** `window.__taxi`: only with `debug=1`, which participant builds do not have (tests and dry runs). */
export function exposeDriver(game: Game): () => void {
  const w = window as { __taxi?: TaxiDebug };
  w.__taxi = {
    game,
    drive(pick) {
      game.driver = createAutopilot(
        game.world,
        game.view,
        game.shift,
        typeof pick === "function" ? pick : () => pick,
        pressKeys(),
      );
    },
    stop() {
      game.driver = null;
    },
  };
  return () => {
    delete w.__taxi;
  };
}
