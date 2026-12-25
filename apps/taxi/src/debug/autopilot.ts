import type { KnownNew } from "@little-worlds/schema";
import type { Path } from "../city/plan.ts";
import type { SceneView } from "../render/view.ts";
import type { Shift } from "../shift/shift.ts";
import { NO_INPUT, type Input } from "../sim/car.ts";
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

/**
 * A driver for tests, dry runs and playtest bots (debug-capable builds only): holds the same keys as
 * a player would, along the GPS line. `pick` decides which of two offered routes it takes.
 */
export function createAutopilot(
  world: World,
  view: SceneView,
  shift: Shift,
  pick: (fare: number) => KnownNew,
  hold: (want: Input) => void = (want) => Object.assign(world.input, want),
) {
  let path: Path | null = null;
  let pilot: ((car: World["car"]) => Input) | null = null;
  return () => {
    const s = shift.store.getState();
    let want = view.lines.find((l) => l.main)?.path ?? null;
    if (s.routes && s.routes.choice === null) want = pick(s.fare) === "known" ? s.routes.known.path : s.routes.other.path;
    if (want !== path) {
      path = want;
      pilot = want ? createPilot(want) : null;
    }
    hold(pilot ? pilot(world.car) : NO_INPUT);
  };
}
