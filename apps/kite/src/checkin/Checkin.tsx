import { useState } from "react";
import { COPY } from "../copy.ts";

/**
 * A version B check-in (wind traveller PRD §7): two items on one screen, five points each, nothing
 * preselected. "Continue" once both are answered; "Skip" at any time (logged as skipped). Never
 * shown in version A, never during an event's cue, resolution or interruption (the trip decides
 * when; this only asks).
 */
export function Checkin({ onAnswer }: { onAnswer: (worry: number | null, irritation: number | null) => void }) {
  const [worry, setWorry] = useState<number | null>(null);
  const [irritation, setIrritation] = useState<number | null>(null);
  return (
    <div className="checkin-backdrop">
      <section className="checkin card" role="dialog" aria-modal="true" aria-labelledby="checkin-title" data-testid="checkin">
        <h2 id="checkin-title">{COPY.checkinTitle}</h2>
        <Item name="worry" legend={COPY.worry} value={worry} onChange={setWorry} />
        <Item name="irritation" legend={COPY.irritation} value={irritation} onChange={setIrritation} />
        <div className="actions">
          <button
            type="button"
            className="btn btn--primary"
            data-testid="checkin-continue"
            disabled={worry === null || irritation === null}
            onClick={() => onAnswer(worry, irritation)}
          >
            {COPY.checkinContinue}
          </button>
          <button type="button" className="btn btn--quiet" data-testid="checkin-skip" onClick={() => onAnswer(null, null)}>
            {COPY.checkinSkip}
          </button>
        </div>
      </section>
    </div>
  );
}

function Item({
  name,
  legend,
  value,
  onChange,
}: {
  name: string;
  legend: string;
  value: number | null;
  onChange: (v: number) => void;
}) {
  return (
    <fieldset className="checkin-item">
      <legend>{legend}</legend>
      <div className="checkin-scale">
        {COPY.scale.map((label, k) => (
          <label key={k} className="checkin-point">
            <input
              type="radio"
              name={name}
              value={k + 1}
              checked={value === k + 1}
              onChange={() => onChange(k + 1)}
              data-testid={`${name}-${k + 1}`}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
