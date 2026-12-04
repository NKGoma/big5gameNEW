import type { Manifest, ResearchConfig } from "@tiny-museum/schema";
import type { InitialStep } from "./App.tsx";
import { deviceClass } from "./measurement/device.ts";
import { uuidV4 } from "./measurement/rng.ts";
import { MeasurementSession } from "./measurement/session.ts";
import type { ValidationPolicy } from "./measurement/logger.ts";

export interface BootArgs {
  config: ResearchConfig;
  participantId: string | null;
  manifest: Manifest;
  appVersion: string;
  validation: ValidationPolicy;
}

/**
 * Creates the measurement session and decides the first screen. Everything here runs once,
 * outside React, so no event can be logged twice by a re-render.
 */
export function bootSession(args: BootArgs): { session: MeasurementSession; initialStep: InitialStep } {
  const sessionId = uuidV4();
  const session = new MeasurementSession({
    config: args.config,
    participantId: args.participantId ?? `anon-${sessionId}`,
    sessionId,
    manifestVersion: args.manifest.version,
    artworkIds: args.manifest.artworks.map((a) => a.id),
    appVersion: args.appVersion,
    validation: args.validation,
  });
  session.start();
  session.attachPageLifecycle();

  if (!args.config.allowedDevices.includes(deviceClass())) {
    // PRD §11: friendly screen, log device_info only (no consent screen is reached).
    session.enableTransport();
    void session.transport.flush(true);
    return { session, initialStep: "device-blocked" };
  }

  session.logArchiveOrder();
  if (!args.config.showConsent) {
    session.enableTransport();
    session.enterPhase("intro");
    return { session, initialStep: "intro" };
  }
  return { session, initialStep: "consent" };
}
