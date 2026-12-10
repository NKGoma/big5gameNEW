import type { BoatDesign } from "@little-worlds/schema";
import { useEffect, useRef } from "react";
import { BoatArt } from "../boat/BoatArt.tsx";
import { useStore } from "zustand";
import { COPY } from "../copy.ts";
import type { DockStore } from "./dock.ts";

/**
 * Before phase B (PRD §6.2, Lantern Night spec §3): registering the lantern for the parade; the
 * tokens are real, the other participant is real, one of six choices is paid.
 */
export function Disclosure({ design, onContinue }: { design: BoatDesign; onContinue: () => void }) {
  return (
    <main className="screen screen--festival-intro" data-testid="disclosure">
      <div className="intro disclosure">
        <BoatArt design={design} className="day2-boat" />
        {COPY.disclosure.map((line) => (
          <p key={line} className="intro-line">
            {line}
          </p>
        ))}
        <button
          type="button"
          className="btn btn--primary btn--large"
          onClick={onContinue}
          autoFocus
          data-testid="disclosure-continue"
        >
          {COPY.continue}
        </button>
      </div>
    </main>
  );
}

/**
 * One SVO manifest (PRD §6.3): nine options left to right as the participant's direction says,
 * each a pair of crate stacks, "Your cargo" and "Other participant's cargo". A plain radio group
 * with nothing preselected; "Dispatch cargo" confirms. Focus starts on the heading.
 */
export function DockView({ dock }: { dock: DockStore }) {
  const st = useStore(dock);
  const m = st.manifest;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [m?.order]);
  if (!m) return null;
  const max = 100;
  return (
    <main className="screen dock" data-testid="dock" data-item={m.item} data-order={m.order} data-direction={m.direction}>
      <div className="dock-panel">
        <p className="dock-place">{COPY.tradingDock}</p>
        <h2 ref={heading} tabIndex={-1} className="dock-title" id="manifest-title">
          {COPY.svoTitle} <span className="dock-count">{COPY.manifestOf(m.order, 6)}</span>
        </h2>
        <p className="dock-hint">{COPY.manifestHint}</p>
        <div className="dock-legend" aria-hidden="true">
          <span className="legend legend--self">{COPY.yourCargo}</span>
          <span className="legend legend--other">{COPY.otherCargo}</span>
        </div>
        <fieldset className="manifest" aria-labelledby="manifest-title">
          {m.options.map((o, i) => (
            <label key={`${m.item}-${i}`} className={`manifest-option ${st.selected === i ? "is-selected" : ""}`}>
              <input
                type="radio"
                name={`manifest-${m.order}`}
                className="visually-hidden"
                checked={st.selected === i}
                onChange={() => dock.getState().select(i)}
                data-testid={`option-${i}`}
                aria-label={COPY.optionLabel(o.self, o.other)}
              />
              <span className="crates" aria-hidden="true">
                <span className="crate crate--self" style={{ height: `${(o.self / max) * 100}%` }} />
                <span className="crate crate--other" style={{ height: `${(o.other / max) * 100}%` }} />
              </span>
              <span className="manifest-values" aria-hidden="true">
                <span className="value value--self">{o.self}</span>
                <span className="value value--other">{o.other}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <button
          type="button"
          className="btn btn--primary"
          data-testid="dispatch"
          disabled={st.selected === null}
          onClick={() => dock.getState().dispatch()}
        >
          {COPY.dispatch}
        </button>
      </div>
    </main>
  );
}

/** The bonus summary (PRD §6.6): neutral and factual, no praise, no comparison. */
export function BonusSummary({
  selfTokens,
  otherTokens,
  rateLabel,
  onFinish,
}: {
  selfTokens: number;
  otherTokens: number;
  rateLabel: string;
  onFinish: () => void;
}) {
  return (
    <main className="screen screen--festival-intro" data-testid="summary" data-self={selfTokens} data-other={otherTokens}>
      <div className="intro">
        <h2 className="dock-title">{COPY.summaryTitle}</h2>
        <p className="intro-line">{COPY.yourTokens(selfTokens)}</p>
        <p className="intro-line">{COPY.otherTokens(otherTokens)}</p>
        <p className="intro-line">{COPY.rate(rateLabel)}</p>
        <button type="button" className="btn btn--primary" onClick={onFinish} data-testid="finish" autoFocus>
          {COPY.finish}
        </button>
      </div>
    </main>
  );
}
