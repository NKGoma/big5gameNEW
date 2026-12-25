import { DIAL_STEPS } from "../diner/puzzle.ts";

/**
 * A wooden puzzle box with its dials: the same wood, size and brass for both, only the number of
 * dials differs. With `onTurn` the dials are buttons.
 */
export function PuzzleBox({
  dials,
  open = false,
  onTurn,
}: {
  dials: readonly number[];
  open?: boolean;
  onTurn?: (i: number) => void;
}) {
  return (
    <div className="box" data-open={open} data-testid="puzzle-box">
      <div className="box-lid" />
      <div className="box-front">
        {dials.map((at, i) => {
          const face = (
            <svg viewBox="0 0 80 80" width="72" height="72" aria-hidden="true">
              <circle cx="40" cy="40" r="37" fill="#8a6a2f" />
              <circle cx="40" cy="39" r="34" fill="#e3bd62" />
              {Array.from({ length: DIAL_STEPS }, (_, k) => (
                <rect
                  key={k}
                  x="38.5"
                  y="8"
                  width="3"
                  height="7"
                  rx="1.5"
                  fill="#8a6a2f"
                  transform={`rotate(${(k * 360) / DIAL_STEPS} 40 40)`}
                />
              ))}
              <g className="dial-hand" style={{ transform: `rotate(${(at * 360) / DIAL_STEPS}deg)` }}>
                <circle cx="40" cy="40" r="20" fill="#f3da94" />
                <path d="M40 14 L49 34 H31 Z" fill="#b8474f" />
              </g>
              <circle cx="40" cy="40" r="6" fill="#8a6a2f" />
            </svg>
          );
          return onTurn ? (
            <button
              key={i}
              type="button"
              className="dial"
              data-testid={`dial-${i}`}
              data-at={at}
              aria-label={`Dial ${i + 1}: ${at === 0 ? "at the top" : `${DIAL_STEPS - at} turns from the top`}`}
              onClick={() => onTurn(i)}
            >
              {face}
            </button>
          ) : (
            <span key={i} className="dial">
              {face}
            </span>
          );
        })}
      </div>
    </div>
  );
}
