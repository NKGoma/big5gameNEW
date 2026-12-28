import { useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
// the same six items, order rule and logging as Lantern Night's treasurer (v2 PRD §7): one instrument
import type { DockStore } from "../../../festival/src/evening/dock.ts";
import { COPY } from "../copy.ts";

/** The tip pool: what it is, then six splits. Nothing is preselected and there is no going back. */
export function TipPool({ pool, onBegin }: { pool: DockStore; onBegin: () => void }) {
  const [told, setTold] = useState(false);
  const st = useStore(pool);
  const m = st.manifest;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), [m?.order, told]);
  if (!told)
    return (
      <div className="overlay" data-testid="tip-pool" data-order="0">
        <section className="counter tip-pool">
          <div className="counter-body">
            <h2 ref={heading} tabIndex={-1}>
              {COPY.tipPool.title}
            </h2>
            {COPY.tipPool.disclosure.map((line) => (
              <p key={line}>{line}</p>
            ))}
            <button
              type="button"
              className="btn btn--primary btn--large"
              onClick={() => {
                onBegin();
                setTold(true);
              }}
            >
              {COPY.tipPool.begin}
            </button>
          </div>
        </section>
      </div>
    );
  if (!m) return null;
  return (
    <div className="overlay" data-testid="tip-pool" data-order={m.order} data-item={m.item} data-direction={m.direction}>
      <section className="counter tip-pool">
        <form
          className="counter-body"
          onSubmit={(e) => {
            e.preventDefault();
            pool.getState().dispatch();
          }}
        >
          <h2 ref={heading} tabIndex={-1} id="tip-title">
            {COPY.tipPool.title} <small>{COPY.tipPool.of(m.order)}</small>
          </h2>
          <p>{COPY.tipPool.hint}</p>
          <div className="tip-legend" aria-hidden="true">
            <span className="tip-self">{COPY.tipPool.self}</span>
            <span className="tip-other">{COPY.tipPool.other}</span>
          </div>
          <div className="tip-options" role="radiogroup" aria-labelledby="tip-title">
            {m.options.map((o, i) => (
              <label key={`${m.item}-${i}`} className="tip-option" data-picked={st.selected === i}>
                <input
                  type="radio"
                  name={`tip-${m.order}`}
                  checked={st.selected === i}
                  onChange={() => pool.getState().select(i)}
                  data-testid={`tip-${i}`}
                  aria-label={COPY.tipPool.option(o.self, o.other)}
                />
                <span className="tip-coins" aria-hidden="true">
                  <span className="tip-self" style={{ height: `${o.self}%` }} />
                  <span className="tip-other" style={{ height: `${o.other}%` }} />
                </span>
                <b aria-hidden="true">{o.self}</b>
                <span aria-hidden="true">{o.other}</span>
              </label>
            ))}
          </div>
          <button type="submit" className="btn btn--primary btn--large" disabled={st.selected === null}>
            {COPY.tipPool.confirm}
          </button>
        </form>
      </section>
    </div>
  );
}
