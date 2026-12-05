import { createContext, useContext, type ReactNode } from "react";
import { useStore } from "zustand";
import type { MuseumActions, MuseumState, MuseumStore } from "./store.ts";

const Ctx = createContext<MuseumStore | null>(null);

export function MuseumProvider({ store, children }: { store: MuseumStore; children: ReactNode }) {
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useMuseumStore(): MuseumStore {
  const s = useContext(Ctx);
  if (!s) throw new Error("useMuseum outside MuseumProvider");
  return s;
}

export function useMuseum<T>(selector: (s: MuseumState & MuseumActions) => T): T {
  return useStore(useMuseumStore(), selector);
}
