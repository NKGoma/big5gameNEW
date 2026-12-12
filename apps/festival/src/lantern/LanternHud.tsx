import { useEffect, useRef, useState } from "react";
import { COPY } from "../copy.ts";
import { cue } from "../ui/audio.ts";

/**
 * The lantern HUD (Lantern Night spec §2.1): an empty frame that grows piece by piece. What it
 * shows depends only on how many pieces there are, never on which source gave them, and every new
 * piece gets the same glow and chime (guardrail LN 1). Pieces 1–4 build the lantern (base, frame,
 * shade, light); 5–8 add decorations.
 */
export function LanternHud({
  count,
  required,
  color,
  reducedMotion,
  floated = false,
}: {
  count: number;
  required: number;
  color: string;
  reducedMotion: boolean;
  /** The float test is done: the same stamp whichever way it was done. */
  floated?: boolean;
}) {
  const [glowing, setGlowing] = useState(false);
  const shown = useRef(count);
  // sound and a short glow when a piece arrives (never logged; the store logs lantern_piece)
  useEffect(() => {
    if (count <= shown.current) {
      shown.current = count;
      return;
    }
    shown.current = count;
    cue("piece");
    setGlowing(true);
    const t = setTimeout(() => setGlowing(false), 1_200);
    return () => clearTimeout(t);
  }, [count]);

  const complete = count >= required;
  const caption =
    count === 0 ? COPY.lanternHint : complete ? COPY.lanternComplete(count, required) : COPY.lanternProgress(count, required);
  return (
    <aside
      className={`lantern-hud${glowing && !reducedMotion ? " lantern-hud--glow" : ""}`}
      data-testid="lantern-hud"
      data-pieces={count}
      data-complete={complete}
      data-floated={floated}
      aria-label={COPY.lanternTitle}
    >
      <LanternArt count={count} required={required} color={color} />
      <p className="lantern-hud-caption" role="status">
        <span className="lantern-hud-title">{COPY.lanternTitle}</span> {caption}
        {floated && (
          <span className="lantern-stamp" data-testid="float-stamp">
            {COPY.floatStamp}
          </span>
        )}
      </p>
    </aside>
  );
}

/** The lantern drawn from the number of pieces only (also for the parade). */
export function LanternArt({ count, required, color }: { count: number; required: number; color: string }) {
  const lit = count >= required;
  return (
    <svg viewBox="0 0 80 100" className="lantern-art" aria-hidden="true" data-pieces={count}>
      {lit && <circle cx="40" cy="52" r={count >= required + 4 ? 40 : 32} fill={color} opacity={0.25} />}
      {/* the empty frame: where the lantern will be */}
      <rect x="22" y="24" width="36" height="52" rx="10" fill="none" stroke="#b9a98a" strokeWidth="1.5" strokeDasharray="4 3" />
      {count >= 1 && <rect x="16" y="76" width="48" height="8" rx="4" fill="#a7835a" />}
      {count >= 2 &&
        [24, 40, 56].map((x) => (
          <line key={x} x1={x} y1="22" x2={x} y2="77" stroke="#8a6a3e" strokeWidth="2.5" strokeLinecap="round" />
        ))}
      {count >= 2 && <line x1="22" y1="22" x2="58" y2="22" stroke="#8a6a3e" strokeWidth="2.5" strokeLinecap="round" />}
      {count >= 3 && <rect x="22" y="24" width="36" height="52" rx="10" fill={color} opacity={0.75} />}
      {count >= 4 && (
        <>
          <rect x="37" y="58" width="6" height="12" rx="1" fill="#f6efe0" />
          <ellipse cx="40" cy="53" rx="4" ry="6" fill="#ffd36e" />
        </>
      )}
      {count >= required + 1 && (
        <path d="M22 70 q -6 10 0 20 M58 70 q 6 10 0 20" stroke="#c75c7a" strokeWidth="3" fill="none" strokeLinecap="round" />
      )}
      {count >= required + 2 && [30, 40, 50].map((x) => <circle key={x} cx={x} cy="36" r="2.5" fill="#fff8e6" />)}
      {count >= required + 3 && <circle cx="40" cy="92" r="4" fill="#d9b44a" />}
      {count >= required + 4 && <path d="M30 18 q 10 -10 20 0" stroke="#d9b44a" strokeWidth="2.5" fill="none" />}
    </svg>
  );
}
