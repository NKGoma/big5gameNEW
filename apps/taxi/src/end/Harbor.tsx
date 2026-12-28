import type { TimerApi } from "@little-worlds/measurement";
import { useEffect, useState } from "react";
import { COPY } from "../copy.ts";
import { twoOptions, type Two } from "../diner/break.ts";
import { Choice } from "../ui/Choice.tsx";

export type HarborChoice = "join" | "home";

/** The end of the shift: the other drivers meet at the harbor (v2 PRD §9). */
export function HarborOffer({ sides, onChoose }: { sides: Two<HarborChoice>; onChoose: (c: HarborChoice) => void }) {
  const option = (id: HarborChoice) => ({ id, label: COPY.harbor[id], picture: <HarborPicture of={id} /> });
  return (
    <div className="overlay" data-testid="harbor">
      <section className="counter">
        <div className="counter-body">
          <Choice prompt={COPY.harborPrompt} options={twoOptions(sides, option)} onChoose={onChoose} testId="harbor-choice" />
        </div>
      </section>
    </div>
  );
}

function HarborPicture({ of }: { of: HarborChoice }) {
  return (
    <svg viewBox="0 0 280 170" width="280" height="170" aria-hidden="true">
      <rect width="280" height="170" rx="14" fill="#e8a98f" />
      <circle cx="206" cy="78" r="24" fill="#f6d28a" />
      {of === "join" ? (
        <g>
          <rect y="84" width="280" height="86" fill="#3f8f94" />
          <rect y="128" width="280" height="42" fill="#8a5a3c" />
          {[60, 104, 148].map((x, i) => (
            <g key={x}>
              <path d={`M${x - 16} 142 q0 -34 16 -34 q16 0 16 34 z`} fill={["#d9604c", "#f6c544", "#5f7fa3"][i]} />
              <circle cx={x} cy="96" r="12" fill={["#a8704a", "#f0c9a0", "#d9a077"][i]} />
            </g>
          ))}
          <path d="M196 122 h62 l-10 14 h-42 z" fill="#fffaf0" />
          <path d="M226 120 V84 l22 32 z" fill="#fffaf0" />
        </g>
      ) : (
        <g>
          <path d="M0 122 q70 -34 140 -8 q70 -26 140 6 V170 H0 z" fill="#6e8f5e" />
          <path d="M92 118 V74 l42 -28 l42 28 v44 z" fill="#f7ead0" />
          <path d="M82 80 l52 -36 l52 36 l-8 8 l-44 -30 l-44 30 z" fill="#c65f49" />
          <rect x="124" y="88" width="22" height="30" rx="3" fill="#5b4a44" />
          <rect x="102" y="82" width="15" height="15" fill="#f6c544" />
          <rect x="152" y="82" width="15" height="15" fill="#f6c544" />
          <path d="M118 118 h34 l22 52 h-78 z" fill="#d8c9a4" />
        </g>
      )}
    </svg>
  );
}

