import type { TaxiConfig } from "@little-worlds/schema";
import { uuidV4, type ValidationPolicy } from "@little-worlds/measurement";
import { startSession, type GateStep } from "@little-worlds/ui-kit";
import { TaxiSession } from "./measurement/session.ts";

/** Creates the measurement session and decides the first screen; runs once, outside React. */
export function bootSession(args: {
  config: TaxiConfig;
  participantId: string | null;
  appVersion: string;
  validation: ValidationPolicy;
  debug?: boolean;
}): { session: TaxiSession; initialStep: GateStep } {
  const sessionId = uuidV4();
  const session = new TaxiSession({
    config: args.config,
    participantId: args.participantId ?? `anon-${sessionId}`,
    sessionId,
    appVersion: args.appVersion,
    validation: args.validation,
    debug: args.debug,
  });
  return { session, initialStep: startSession(session) };
}
