import { COPY } from "../copy.ts";
import { VILLAGERS } from "../villagers/villagers.ts";
import { LanternArt } from "./LanternHud.tsx";

/**
 * The float test's scene (Lantern Night spec §2.3), opened in place for `floatTestMs`: the player's
 * lantern on the water, among everyone's at the square or alone among the lilies. The line, the
 * length and the stamp afterwards are the same for both answers; only who is there differs.
 */
export function FloatScene({
  withWhom,
  pieces,
  required,
  color,
  reducedMotion,
}: {
  withWhom: "group" | "alone";
  pieces: number;
  required: number;
  color: string;
  reducedMotion: boolean;
}) {
  const group = withWhom === "group";
  return (
    <section className="float-scene" data-testid="floating" data-with={withWhom} role="status" aria-live="polite">
      <svg viewBox="0 0 480 220" className="float-scene-art" aria-hidden="true">
        <rect width="480" height="220" fill="#2f4e6b" />
        <rect y="120" width="480" height="100" fill="#3e6f8f" />
        {group ? (
          <>
            <rect y="96" width="480" height="26" fill="#8c7a62" />
            {VILLAGERS.map((v, i) => (
              <g key={v.id} transform={`translate(${40 + i * 52 + (i >= 4 ? 64 : 0)} 70)`}>
                <circle cy="0" r="9" fill={v.color} />
                <rect x="-8" y="8" width="16" height="20" rx="6" fill={v.color} />
              </g>
            ))}
            {VILLAGERS.map((v, i) => (
              <g
                key={v.id}
                className={reducedMotion ? undefined : "float-bob"}
                transform={`translate(${30 + i * 52 + (i >= 4 ? 64 : 0)} 140)`}
              >
                <circle r="16" fill="#ffd36e" opacity="0.25" />
                <rect x="-7" y="-10" width="14" height="18" rx="5" fill="#f3c36b" />
              </g>
            ))}
          </>
        ) : (
          <>
            {[60, 140, 330, 420].map((x, k) => (
              <ellipse key={x} cx={x} cy={150 + (k % 2) * 30} rx="26" ry="9" fill="#5c9a5a" />
            ))}
            <path
              d="M40 0 q -10 70 6 110 M90 0 q -8 60 4 100 M420 0 q 8 60 -4 105"
              stroke="#6f9a5c"
              strokeWidth="5"
              fill="none"
            />
          </>
        )}
        <g transform="translate(240 120)" className={reducedMotion ? undefined : "float-bob"}>
          <g transform="translate(-24 -40) scale(0.6)">
            <LanternArt count={pieces} required={required} color={color} />
          </g>
        </g>
      </svg>
      <p className="intro-line">{COPY.floating}</p>
    </section>
  );
}
