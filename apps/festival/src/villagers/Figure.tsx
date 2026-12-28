import type { Emote } from "../activities/activities.ts";

const EMOTE_GLYPH: Record<Emote, string> = { smile: "☺", wave: "👋", note: "♪" };

/** A seated or standing person (villager, regular or the player). Decorative; labels live on buttons. */
export function Figure({
  color,
  emote = null,
  player = false,
  className,
  testId,
}: {
  color: string;
  emote?: Emote | null;
  player?: boolean;
  className?: string;
  testId?: string;
}) {
  return (
    <span className={`figure ${player ? "figure--player" : ""} ${className ?? ""}`} data-testid={testId} data-emote={emote ?? ""}>
      <svg viewBox="0 0 40 60" aria-hidden="true">
        <ellipse cx="20" cy="56" rx="13" ry="3" fill="rgb(0 0 0 / 0.15)" />
        <path d="M7 56 Q7 28 20 28 Q33 28 33 56 Z" fill={color} />
        <circle cx="20" cy="18" r="10" fill="#f3d3b5" />
        <path d="M10 16 Q20 4 30 16 Q26 10 20 10 Q14 10 10 16 Z" fill="#5a4030" />
        {player && <circle cx="20" cy="42" r="3" fill="#fff6dc" />}
      </svg>
      {emote && (
        <span className="emote" aria-hidden="true">
          {EMOTE_GLYPH[emote]}
        </span>
      )}
    </span>
  );
}
