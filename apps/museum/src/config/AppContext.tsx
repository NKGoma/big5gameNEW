import type { Artwork, ConsentText, Manifest, ResearchConfig } from "@little-worlds/schema";
import { DEFAULT_CONSENT } from "@little-worlds/ui-kit";
import { createContext, useContext, type ReactNode } from "react";
import type { MuseumSession } from "../measurement/session.ts";

export interface AppData {
  config: ResearchConfig;
  manifest: Manifest;
  byId: ReadonlyMap<string, Artwork>;
  /** The participant's permutation (archive order = rating order). */
  order: readonly string[];
  session: MuseumSession;
  debug: boolean;
  /** Consent and debrief wording from consent.json. */
  consent: ConsentText;
  assetUrl: (file: string) => string;
}

const Ctx = createContext<AppData | null>(null);

export function AppProvider({ value, children }: { value: AppData; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppData {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}

/** The measurement session: the one API through which game components report interactions. */
export function useMeasurement(): MuseumSession {
  return useApp().session;
}

export function useArtwork(id: string): Artwork {
  const a = useApp().byId.get(id);
  if (!a) throw new Error(`unknown artwork ${id}`);
  return a;
}

/**
 * Accessible name for an artwork: "Artwork N", N = position in the participant's archive order.
 * Never the title (guardrail 9).
 */
export function useArtworkLabel(): (id: string) => string {
  const { order } = useApp();
  return (id: string) => `Artwork ${order.indexOf(id) + 1}`;
}

/** The wording shipped in public/consent.json; used where no consent.json is loaded (tests). */
export { DEFAULT_CONSENT };

export function makeAppData(
  args: Omit<AppData, "byId" | "assetUrl" | "order" | "consent"> & { base?: string; consent?: ConsentText },
): AppData {
  const base = args.base ?? "/";
  return {
    ...args,
    consent: args.consent ?? DEFAULT_CONSENT,
    byId: new Map(args.manifest.artworks.map((a) => [a.id, a])),
    order: args.session.archiveOrder,
    assetUrl: (file: string) => `${base}artworks/${file}`,
  };
}

/** The session if there is one: covariates (the sound toggle) logged from components that tests also render alone. */
export function useOptionalMeasurement(): MuseumSession | null {
  return useContext(Ctx)?.session ?? null;
}
