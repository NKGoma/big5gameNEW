import type { KiteConfig } from "@little-worlds/schema";
import { uuidV4, type ValidationPolicy } from "@little-worlds/measurement";
import { startSession, type GateStep } from "@little-worlds/ui-kit";
import { sequence } from "./data.ts";
import { KiteSession } from "./measurement/session.ts";

/** Creates the measurement session and decides the first screen; runs once, outside React. */
export function bootSession(args: {
  config: KiteConfig;
  participantId: string | null;
  appVersion: string;
  validation: ValidationPolicy;
}): { session: KiteSession; initialStep: GateStep } {
  const sessionId = uuidV4();
  const session = new KiteSession({
    config: args.config,
    participantId: args.participantId ?? `anon-${sessionId}`,
    sessionId,
    appVersion: args.appVersion,
    validation: args.validation,
  });
  sequence(session.sequence); // refuse a sequence that does not exist yet, before anything is shown
  return { session, initialStep: startSession(session) };
}