/** Along the wire between the masts. */
const LAMPS = Array.from({ length: 11 }, (_, i) => {
  const t = (i + 0.5) / 5.5;
  const [a, b, c] = t < 1 ? [60, 250, 470] : [470, 690, 900];
  const [p, q, r] = t < 1 ? [200, 260, 204] : [204, 148, 196];
  const u = t % 1;
  const at = (x: number, y: number, z: number) => Math.round((1 - u) ** 2 * x + 2 * u * (1 - u) * y + u * u * z);
  return [at(a!, b!, c!), at(p!, q!, r!)] as const;
});
const SECONDS_PER_LINE = 6.5;
/** One quiet minute at the harbor. The others talk; nothing is asked and nothing is won. */
export function HarborScene({
  seconds,
  timeScale,
  timers,
  onLeave,
}: {
  seconds: number;
  timeScale: number;
  /** The game's own timers: they stand still in a pause. */
  timers: TimerApi;
  onLeave: () => void;
}) {
  const [i, setI] = useState(-1);
  useEffect(() => {
    const id = timers.setInterval(() => setI((x) => x + 1), (SECONDS_PER_LINE * 1000) / timeScale);
    return () => timers.clearInterval(id);
  }, [timeScale, timers]);
  const n = Math.floor(seconds / SECONDS_PER_LINE);
  const line = i >= 0 && i < COPY.harborLines.length ? COPY.harborLines[i]! : null;
  useEffect(() => {
    if (i >= n) onLeave();
  }, [i, n, onLeave]);
  return (
    <div className="overlay harbor-scene" data-testid="harbor-scene">
      <svg viewBox="0 0 960 540" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#5f6fa3" />
            <stop offset="0.6" stopColor="#e39a86" />
            <stop offset="1" stopColor="#f6d28a" />
          </linearGradient>
        </defs>
        <rect width="960" height="300" fill="url(#dusk)" />
        <circle cx="690" cy="262" r="46" fill="#ffe3a3" />
        <path d="M0 286 q120 -44 250 -14 q90 -30 190 6 l0 22 H0 z" fill="#55648a" />
        <rect y="290" width="960" height="140" fill="#3a7183" />
        {[0, 1, 2, 3, 4, 5].map((k) => (
          <path
            key={k}
            className="harbor-glint"
            style={{ animationDelay: `${-k * 0.9}s` }}
            d={`M${640 + (k % 2) * 30 - k * 6} ${306 + k * 18} h${100 - k * 8}`}
            stroke="#ffe3a3"
            strokeWidth="5"
            strokeLinecap="round"
          />
        ))}
        {[
          [170, 340, "#d9604c"],
          [420, 372, "#fffaf0"],
          [820, 350, "#e3a73f"],
        ].map(([x, y, c], k) => (
          <g key={k} className="harbor-boat" style={{ animationDelay: `${-k * 1.3}s` }}>
            <path d={`M${x} ${y} h110 l-18 28 h-74 z`} fill={c as string} />
            <path d={`M${Number(x) + 52} ${Number(y) - 6} v-86 l44 76 z`} fill="#fffaf0" opacity="0.92" />
            <path d={`M${Number(x) + 48} ${y} v-96`} stroke="#5b4a44" strokeWidth="5" />
          </g>
        ))}
        <rect y="376" width="960" height="164" fill="#7b5238" />
        {[0, 1, 2, 3, 4, 5].map((k) => (
          <path key={k} d={`M0 ${396 + k * 26} H960`} stroke="#69442d" strokeWidth="3" />
        ))}
        <path d="M60 200 Q250 260 470 204 Q690 148 900 196" stroke="#3a3541" strokeWidth="3" fill="none" />
        {LAMPS.map(([x, y], k) => (
          <circle key={x} cx={x} cy={y + 8} r="8" fill={["#f6c544", "#ffb08a", "#fff1bd"][k % 3]} />
        ))}
        {[250, 340, 430, 540, 640].map((x, k) => (
          <g key={x} transform="translate(0 -84)">
            <g className="harbor-driver" style={{ animationDelay: `${-k * 0.7}s` }}>
              <path
                d={`M${x - 32} 500 q0 -76 32 -76 q32 0 32 76 z`}
                fill={["#d9604c", "#3f8f94", "#f6c544", "#5f7fa3", "#b8688f"][k]}
              />
              <circle cx={x} cy="396" r="25" fill={["#a8704a", "#f0c9a0", "#d9a077", "#7a4a30", "#e8b48c"][k]} />
              <path
                d={`M${x - 27} 392 q3 -28 27 -28 q24 0 27 28 z`}
                fill={["#3a3541", "#8a5a3c", "#4b4550", "#2f2b36", "#c9c2b6"][k]}
              />
              <rect x={x + 18} y="448" width="15" height="17" rx="3" fill="#fffaf0" />
            </g>
          </g>
        ))}
      </svg>
      <div className="harbor-foot">
        <p aria-live="polite">
          {line && (
            <>
              <b>{line[0]}</b> {line[1]}
            </>
          )}
        </p>
        <button type="button" className="btn btn--primary" onClick={onLeave}>
          {COPY.headHome}
        </button>
      </div>
    </div>
  );
}
