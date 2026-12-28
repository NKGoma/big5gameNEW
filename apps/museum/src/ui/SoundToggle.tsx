import { useOptionalMeasurement } from "../config/AppContext.tsx";
import { useAudioPrefs } from "./audio.ts";

function SpeakerIcon({ on }: { on: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" stroke="none" />
      {on ? (
        <>
          <path d="M16 9.5a3.5 3.5 0 0 1 0 5" />
          <path d="M18.5 7a7 7 0 0 1 0 10" />
        </>
      ) : (
        <path d="M17 9l5 6M22 9l-5 6" />
      )}
    </svg>
  );
}

function AmbienceIcon({ on }: { on: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d="M3 12c2-3 4-3 6 0s4 3 6 0 4-3 6 0" />
      <path d="M3 17c2-3 4-3 6 0s4 3 6 0 4-3 6 0" opacity="0.55" />
      {!on && <path d="M4 4l16 16" />}
    </svg>
  );
}

/**
 * Mute toggle for sound effects (default on), plus an ambient room tone (default off). Changes are
 * logged as `sound_toggle` (a covariate, not a measured behavior).
 */
export function SoundToggle() {
  const { sfxOn, musicOn, setSfx, setMusic } = useAudioPrefs();
  const session = useOptionalMeasurement();
  return (
    <div className="sound-toggle" role="group" aria-label="Sound">
      <button
        type="button"
        className="icon-btn icon-btn--small"
        aria-pressed={sfxOn}
        aria-label="Sound effects"
        onClick={() => {
          setSfx(!sfxOn);
          session?.logger.log("sound_toggle", { channel: "effects", on: !sfxOn });
        }}
      >
        <SpeakerIcon on={sfxOn} />
      </button>
      <button
        type="button"
        className="icon-btn icon-btn--small"
        aria-pressed={musicOn}
        aria-label="Room ambience"
        onClick={() => {
          setMusic(!musicOn);
          session?.logger.log("sound_toggle", { channel: "ambience", on: !musicOn });
        }}
      >
        <AmbienceIcon on={musicOn} />
      </button>
    </div>
  );
}
