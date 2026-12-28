import type { ConsentText, KiteConfig } from "@little-worlds/schema";
import { createContext, useContext, type ReactNode } from "react";
import type { KiteSession } from "../measurement/session.ts";

export interface KiteData {
  config: KiteConfig;
  session: KiteSession;
  /** Consent and debrief wording from consent.json. */
  consent: ConsentText;
  debug: boolean;
}

const Ctx = createContext<KiteData | null>(null);

export function KiteProvider({ value, children }: { value: KiteData; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useKite(): KiteData {
  const v = useContext(Ctx);
  if (!v) throw new Error("useKite outside KiteProvider");
  return v;
}

/** The measurement session: the one API through which game components report interactions. */
export function useMeasurement(): KiteSession {
  return useKite().session;
}

/** The session if there is one: covariates (the sound toggle) logged from components that tests also render alone. */
export function useOptionalMeasurement(): KiteSession | null {
  return useContext(Ctx)?.session ?? null;
}
