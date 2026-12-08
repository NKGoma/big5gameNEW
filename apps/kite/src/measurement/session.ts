import type { KiteConfig, KiteVersion, SequenceId } from "@little-worlds/schema";
import { MeasurementSession, type SessionInit, type TimerApi } from "@little-worlds/measurement";
import { soundState } from "../ui/audio.ts";
import { sequenceFor, versionFor } from "./assign.ts";

export interface KiteSessionInit extends Omit<SessionInit<KiteConfig>, "sessionStart"> {
  appVersion: string;
}

/**
 * The Wind Traveller session: the shared MeasurementSession (mode "K", `module: "kite"`, the
 * version and the sequence in session_start). Game stores get its logger, activity tracker, clock
 * and timers.
 */
export class KiteSession extends MeasurementSession<KiteConfig> {
  readonly version: KiteVersion;
  readonly sequence: SequenceId;

  constructor(init: KiteSessionInit) {
    const { appVersion, ...rest } = init;
    let assigned: { version: KiteVersion; sequence: SequenceId } | null = null;
    const assign = (seed: number) =>
      (assigned ??= { version: versionFor(init.config, seed), sequence: sequenceFor(init.config, seed) });
    super({
      ...rest,
      sessionStart: (seed) => ({
        module: "kite",
        seed,
        appVersion,
        config: init.config,
        ...assign(seed),
        sound: soundState(),
      }),
    });
    const a = assign(this.seed);
    this.version = a.version;
    this.sequence = a.sequence;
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
