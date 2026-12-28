import type { Manifest, ResearchConfig } from "@little-worlds/schema";
import type { InitialStep } from "./App.tsx";
import { uuidV4, type ValidationPolicy } from "@little-worlds/measurement";
import { startSession } from "@little-worlds/ui-kit";
import { MuseumSession } from "./measurement/session.ts";

export interface BootArgs {
  config: ResearchConfig;
  participantId: string | null;
  manifest: Manifest;
  appVersion: string;
  validation: ValidationPolicy;
}

/**
 * Creates the measurement session and decides the first screen (startSession in
 * @little-worlds/ui-kit). The archive order is logged once the device is allowed, before consent.
 */
export function bootSession(args: BootArgs): { session: MuseumSession; initialStep: InitialStep } {
  const sessionId = uuidV4();
  const session = new MuseumSession({
    config: args.config,
    participantId: args.participantId ?? `anon-${sessionId}`,
    sessionId,
    manifestVersion: args.manifest.version,
    artworkIds: args.manifest.artworks.map((a) => a.id),
    appVersion: args.appVersion,
    validation: args.validation,
  });
  const initialStep = startSession(session, { beforeConsent: () => session.logArchiveOrder() });
  return { session, initialStep };
}
