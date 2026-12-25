import type { RadioStation, TaxiConfig } from "@little-worlds/schema";
import { MeasurementSession, type SessionInit, type TimerApi } from "@little-worlds/measurement";
import { soundState } from "../ui/sound.ts";
import { startStationFor } from "./assign.ts";

export interface TaxiSessionInit extends Omit<SessionInit<TaxiConfig>, "sessionStart"> {
  appVersion: string;
}

/**
 * The First Shift session: the shared MeasurementSession (mode "T", `module: "taxi"`, the start
 * station in session_start). Game stores get its logger, activity tracker, clock and timers.
 */
export class TaxiSession extends MeasurementSession<TaxiConfig> {
  readonly startStation: RadioStation;

  constructor(init: TaxiSessionInit) {
    const { appVersion, ...rest } = init;
    super({
      ...rest,
      sessionStart: (seed) => ({
        module: "taxi",
        seed,
        appVersion,
        config: init.config,
        startStation: startStationFor(init.config, seed),
        sound: soundState(),
      }),
    });
    this.startStation = startStationFor(init.config, this.seed);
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
