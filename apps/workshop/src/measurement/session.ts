import type { StationSnapshot, WorkshopConfig } from "@little-worlds/schema";
import { MeasurementSession, type SessionInit } from "@little-worlds/measurement";
import { soundState } from "../ui/audio.ts";

export interface WorkshopSessionInit extends Omit<SessionInit<WorkshopConfig>, "sessionStart"> {
  appVersion: string;
}

/**
 * The Little Workshop session: the shared MeasurementSession (mode "W", `module: "workshop"` in
 * session_start) plus the guarantee that each station's snapshot is logged at most once per
 * trigger (PRD §15: one "leave" snapshot per station).
 */
export class WorkshopSession extends MeasurementSession<WorkshopConfig> {
  private readonly snapshotsLogged = new Set<string>();

  constructor(init: WorkshopSessionInit) {
    const { appVersion, ...rest } = init;
    super({
      ...rest,
      sessionStart: (seed) => ({ module: "workshop", seed, appVersion, config: init.config, sound: soundState() }),
    });
  }

  /** Logs the snapshot unless this station already has one for this trigger. Returns whether it was logged. */
  logSnapshot(snapshot: StationSnapshot): boolean {
    const key = `${snapshot.stationId}:${snapshot.trigger}`;
    if (this.snapshotsLogged.has(key)) return false;
    this.snapshotsLogged.add(key);
    return this.logger.log("snapshot", snapshot) !== null;
  }

  hasSnapshot(stationId: number, trigger: StationSnapshot["trigger"]): boolean {
    return this.snapshotsLogged.has(`${stationId}:${trigger}`);
  }
}
