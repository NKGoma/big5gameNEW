import type { RadioStation, TaxiConfig } from "@little-worlds/schema";
import { MeasurementSession, OpportunityTracker, type SessionInit, type TimerApi } from "@little-worlds/measurement";
import { soundState } from "../ui/sound.ts";
import { startStationFor } from "./assign.ts";

export interface TaxiSessionInit extends Omit<SessionInit<TaxiConfig>, "sessionStart"> {
  appVersion: string;
  debug?: boolean;
}

/**
 * The First Shift session: the shared MeasurementSession (mode "T", `module: "taxi"`, the start
 * station in session_start). Game stores get its logger, activity tracker, clock and timers.
 */
export class TaxiSession extends MeasurementSession<TaxiConfig> {
  readonly startStation: RadioStation;
  /** Every measured choice the player met: the denominators (PRD §4). */
  readonly opportunities: OpportunityTracker;

  /** Set by the game: what `session_end` says about the shift. */
  progress: () => { tokens: number; faresCompleted: number } = () => ({ tokens: 0, faresCompleted: 0 });

  constructor(init: TaxiSessionInit) {
    const { appVersion, debug = false, ...rest } = init;
    super({
      ...rest,
      sessionStart: (seed) => ({
        module: "taxi",
        seed,
        appVersion,
        config: init.config,
        startStation: startStationFor(init.config, seed),
        ...(debug ? { debug } : {}),
        sound: soundState(),
      }),
    });
    this.startStation = startStationFor(init.config, this.seed);
    this.opportunities = new OpportunityTracker(this.logger);
  }

  protected override endFields() {
    return this.progress();
  }

  /** The session's timers (real in the browser, fake in tests). */
  get clockTimers(): TimerApi {
    return this.timers;
  }

  /** Session time (ms since start), the clock of event `t`. */
  now(): number {
    return this.logger.now();
  }
}
