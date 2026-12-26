import type { SceneId } from "./activities.ts";
import type { CSSProperties } from "react";
import type { StepDef } from "./activities.ts";

export interface ArtProgress {
  activityId: SceneId;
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
      {p.activityId === "music" && <MusicArt {...p} />}
      {p.activityId === "painting" && <PaintingArt {...p} />}
      {p.activityId === "railway" && <RailwayArt {...p} />}
      {p.activityId === "lily_pond" && <LilyArt {...p} />}
      {p.activityId === "willow_bend" && <WillowArt {...p} />}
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

const PETAL_FILL: Record<string, string> = { pink: "#f7c6d9", white: "#fbf7f2", rose: "#e98aa6", pale_gold: "#f2dca0" };
const RIBBON_FILL: Record<string, string> = { green: "#7fa66a", silver: "#c9d0d6", gold: "#e0b84f", blue: "#6d97c9" };

/** Lily pond (quiet spot): petals picked from a lotus, one dried and pressed flat (its lantern piece). */
function LilyArt(p: ArtProgress) {
  const { passed, at } = where(p);
  const picked = passed("pick") ? 3 : at === "pick" ? p.tapsDone : 0;
  const petal = p.choices["petal"];
  const pressing = (at === "press" && p.tapsDone > 0) || passed("press");
  const evening = at === "evening" || p.done;
  const fill = petal ? PETAL_FILL[petal] : "#f7c6d9";
  return (
    <g>
      <rect x="0" y="0" width="320" height="170" fill={evening ? "#c9b6d8" : "#cfe8d8"} />
      <ellipse cx="160" cy="110" rx="150" ry="55" fill="#7fb8a8" />
      {[60, 130, 230, 270].map((x, k) => (
        <ellipse key={x} cx={x} cy={100 + (k % 2) * 25} rx="18" ry="7" fill="#5c9a5a" />
      ))}
      <g transform="translate(90 92)">
        {[0, 1, 2, 3, 4].map((k) => (
          <ellipse
            key={k}
            cx="0"
            cy="-8"
            rx="5"
            ry="10"
            fill="#f3a6c8"
            transform={`rotate(${k * 72})`}
            opacity={k < 5 - picked ? 1 : 0.15}
          />
        ))}
        <circle r="4" fill="#f2d06b" />
      </g>
      {[0, 1, 2].slice(0, picked).map((k) => (
        <ellipse key={k} cx={190 + k * 26} cy={70} rx="6" ry="11" fill={fill} />
      ))}
      {pressing && (
        <g>
          <rect x="200" y="112" width="70" height="40" rx="4" fill="#e8dcc4" stroke="#b49c74" />
          <ellipse cx="235" cy="132" rx="9" ry="15" fill={fill} transform="rotate(90 235 132)" />
        </g>
      )}
    </g>
  );
}

/** Willow bend (quiet spot): a willow strand snipped, braided and tied as a ribbon (its lantern piece). */
function WillowArt(p: ArtProgress) {
  const { passed, at } = where(p);
  const snipped = passed("snip") ? 3 : at === "snip" ? p.tapsDone : 0;
  const ribbon = p.choices["ribbon"];
  const braiding = passed("ribbon");
  const tied = (at === "tie" && p.tapsDone > 0) || passed("tie");
  const evening = at === "evening" || p.done;
  const fill = ribbon ? RIBBON_FILL[ribbon] : "#7fa66a";
  return (
    <g>
      <rect x="0" y="0" width="320" height="170" fill={evening ? "#d8bfa8" : "#dbeadf"} />
      <rect x="0" y="110" width="320" height="60" fill="#86b6c4" />
      {[0, 1, 2, 3, 4, 5].map((k) => (
        <path key={k} d={`M${40 + k * 48} 0 q -8 60 4 ${k < snipped ? 80 : 120}`} stroke="#7fa66a" strokeWidth="6" fill="none" />
      ))}
      {braiding && (
        <path d="M140 60 q 10 15 0 30 q -10 15 0 30" stroke={fill} strokeWidth="7" fill="none" strokeLinecap="round" />
      )}
      {tied && (
        <g>
          <path d="M140 60 l -14 -10 M140 60 l 14 -10" stroke={fill} strokeWidth="6" strokeLinecap="round" />
          <circle cx="140" cy="60" r="5" fill={fill} />
        </g>
      )}
    </g>
  );
}

/** Music: a lute is tuned, a song plays (notes drift up), the bell rings, everyone listens. */
function MusicArt(p: ArtProgress) {
  const { passed, at } = where(p);
  const strums = passed("strum") ? 4 : at === "strum" ? p.tapsDone : 0;
  const playing = at === "play" || at === "ring" || at === "listen" || p.done || passed("play");
  const rung = at === "ring" || passed("bell");
  const song = p.choices["song"];
  return (
    <g>
      <rect x="0" y="120" width="320" height="50" fill="#d9c29a" />
      <ellipse cx="120" cy="105" rx="34" ry="40" fill="#b97a45" stroke="#7a5533" strokeWidth="3" />
      <circle cx="120" cy="100" r="10" fill="#5a3a22" />
      <rect x="114" y="20" width="12" height="60" fill="#8a5f3a" />
      {[0, 1, 2, 3].map((k) => (
        <line
          key={k}
          x1={116 + k * 3}
          x2={116 + k * 3}
          y1="24"
          y2="135"
          stroke={k < strums ? "#fff4c8" : "#e8d9b8"}
          strokeWidth="1.5"
        />
      ))}
      <path d="M230 60 q20 -30 40 0 v40 h-40 z" fill={rung ? "#f4c542" : "#c9a43a"} stroke="#7a5533" strokeWidth="2" />
      <line x1="250" y1="30" x2="250" y2="20" stroke="#7a5533" strokeWidth="3" />
      {playing &&
        [0, 1, 2].map((k) => (
          <text
            key={k}
            x={160 + k * 22}
            y={70 - k * 14}
            fontSize="22"
            fill="#6a4a8a"
            className={p.reducedMotion ? undefined : "note-drift"}
            style={{ animationDelay: `${k * 0.6}s` }}
          >
            {song === "jig" ? "♫" : "♪"}
          </text>
        ))}
    </g>
  );
}

const PAINT_FILL: Record<string, string> = { blue: "#4f7fc2", red: "#c8513f", gold: "#d9a832", green: "#5f9a57" };

/** Painting: an easel by the canal; the chosen color spreads over the canvas, dries, gets signed. */
function PaintingArt(p: ArtProgress) {
  const { passed, at } = where(p);
  const color = p.choices["color"];
  const strokes = passed("paint") ? 4 : at === "paint" ? p.tapsDone : 0;
  const spread = passed("spread") || at === "dry" || p.done;
  const signed = passed("sign");
  const fill = color ? PAINT_FILL[color] : "#ccc";
  return (
    <g>
      <rect x="0" y="110" width="320" height="60" fill="#8fc3d2" />
      <line x1="120" y1="150" x2="140" y2="20" stroke="#7a5533" strokeWidth="5" />
      <line x1="200" y1="150" x2="180" y2="20" stroke="#7a5533" strokeWidth="5" />
      <rect x="110" y="30" width="100" height="80" fill="#fbf6ea" stroke="#7a5533" strokeWidth="4" />
      {spread ? (
        <path d="M115 95 Q160 60 205 85 L205 105 L115 105 Z" fill={fill} opacity="0.85" />
      ) : (
        [0, 1, 2, 3]
          .slice(0, strokes)
          .map((k) => <rect key={k} x={120 + k * 20} y={70 + (k % 2) * 8} width="16" height="8" rx="4" fill={fill} />)
      )}
      {signed && <path d="M180 100 q6 -6 10 0 t10 0" stroke="#3c2d22" strokeWidth="2" fill="none" />}
      <circle cx="250" cy="130" r="14" fill="#efe3c6" stroke="#b8aa96" strokeWidth="2" />
      {passed("wet") && <circle cx="250" cy="130" r="6" fill="#9cc7d9" />}
    </g>
  );
}

/** Miniature railway: a little train on an oval track, wound up, sent round, back at its station. */
function RailwayArt(p: ArtProgress) {
  const { passed, at } = where(p);
  const wound = passed("wind") ? 3 : at === "wind" ? p.tapsDone : 0;
  // 0 at the station, 1 halfway round, 2 back
  let lap = 0;
  if (at === "ride") lap = 1;
  if (passed("ride")) lap = 2;
  const steam = at === "whistle" || passed("whistle");
  const angle = (lap / 2) * 360;
  const ms = at === "ride" ? 14_000 : at === "arrive" ? 5_000 : 300;
  return (
    <g>
      <rect x="0" y="0" width="320" height="170" fill="#cfe3c1" />
      <ellipse cx="160" cy="95" rx="120" ry="55" fill="none" stroke="#8a6a4a" strokeWidth="10" />
      <ellipse cx="160" cy="95" rx="120" ry="55" fill="none" stroke="#e8d9b8" strokeWidth="3" strokeDasharray="4 8" />
      <rect x="140" y="140" width="40" height="20" fill="#c0603a" />
      <path d="M135 140 L160 126 L185 140 Z" fill="#7a3a2a" />
      <g
        style={{
          transformOrigin: "160px 95px",
          transform: `rotate(${angle}deg)`,
          ...(p.reducedMotion ? {} : { transition: `transform ${ms}ms ease-in-out` }),
        }}
      >
        <g transform="translate(160 150)">
          <rect x="-22" y="-14" width="30" height="14" rx="3" fill="#3f6f8f" />
          <rect x="8" y="-20" width="12" height="20" rx="2" fill="#2f4f6f" />
          <circle cx="-14" cy="2" r="4" fill="#333" />
          <circle cx="12" cy="2" r="4" fill="#333" />
          {steam && <circle cx="-18" cy="-24" r="7" fill="#fff" opacity="0.8" />}
          {wound > 0 && <circle cx="-26" cy="-8" r={2 + wound} fill="#d9a832" />}
        </g>
      </g>
    </g>
  );
}
