import type { BoatDesign, ConsentText, FestivalConfig } from "@little-worlds/schema";
import { createContext, useContext, type ReactNode } from "react";
import type { FestivalSession } from "../measurement/session.ts";

export interface FestivalData {
  config: FestivalConfig;
  session: FestivalSession;
  /** Consent and debrief wording from consent.json. */
  consent: ConsentText;
  debug: boolean;
  /** Day 2: the boat design loaded from the profile endpoint at start-up (null: none, the default is used). */
  savedBoat: BoatDesign | null;
}

const Ctx = createContext<FestivalData | null>(null);

export function FestivalProvider({ value, children }: { value: FestivalData; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFestival(): FestivalData {
  const v = useContext(Ctx);
  if (!v) throw new Error("useFestival outside FestivalProvider");
  return v;
}

/** The measurement session: the one API through which game components report interactions. */
export function useMeasurement(): FestivalSession {
  return useFestival().session;
}

/** The session if there is one: covariates (the sound toggle) logged from components that tests also render alone. */
export function useOptionalMeasurement(): FestivalSession | null {
  return useContext(Ctx)?.session ?? null;
}
