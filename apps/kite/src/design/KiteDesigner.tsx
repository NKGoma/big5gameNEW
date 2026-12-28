import { KITE_COLORS, KITE_PATTERNS, KITE_SHAPES, KITE_TAILS, type KiteDesign } from "@little-worlds/schema";
import { useState, type ReactNode } from "react";
import { COLOR_NAMES, KITE_HEX, PATTERN_NAMES, SHAPE_NAMES, TAIL_NAMES } from "../art/colors.ts";
import { KiteArt } from "../art/KiteArt.tsx";
import { COPY } from "../copy.ts";

/**
 * Kite design (wind traveller PRD §5.1): shape, two colors, tail, pattern, as native radio groups
 * (keyboard: Tab between groups, arrows within). "Ready" is always available; nothing is required.
 * The design is a covariate only and is never changed by anything later in the game.
 */
export function KiteDesigner({ initial, onReady }: { initial: KiteDesign; onReady: (design: KiteDesign) => void }) {
  const [design, setDesign] = useState<KiteDesign>(initial);
  const set = (patch: Partial<KiteDesign>) => setDesign((d) => ({ ...d, ...patch }));
  return (
    <main className="screen kite-design" data-testid="design">
      <h1 className="design-title">{COPY.designTitle}</h1>
      <p className="design-hint">{COPY.designHint}</p>
      <div className="design-body">
        <div className="design-preview" data-testid="design-preview">
          <KiteArt design={design} size={170} label={describe(design)} />
        </div>
        <div className="design-options">
          <Group legend={COPY.shape} name="shape">
            {KITE_SHAPES.map((s) => (
              <Choice
                key={s}
                name="shape"
                value={s}
                checked={design.shape === s}
                onChange={() => set({ shape: s })}
                label={SHAPE_NAMES[s]}
              />
            ))}
          </Group>
          <Group legend={COPY.mainColor} name="main">
            {KITE_COLORS.map((c) => (
              <Choice
                key={c}
                name="main"
                value={c}
                checked={design.colors[0] === c}
                onChange={() => set({ colors: [c, design.colors[1]] })}
                label={COLOR_NAMES[c]}
                swatch={KITE_HEX[c]}
              />
            ))}
          </Group>
          <Group legend={COPY.accentColor} name="accent">
            {KITE_COLORS.map((c) => (
              <Choice
                key={c}
                name="accent"
                value={c}
                checked={design.colors[1] === c}
                onChange={() => set({ colors: [design.colors[0], c] })}
                label={COLOR_NAMES[c]}
                swatch={KITE_HEX[c]}
              />
            ))}
          </Group>
          <Group legend={COPY.tail} name="tail">
            {KITE_TAILS.map((t) => (
              <Choice
                key={t}
                name="tail"
                value={t}
                checked={design.tail === t}
                onChange={() => set({ tail: t })}
                label={TAIL_NAMES[t]}
              />
            ))}
          </Group>
          <Group legend={COPY.pattern} name="pattern">
            {KITE_PATTERNS.map((p) => (
              <Choice
                key={p}
                name="pattern"
                value={p}
                checked={design.pattern === p}
                onChange={() => set({ pattern: p })}
                label={PATTERN_NAMES[p]}
              />
            ))}
          </Group>
        </div>
      </div>
      <button type="button" className="btn btn--primary btn--large" data-testid="ready" onClick={() => onReady(design)}>
        {COPY.ready}
      </button>
    </main>
  );
}

function describe(d: KiteDesign): string {
  return `A ${COLOR_NAMES[d.colors[0]].toLowerCase()} ${SHAPE_NAMES[d.shape].toLowerCase()} kite with ${COLOR_NAMES[d.colors[1]].toLowerCase()} ${PATTERN_NAMES[d.pattern].toLowerCase()} pattern and a ${TAIL_NAMES[d.tail].toLowerCase()} tail`;
}

function Group({ legend, name, children }: { legend: string; name: string; children: ReactNode }) {
  return (
    <fieldset className="design-group" data-testid={`group-${name}`}>
      <legend>{legend}</legend>
      <div className="design-choices">{children}</div>
    </fieldset>
  );
}

function Choice({
  name,
  value,
  checked,
  onChange,
  label,
  swatch,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  label: string;
  swatch?: string;
}) {
  return (
    <label className={`design-choice ${swatch ? "design-choice--swatch" : ""}`}>
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} data-testid={`${name}-${value}`} />
      <span className="choice-face">
        {swatch ? <span className="swatch" style={{ background: swatch }} aria-hidden="true" /> : null}
        <span className={swatch ? "visually-hidden" : "choice-label"}>{label}</span>
      </span>
    </label>
  );
}
