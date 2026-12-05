import type { ResearchConfig } from "@little-worlds/schema";
import { MeasurementSession, computeArchiveOrder, type SessionInit } from "@little-worlds/measurement";
import { ViewingTracker } from "./viewing.ts";

export interface MuseumSessionInit extends Omit<SessionInit<ResearchConfig>, "sessionStart"> {
  manifestVersion: string;
  artworkIds: readonly string[];
  appVersion: string;
}

/**
 * The Tiny Museum session: the shared MeasurementSession plus the participant's archive order
 * and the artwork ViewingTracker.
 */
export class MuseumSession extends MeasurementSession<ResearchConfig> {
  /** The participant's permutation of artwork ids (archive order = rating order). */
  readonly archiveOrder: readonly string[];
  readonly viewing: ViewingTracker;

  constructor(init: MuseumSessionInit) {
    const { manifestVersion, artworkIds, appVersion, ...rest } = init;
    super({
      ...rest,
      sessionStart: (seed) => ({ seed, appVersion, manifestVersion, config: init.config }),
    });
    this.archiveOrder = computeArchiveOrder(artworkIds, this.seed);
    this.viewing = new ViewingTracker(this.logger, this.activity, this.timers);
  }

  /** Logs the participant's order. Called once the session continues past the device check. */
  logArchiveOrder(): void {
    this.logger.log("archive_order", { order: [...this.archiveOrder] });
  }

  /** An inspect view still open at the end is closed (artwork_close) before session_end. */
  protected override beforeEnd(): void {
    this.viewing.close();
  }
}
