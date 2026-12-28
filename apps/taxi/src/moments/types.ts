import type { Logger, OpportunityTracker } from "@little-worlds/measurement";
import type { TaxiConfig } from "@little-worlds/schema";
import type { Counterbalance } from "../measurement/assign.ts";
import type { SceneView } from "../render/view.ts";
import type { Shift } from "../shift/shift.ts";
import type { World } from "../sim/world.ts";

/** What every system along the way works with. Each logs its own events and never looks at another's. */
export interface MomentDeps {
  logger: Pick<Logger, "log">;
  opportunities: Pick<OpportunityTracker, "encounter">;
  /** The game's own time (without pauses). */
  now: () => number;
  config: TaxiConfig;
  balance: Counterbalance;
  world: World;
  view: SceneView;
  shift: Shift;
  sounds: MomentSounds;
}
export interface MomentSounds {
  tick(): void;
  door(): void;
  honk(): void;
  /** Robin speaks (`id`: the voice file); null: Robin stops talking. */
  voice(id: string | null): void;
  /** While something is done beside the cab, and the flat tire. */
  work(kind: "tidy" | "refuel" | "flat"): void;
}
