import type { FestivalConfig } from "@little-worlds/schema";
import { MeasurementSession, type SessionInit, type TimerApi } from "@little-worlds/measurement";
import { soundState } from "../ui/audio.ts";

export interface FestivalSessionInit extends Omit<SessionInit<FestivalConfig>, "sessionStart"> {
  appVersion: string;
}

/**
 * The Lantern Festival session: the shared MeasurementSession (mode "F", `module: "festival"` and
 * the day in session_start). Game stores get its logger, activity tracker, clock and timers.
 */
export class FestivalSession extends MeasurementSession<FestivalConfig> {
  constructor(init: FestivalSessionInit) {
    const { appVersion, ...rest } = init;
    super({
      ...rest,
      sessionStart: (seed) => ({
        module: "festival",
        day: init.config.day,
        seed,
        appVersion,
        config: init.config,
        sound: soundState(),
      }),
    });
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
