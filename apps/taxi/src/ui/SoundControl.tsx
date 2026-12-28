import { useRef } from "react";
import { useStore } from "zustand";
import { COPY } from "../copy.ts";
import { soundPrefs, type SoundLog } from "./sound.ts";

/** Mute and volume. A covariate (PRD §4.2): logged with `sound_state`, from the player's own click or key. */
export function SoundControl({ log }: { log: SoundLog }) {
  const { muted, volume } = useStore(soundPrefs);
  const moved = useRef(false);
  const settle = () => {
    if (!moved.current) return;
    moved.current = false;
    log.changed();
  };
  return (
    <div className="sound" data-testid="sound">
      <button
        type="button"
        aria-pressed={!muted}
        aria-label={COPY.sound}
        data-testid="sound-toggle"
        onClick={(e) => {
          soundPrefs.setState({ muted: !muted });
          log.changed();
          if (e.detail > 0) e.currentTarget.blur();
        }}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
          <path
            d={muted ? "M16 9l5 6M21 9l-5 6" : "M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </button>
      <input
        type="range"
        min="0"
        max="100"
        step="5"
        value={Math.round(volume * 100)}
        aria-label={COPY.volume}
        onChange={(e) => {
          moved.current = true;
          soundPrefs.setState({ volume: Number(e.target.value) / 100 });
        }}
        onPointerUp={(e) => {
          settle();
          e.currentTarget.blur();
        }}
        onKeyUp={settle}
        onBlur={settle}
      />
    </div>
  );
}
