import {
  FRAME_STYLES,
  FURNITURE_ITEMS,
  LIGHTING_PRESETS,
  WALL_COLORS,
  type FrameStyle,
  type FurnitureItem,
  type LightingPreset,
  type WallColor,
} from "@little-worlds/schema";
import { sfx } from "../ui/audio.ts";
import { useMuseum } from "./MuseumContext.tsx";

export const WALL_LABELS: Record<WallColor, string> = {
  "warm-white": "Warm white",
  sage: "Sage",
  terracotta: "Terracotta",
  "deep-blue": "Deep blue",
};
export const LIGHT_LABELS: Record<LightingPreset, string> = {
  daylight: "Daylight",
  "warm-evening": "Warm evening",
  spotlights: "Spotlights",
};
export const FRAME_LABELS: Record<FrameStyle, string> = {
  "thin-black": "Thin black",
  gilded: "Gilded",
  "natural-wood": "Natural wood",
};
const FURNITURE_LABELS: Record<FurnitureItem, string> = { bench: "Bench", plant: "Plant", rug: "Rug" };

/** Every option is available from the start; nothing is earned (guardrail 6). */
export function CustomizePanel({ onClose }: { onClose: () => void }) {
  const settings = useMuseum((s) => s.settings);
  const setWall = useMuseum((s) => s.setWall);
  const setLighting = useMuseum((s) => s.setLighting);
  const setFrame = useMuseum((s) => s.setFrame);
  const toggleFurniture = useMuseum((s) => s.toggleFurniture);
  const allFrames = settings.frames.every((f) => f === settings.frames[0]) ? settings.frames[0] : null;

  return (
    <section
      className="customize"
      aria-label="Customize"
      data-testid="customize-panel"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <header className="customize-head">
        <h2>Customize</h2>
        <button type="button" className="icon-btn icon-btn--small" aria-label="Close customize" onClick={onClose}>
          ×
        </button>
      </header>

      <fieldset className="opt-group">
        <legend>Walls</legend>
        <div className="opt-row">
          {WALL_COLORS.map((w) => (
            <button
              key={w}
              type="button"
              className={`swatch swatch--wall wall--${w}`}
              aria-pressed={settings.wall === w}
              aria-label={WALL_LABELS[w]}
              title={WALL_LABELS[w]}
              onClick={() => {
                setWall(w);
                sfx("toggle");
              }}
              data-value={w}
            />
          ))}
        </div>
      </fieldset>

      <fieldset className="opt-group">
        <legend>Lighting</legend>
        <div className="opt-row">
          {LIGHTING_PRESETS.map((l) => (
            <button
              key={l}
              type="button"
              className={`chip-opt light-chip light-chip--${l}`}
              aria-pressed={settings.lighting === l}
              onClick={() => {
                setLighting(l);
                sfx("toggle");
              }}
              data-value={l}
            >
              {LIGHT_LABELS[l]}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="opt-group">
        <legend>All frames</legend>
        <div className="opt-row">
          {FRAME_STYLES.map((f) => (
            <button
              key={f}
              type="button"
              className="chip-opt frame-chip"
              aria-pressed={allFrames === f}
              onClick={() => {
                setFrame(f);
                sfx("toggle");
              }}
              data-value={f}
            >
              <span className={`frame-sample frame--${f}`} aria-hidden="true" />
              {FRAME_LABELS[f]}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="opt-group">
        <legend>Furniture</legend>
        <div className="opt-row">
          {FURNITURE_ITEMS.map((f) => (
            <button
              key={f}
              type="button"
              className="chip-opt"
              aria-pressed={settings.furniture.includes(f)}
              onClick={() => {
                toggleFurniture(f);
                sfx("toggle");
              }}
              data-value={f}
            >
              {FURNITURE_LABELS[f]}
            </button>
          ))}
        </div>
      </fieldset>
    </section>
  );
}

/** Frame choice for a single slot (shown in the inspect view of a displayed artwork). */
export function SlotFramePicker({ slot }: { slot: number }) {
  const frame = useMuseum((s) => s.settings.frames[slot]);
  const setFrame = useMuseum((s) => s.setFrame);
  return (
    <div className="slot-frames" role="group" aria-label="Frame for this place">
      {FRAME_STYLES.map((f) => (
        <button
          key={f}
          type="button"
          className="chip-opt frame-chip"
          aria-pressed={frame === f}
          onClick={() => {
            setFrame(f, slot);
            sfx("toggle");
          }}
          data-value={f}
        >
          <span className={`frame-sample frame--${f}`} aria-hidden="true" />
          {FRAME_LABELS[f]}
        </button>
      ))}
    </div>
  );
}
