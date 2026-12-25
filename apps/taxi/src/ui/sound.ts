import type { PayloadFor, SoundState } from "@little-worlds/schema";
import type { Logger, TimerApi } from "@little-worlds/measurement";
import { createStore } from "zustand/vanilla";

/** The game's sound settings (covariates, never a measured behavior). The audio graph follows them. */
export const soundPrefs = createStore<{ muted: boolean; volume: number }>()(() => ({ muted: false, volume: 0.7 }));

/** The sound state for session_start. */
export function soundState(): SoundState {
  return { all: !soundPrefs.getState().muted };
}

/**
 * `sound_state` (PRD §4.2, §7): on every change and every 10 s from the start of the shift.
 * `audible` is what the browser reports about the audio output (null: it reports nothing). No
 * browser tells a page whether the tab itself was muted from outside.
 */
export function createSoundLog(deps: { logger: Pick<Logger, "log">; timers: TimerApi; audible: () => boolean | null }) {
  const current = (): PayloadFor<"sound_state"> => {
    const { muted, volume } = soundPrefs.getState();
    return { muted, volume: Math.round(volume * 100) / 100, audible: deps.audible() };
  };
  let timer: ReturnType<TimerApi["setInterval"]> | null = null;
  const log = () => deps.logger.log("sound_state", current());
  return {
    start() {
      if (timer !== null) return;
      log();
      timer = deps.timers.setInterval(log, 10_000);
    },
    /** From the click or key that changed the setting. */
    changed: log,
    stop() {
      if (timer !== null) deps.timers.clearInterval(timer);
      timer = null;
    },
  };
}
export type SoundLog = ReturnType<typeof createSoundLog>;
