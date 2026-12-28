import type { CSSProperties } from "react";
import { DIAL_STEPS, type BoxSpec, type PuzzleType } from "../diner/puzzles.ts";

const BEADS = [
  { name: "red", color: "#c9503f", mark: <circle cx="20" cy="20" r="5" /> },
  { name: "blue", color: "#4b83b0", mark: <rect x="15" y="15" width="10" height="10" /> },
  { name: "yellow", color: "#e3b13f", mark: <path d="M20 13 L27 26 H13 Z" /> },
] as const;

/**
 * A wooden puzzle box: the same wood, size and brass for both of a pair, only the number of parts
 * differs. With `onPress` the parts are buttons.
 */
export function PuzzleBox({
  type,
  spec,
  cells,
  open = false,
  onPress,
}: {
  type: PuzzleType;
  spec: BoxSpec;
  cells: readonly number[];
  open?: boolean;
  onPress?: (i: number) => void;
}) {
  const parts = cells.map((v, i) => part(type, spec, cells, v, i));
  return (
    <div className="box" data-open={open} data-testid="puzzle-box" data-type={type} data-cells={cells.join()}>
      <div className="box-lid" />
      <div className={`box-front box-front--${type}`} style={{ "--side": spec.size } as CSSProperties}>
        {parts.map(({ face, label, loose }, i) =>
          onPress && loose ? (
            <button
              key={i}
              type="button"
              className="part"
              data-testid={`part-${i}`}
              aria-label={label}
              onClick={() => onPress(i)}
            >
              {face}
            </button>
          ) : (
            <span key={i} className="part" role={onPress ? "img" : undefined} aria-label={onPress ? label : undefined}>
              {face}
            </span>
          ),
        )}
      </div>
    </div>
  );
}

function part(type: PuzzleType, spec: BoxSpec, cells: readonly number[], v: number, i: number) {
  if (type === "rotation")
    return {
      loose: true,
      label: `Dial ${i + 1}: ${v === 0 ? "at the top" : `${DIAL_STEPS - v} turns from the top`}`,
      face: (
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
          <g className="dial-hand" style={{ transform: `rotate(${(v * 360) / DIAL_STEPS}deg)` }}>
            <circle cx="40" cy="40" r="20" fill="#f3da94" />
            <path d="M40 14 L49 34 H31 Z" fill="#b8474f" />
          </g>
          <circle cx="40" cy="40" r="6" fill="#8a6a2f" />
        </svg>
      ),
    };
  if (type === "slider") {
    const gap = cells.indexOf(0);
    const near =
      Math.abs((gap % spec.size) - (i % spec.size)) + Math.abs(Math.floor(gap / spec.size) - Math.floor(i / spec.size));
    return {
      loose: near === 1,
      label: v === 0 ? "The gap" : `Tile ${v}`,
      face: v === 0 ? <span className="tile tile--gap" /> : <span className="tile">{v}</span>,
    };
  }
  const bead = BEADS[v]!;
  const loose = i >= cells.length - spec.size;
  return {
    loose,
    label: `Bead ${i + 1}: ${bead.name}`,
    face: (
      <svg viewBox="0 0 40 40" className="bead" aria-hidden="true">
        {loose && <circle cx="20" cy="20" r="19" fill="#f3da94" />}
        <circle cx="20" cy="20" r="14.5" fill={bead.color} stroke="#6d4426" strokeWidth="2" />
        <g fill="#fff" fillOpacity="0.85">
          {bead.mark}
        </g>
      </svg>
    ),
  };
}
