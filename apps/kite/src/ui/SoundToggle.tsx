import { useStore } from "zustand";
import { useOptionalMeasurement } from "../config/AppContext.tsx";
import { soundPrefs } from "./audio.ts";

/** The wind and music on or off (on by default). The same for everyone. Changes are
 * logged as `sound_toggle` (a covariate, not a measured behavior). */
export function SoundToggle() {
  const on = useStore(soundPrefs, (s) => s.on);
  const session = useOptionalMeasurement();
  return (
    <button
      type="button"
      className="btn sound-toggle"
      aria-pressed={on}
      aria-label="Sound"
      data-testid="sound-toggle"
      onClick={() => {
        soundPrefs.getState().setOn(!on);
        session?.logger.log("sound_toggle", { channel: "all", on: !on });
      }}
    >
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
        {on ? (
          <path
            d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        ) : (
          <path d="M16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        )}
      </svg>
    </button>
  );
}
