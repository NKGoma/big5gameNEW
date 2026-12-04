import type { Artwork, ConsentText, Manifest, ResearchConfig } from "@tiny-museum/schema";
import { createContext, useContext, type ReactNode } from "react";
import type { MeasurementSession } from "../measurement/session.ts";

export interface AppData {
  config: ResearchConfig;
  manifest: Manifest;
  byId: ReadonlyMap<string, Artwork>;
  /** The participant's permutation (archive order = rating order). */
  order: readonly string[];
  session: MeasurementSession;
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
export function useMeasurement(): MeasurementSession {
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
export const DEFAULT_CONSENT: ConsentText = {
  version: "TO_VERIFY",
  placeholder: true,
  title: "Before you begin",
  paragraphs: [
    "This is a short study in which you play a small game in your web browser. The game records how you interact with it (for example which buttons you press and when). No name or contact details are collected.",
    "Taking part is voluntary. You can stop at any time by closing this window.",
  ],
  agreeLabel: "I agree, start",
  declineLabel: "No, thanks",
  debrief: [],
};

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
