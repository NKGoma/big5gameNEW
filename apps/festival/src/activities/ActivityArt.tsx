import type { ActivityId } from "@little-worlds/schema";
import type { CSSProperties } from "react";
import type { StepDef } from "./activities.ts";

export interface ArtProgress {
  activityId: ActivityId;
  steps: readonly StepDef[];
  stepIndex: number;
  tapsDone: number;
  choices: Record<string, string>;
  done: boolean;
  reducedMotion: boolean;
}

const PATTERN_FILL: Record<string, string> = { stars: "★", waves: "≈", petals: "✿", dots: "•" };
const SNACK_FILL: Record<string, string> = {
  plum_cake: "#9a4f7a",
  rice_ball: "#f6f2e8",
  berries: "#c2384f",
  sandwich: "#e7c27d",
};

/** How many steps are behind us, and the current step's id. */
function where(p: ArtProgress) {
  const idx = p.done ? p.steps.length : p.stepIndex;
  const passed = (id: string) => p.steps.findIndex((s) => s.id === id) < idx;
  const at = p.done ? null : (p.steps[p.stepIndex]?.id ?? null);
  return { passed, at };
}

function transition(p: ArtProgress, ms: number): CSSProperties {
  return p.reducedMotion ? {} : { transition: `transform ${ms}ms ease-in-out` };
}

/**
 * The activity itself, drawn the same way at every spot (guardrail D1 1): it depends only on the
 * activity's progress, never on who sits nearby.
 */
export function ActivityArt(p: ArtProgress) {
  return (
    <svg viewBox="0 0 320 170" className="activity-art" aria-hidden="true" data-testid="activity-art">
      {p.activityId === "lanterns" && <LanternArt {...p} />}
      {p.activityId === "boat_pond" && <PondArt {...p} />}
      {p.activityId === "picnic" && <PicnicArt {...p} />}
    </svg>
  );
}

function LanternArt(p: ArtProgress) {
  const { passed, at } = where(p);
  const folds = ["fold1", "fold2", "fold3"].filter(passed).length + (at?.startsWith("fold") ? p.tapsDone / 3 : 0);
  const h = 40 + folds * 22;
  const pattern = p.choices["pattern"];
  const lit = passed("decorate") || at === "glow";
  return (
    <g>
      <rect x="0" y="150" width="320" height="20" fill="#c79a6b" opacity="0.5" />
      {lit && <circle cx="160" cy={150 - h / 2} r={h * 0.9} fill="#ffd98a" opacity="0.45" className="glow" />}
      <rect
        x="125"
        y={150 - h}
        width="70"
        height={h}
        rx="18"
        fill={lit ? "#ffe3a3" : "#f5ecd9"}
        stroke="#c9a77a"
        strokeWidth="3"
      />
      {[1, 2, 3].map((k) => (
        <line key={k} x1="128" x2="192" y1={150 - (h * k) / 4} y2={150 - (h * k) / 4} stroke="#d8c3a0" strokeWidth="2" />
      ))}
      {pattern && (passed("decorate") || at === "decorate") && (
        <text x="160" y={155 - h / 2} textAnchor="middle" fontSize="26" fill="#c0603a">
          {PATTERN_FILL[pattern]} {PATTERN_FILL[pattern]}
        </text>
      )}
      <rect x="150" y={146 - h} width="20" height="6" rx="2" fill="#7a5533" />
    </g>
  );
}

function PondArt(p: ArtProgress) {
  const { passed, at } = where(p);
  // 0 at the jetty, 1 at the marker
  let x = 0;
  if (at === "paddle_out") x = p.tapsDone * 0.08;
  if (passed("paddle_out")) x = 0.32;
  if (at === "glide_out" || passed("glide_out")) x = 1;
  if (at === "paddle_back") x = 1 - p.tapsDone * 0.08;
  if (passed("paddle_back")) x = 0.68;
  if (at === "glide_back" || passed("glide_back")) x = 0;
  const turned = passed("turn") && !passed("glide_back");
  const ms = at === "glide_out" || at === "glide_back" ? 9_000 : 400;
  return (
    <g>
      <ellipse cx="160" cy="105" rx="150" ry="55" fill="#7ec3d6" />
      <ellipse cx="160" cy="105" rx="130" ry="42" fill="#92d0e0" />
      <rect x="10" y="95" width="40" height="14" fill="#a07650" />
      <circle cx="275" cy="102" r="7" fill="#e8604c" />
      <line x1="275" y1="95" x2="275" y2="80" stroke="#7a5533" strokeWidth="2" />
      <g style={{ transform: `translateX(${x * 200}px)`, ...transition(p, ms) }}>
        <g transform={turned ? "translate(100 0) scale(-1 1)" : undefined}>
          <path d="M45 100 Q65 116 90 100 Z" fill="#f2b34a" />
          <line x1="67" y1="100" x2="67" y2="78" stroke="#7a5533" strokeWidth="2" />
          <path d="M68 80 L68 98 L84 98 Z" fill="#fff" />
        </g>
      </g>
    </g>
  );
}

function PicnicArt(p: ArtProgress) {
  const { passed, at } = where(p);
  const poured = passed("pour") ? 3 : at === "pour" ? p.tapsDone : 0;
  const snack = p.choices["snack"];
  const ducks = at === "ducks" || at === "crumbs" || at === "ducks_eat" || p.done;
  const crumbs = (at === "crumbs" && p.tapsDone > 0) || passed("crumbs");
  return (
    <g>
      <rect x="0" y="0" width="320" height="60" fill="#8fcbe0" />
      <path d="M40 150 L280 150 L250 80 L70 80 Z" fill="#e48b7c" />
      <path d="M100 150 L130 80 M160 150 L160 80 M220 150 L190 80" stroke="#f6c3b8" strokeWidth="6" />
      <g>
        <path
          d="M95 100 h34 v20 a10 10 0 0 1 -10 10 h-14 a10 10 0 0 1 -10 -10 z"
          fill="#f4efe6"
          stroke="#b8aa96"
          strokeWidth="2"
        />
        <rect x="98" y={120 - poured * 6} width="28" height={poured * 6} fill="#b36b2c" opacity="0.8" />
      </g>
      <ellipse cx="200" cy="118" rx="30" ry="10" fill="#f4efe6" stroke="#b8aa96" strokeWidth="2" />
      {snack && <circle cx="200" cy="111" r="10" fill={SNACK_FILL[snack]} stroke="#8a6a4a" strokeWidth="1" />}
      {ducks &&
        [0, 1, 2].map((k) => (
          <g key={k} className={p.reducedMotion ? undefined : "duck"} style={{ animationDelay: `${k * 0.8}s` }}>
            <ellipse cx={70 + k * 70} cy="40" rx="14" ry="8" fill="#f7e27a" />
            <circle cx={80 + k * 70} cy="32" r="6" fill="#f7e27a" />
            <path d={`M${85 + k * 70} 32 l6 2 l-6 2 z`} fill="#e88a3a" />
          </g>
        ))}
      {crumbs && [0, 1, 2, 3, 4].map((k) => <circle key={k} cx={90 + k * 35} cy={52 + (k % 2) * 4} r="2" fill="#d9b47a" />)}
    </g>
  );
}
