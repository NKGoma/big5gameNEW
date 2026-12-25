import type { SoundState } from "@little-worlds/schema";
import { createStore } from "zustand/vanilla";

/** The game's sound settings (covariates, never a measured behavior). The audio graph follows them. */
export const soundPrefs = createStore<{ muted: boolean; volume: number }>()(() => ({ muted: false, volume: 0.7 }));

/** The sound state for session_start. */
export function soundState(): SoundState {
  return { all: !soundPrefs.getState().muted };
}
