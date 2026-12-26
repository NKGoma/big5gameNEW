import type { Side } from "@little-worlds/schema";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { COPY } from "../copy.ts";

export interface Option<T extends string> {
  id: T;
  label: string;
  /** A second line under the label. */
  note?: string;
  picture: ReactNode;
  /** A small ribbon ("Today's pick"). */
  tag?: string;
}

/** Moves the focus to a new screen's heading: the keyboard and screen readers follow. */
export function useScreenFocus<E extends HTMLElement>() {
  const ref = useRef<E>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return ref;
}

/**
 * Two options side by side (PRD §4): the same card for both, nothing selected at first, one button
 * confirms. Real radio buttons, so arrow keys and Enter work.
 */
export function Choice<T extends string>({
  prompt,
  options,
  onChoose,
  testId,
}: {
  prompt: string;
  options: { left: Option<T>; right: Option<T> };
  onChoose: (id: T, position: Side) => void;
  testId: string;
}) {
  const [picked, setPicked] = useState<Side | null>(null);
  const name = useId();
  const heading = useScreenFocus<HTMLHeadingElement>();
  return (
    <form
      className="choice"
      data-testid={testId}
      onSubmit={(e) => {
        e.preventDefault();
        if (picked) onChoose(options[picked].id, picked);
      }}
    >
      <h2 ref={heading} tabIndex={-1} id={`${name}-h`}>
        {prompt}
      </h2>
      <div className="choice-cards" role="radiogroup" aria-labelledby={`${name}-h`}>
        {(["left", "right"] as const).map((side) => {
          const o = options[side];
          return (
            <label key={side} className="option" data-testid={`option-${o.id}`} data-side={side}>
              <input type="radio" name={name} value={o.id} checked={picked === side} onChange={() => setPicked(side)} />
              {o.tag && <span className="option-tag">{o.tag}</span>}
              <span className="option-picture">{o.picture}</span>
              <span className="option-label">
                {o.label}
                {o.note && <small>{o.note}</small>}
              </span>
            </label>
          );
        })}
      </div>
      <button type="submit" className="btn btn--primary btn--large" disabled={!picked}>
        {COPY.choose}
      </button>
    </form>
  );
}
