import { useAudioPrefs } from "./audio.ts";

/** Mute toggle for sound effects, plus an optional ambient room tone (off by default). */
export function SoundToggle() {
  const { sfxOn, musicOn, setSfx, setMusic } = useAudioPrefs();
  return (
    <div className="sound-toggle" role="group" aria-label="Sound">
      <button
        type="button"
        className="icon-btn icon-btn--small"
        aria-pressed={sfxOn}
        aria-label="Sound effects"
        onClick={() => setSfx(!sfxOn)}
      >
        <span aria-hidden="true">{sfxOn ? "🔊" : "🔈"}</span>
      </button>
      <button
        type="button"
        className="icon-btn icon-btn--small"
        aria-pressed={musicOn}
        aria-label="Room ambience"
        onClick={() => setMusic(!musicOn)}
      >
        <span aria-hidden="true">{musicOn ? "♪" : "♪̸"}</span>
      </button>
    </div>
  );
}
