import type { ConsentText, TaxiConfig } from "@little-worlds/schema";
import { createContext, useContext, type ReactNode } from "react";
import type { TaxiSession } from "../measurement/session.ts";

export interface TaxiData {
  config: TaxiConfig;
  session: TaxiSession;
  /** Consent and debrief wording from consent.json. */
  consent: ConsentText;
  debug: boolean;
}

const Ctx = createContext<TaxiData | null>(null);

export function TaxiProvider({ value, children }: { value: TaxiData; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTaxi(): TaxiData {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTaxi outside TaxiProvider");
  return v;
}

/** The measurement session: the one API through which game components report interactions. */
export function useMeasurement(): TaxiSession {
  return useTaxi().session;
}

/** The session if there is one: covariates (the sound toggle) logged from components that tests also render alone. */
export function useOptionalMeasurement(): TaxiSession | null {
  return useContext(Ctx)?.session ?? null;
}
