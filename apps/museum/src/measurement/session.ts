import type { ResearchConfig } from "@little-worlds/schema";
import { MeasurementSession, computeArchiveOrder, type SessionInit } from "@little-worlds/measurement";
import { ViewingTracker } from "./viewing.ts";
import { soundState } from "../ui/audio.ts";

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
  private readonly thumbsSeen = new Set<string>();

  constructor(init: MuseumSessionInit) {
    const { manifestVersion, artworkIds, appVersion, ...rest } = init;
    super({
      ...rest,
      sessionStart: (seed) => ({
        module: "museum",
        seed,
        appVersion,
        manifestVersion,
        config: init.config,
        sound: soundState(),
      }),
    });
    this.archiveOrder = computeArchiveOrder(artworkIds, this.seed);
    this.viewing = new ViewingTracker(this.logger, this.activity, this.timers);
  }

  /** Logs the participant's order. Called once the session continues past the device check. */
  logArchiveOrder(): void {
    this.logger.log("archive_order", { order: [...this.archiveOrder] });
  }

  /**
   * Logs `thumb_visible` the first time an archive thumbnail is at least half in view; later
   * sightings of the same artwork are ignored. Returns whether an event was logged.
   */
  thumbVisible(artworkId: string): boolean {
    if (this.thumbsSeen.has(artworkId) || !this.archiveOrder.includes(artworkId)) return false;
    this.thumbsSeen.add(artworkId);
    this.logger.log("thumb_visible", { artworkId });
    return true;
  }

  /** An inspect view still open at the end is closed (artwork_close) before session_end. */
  protected override beforeEnd(): void {
    this.viewing.close();
  }
}
