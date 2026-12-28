import { BOAT_COLORS, LANTERN_COLORS, SAILS, type BoatDesign } from "@little-worlds/schema";
import { useRef, useState } from "react";
import { BoatArt } from "./BoatArt.tsx";
import { BOAT_COLOR_LABELS, BOAT_HEX, LANTERN_COLOR_LABELS, LANTERN_HEX, SAIL_LABELS } from "./colors.ts";

export const READY_LABEL = "Ready";

/** One radio group of equal swatches in a fixed order (arrow keys move within it). */
function Choice<K extends string>({
  label,
  options,
  value,
  onChange,
  swatch,
  name,
}: {
  label: string;
  options: readonly K[];
  value: K;
  onChange: (v: K) => void;
  swatch: (k: K) => { text: string; color?: string };
  name: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const j = (i + d + options.length) % options.length;
    onChange(options[j]!);
    refs.current[j]?.focus();
  };
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div role="radiogroup" aria-label={label} className="choice-row">
        {options.map((k, i) => {
          const s = swatch(k);
          const on = k === value;
          return (
            <button
              key={k}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              className={`swatch ${on ? "is-on" : ""}`}
              data-testid={`${name}-${k}`}
              onClick={() => onChange(k)}
              onKeyDown={(e) => onKey(e, i)}
            >
              {s.color && <span className="swatch-dot" style={{ background: s.color }} aria-hidden="true" />}
              <span className="swatch-text">{s.text}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * Boat customization (PRD §4.1): boat color, lantern color, sail design; about 30–60 s, or straight
 * to "Ready". Logged once, on Ready (`boat_customize`, with time on screen and number of changes).
 * Cosmetic only: never scored for Extraversion or Agreeableness.
 */
export function Customize({
  initial,
  now,
  onReady,
}: {
  initial: BoatDesign;
  now: () => number;
  onReady: (design: BoatDesign, stats: { ms: number; changes: number }) => void;
}) {
  const [design, setDesign] = useState(initial);
  const [shownAt] = useState(now);
  const changes = useRef(0);
  const change = (patch: Partial<BoatDesign>) => {
    changes.current++;
    setDesign((d) => ({ ...d, ...patch }));
  };
  return (
    <main className="screen screen--customize" data-testid="customize">
      <div className="customize">
        <BoatArt design={design} className="customize-boat" />
        <div className="customize-choices">
          <Choice
            name="boat"
            label="Boat"
            options={BOAT_COLORS}
            value={design.boatColor}
            onChange={(boatColor) => change({ boatColor })}
            swatch={(k) => ({ text: BOAT_COLOR_LABELS[k], color: BOAT_HEX[k] })}
          />
          <Choice
            name="lantern"
            label="Lantern"
            options={LANTERN_COLORS}
            value={design.lanternColor}
            onChange={(lanternColor) => change({ lanternColor })}
            swatch={(k) => ({ text: LANTERN_COLOR_LABELS[k], color: LANTERN_HEX[k] })}
          />
          <Choice
            name="sail"
            label="Sail"
            options={SAILS}
            value={design.sail}
            onChange={(sail) => change({ sail })}
            swatch={(k) => ({ text: SAIL_LABELS[k] })}
          />
          <button
            type="button"
            className="btn btn--primary btn--large"
            data-testid="ready"
            autoFocus
            onClick={() => onReady(design, { ms: Math.max(0, Math.round(now() - shownAt)), changes: changes.current })}
          >
            {READY_LABEL}
          </button>
        </div>
      </div>
    </main>
  );
}
