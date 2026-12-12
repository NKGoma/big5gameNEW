import type { WorkshopConfig } from "@little-worlds/schema";
import { uuidV4, type ValidationPolicy } from "@little-worlds/measurement";
import { startSession, type GateStep } from "@little-worlds/ui-kit";
import { WorkshopSession } from "./measurement/session.ts";

/** Creates the measurement session and decides the first screen; runs once, outside React. */
export function bootSession(args: {
  config: WorkshopConfig;
  participantId: string | null;
  appVersion: string;
  validation: ValidationPolicy;
}): { session: WorkshopSession; initialStep: GateStep } {
  const sessionId = uuidV4();
  const session = new WorkshopSession({
    config: args.config,
    participantId: args.participantId ?? `anon-${sessionId}`,
    sessionId,
    appVersion: args.appVersion,
    validation: args.validation,
  });
  return { session, initialStep: startSession(session) };
}
