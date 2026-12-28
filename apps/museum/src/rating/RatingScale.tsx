import type { RatingScale as Scale } from "@little-worlds/schema";
import { useApp } from "../config/AppContext.tsx";

export type RatingVariant = "plain" | "archive";

interface Props {
  value: number | null;
  disabled: boolean;
  onSelect: (value: number) => void;
  variant: RatingVariant;
}

/**
 * The liking scale. Points, wording and order come only from config.ratingScale, so Modes A
 * and B are identical by construction (the variant changes the look, never the content).
 */
export function RatingScale({ value, disabled, onSelect, variant }: Props) {
  const scale: Scale = useApp().config.ratingScale;
  const points = Array.from({ length: scale.points }, (_, i) => i + 1);
  return (
    <div className={`rating-scale rating-scale--${variant}`} role="radiogroup" aria-label={scale.question}>
      <p className="rating-question" aria-hidden="true">
        {scale.question}
      </p>
      <div className="rating-points">
        {points.map((p) => {
          const anchor = scale.anchors[String(p)];
          return (
            <div className="rating-point" key={p}>
              <button
                type="button"
                role="radio"
                aria-checked={value === p}
                aria-label={anchor ? `${p}, ${anchor}` : String(p)}
                className={`rating-btn ${value === p ? "is-selected" : ""}`}
                disabled={disabled}
                onClick={() => onSelect(p)}
                data-value={p}
              >
                <span className="rating-num">{p}</span>
              </button>
              <span className="rating-anchor" aria-hidden="true">
                {anchor ?? ""}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
