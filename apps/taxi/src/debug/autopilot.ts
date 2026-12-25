import type { KnownNew } from "@little-worlds/schema";
import type { Path } from "../city/plan.ts";
import type { SceneView } from "../render/view.ts";
import type { Shift } from "../shift/shift.ts";
import { NO_INPUT, type Input } from "../sim/car.ts";
import type { World } from "../sim/world.ts";
import { createPilot } from "./pilot.ts";

/**
 * A driver for tests, dry runs and playtest bots (debug-capable builds only): holds the same keys as
 * a player would, along the GPS line. `pick` decides which of two offered routes it takes.
 */
export function createAutopilot(world: World, view: SceneView, shift: Shift, pick: (fare: number) => KnownNew) {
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
    Object.assign(world.input, pilot ? pilot(world.car) : NO_INPUT);
  };
}
