import type { FestivalConfig } from "@little-worlds/schema";
import { uuidV4, type ValidationPolicy } from "@little-worlds/measurement";
import { startSession, type GateStep } from "@little-worlds/ui-kit";
import { FestivalSession } from "./measurement/session.ts";

/** Creates the measurement session and decides the first screen; runs once, outside React. */
export function bootSession(args: {
  config: FestivalConfig;
  participantId: string | null;
  appVersion: string;
  validation: ValidationPolicy;
}): { session: FestivalSession; initialStep: GateStep } {
  const sessionId = uuidV4();
  const session = new FestivalSession({
    config: args.config,
    participantId: args.participantId ?? `anon-${sessionId}`,
    sessionId,
    appVersion: args.appVersion,
    validation: args.validation,
  });
  return { session, initialStep: startSession(session) };
}
