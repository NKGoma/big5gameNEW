import type { ConsentText, WorkshopConfig } from "@little-worlds/schema";
import { createContext, useContext, type ReactNode } from "react";
import type { WorkshopSession } from "../measurement/session.ts";

export interface WorkshopData {
  config: WorkshopConfig;
  session: WorkshopSession;
  /** Consent and debrief wording from consent.json. */
  consent: ConsentText;
  debug: boolean;
}

const Ctx = createContext<WorkshopData | null>(null);

export function WorkshopProvider({ value, children }: { value: WorkshopData; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkshop(): WorkshopData {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWorkshop outside WorkshopProvider");
  return v;
}

/** The measurement session: the one API through which game components report interactions. */
export function useMeasurement(): WorkshopSession {
  return useWorkshop().session;
}

/** The session if there is one: covariates (the sound toggle) logged from components that tests also render alone. */
export function useOptionalMeasurement(): WorkshopSession | null {
  return useContext(Ctx)?.session ?? null;
}
