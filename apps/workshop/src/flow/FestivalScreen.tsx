import type { CSSProperties } from "react";
import { ToyArt } from "../art/ToyArt.tsx";
import type { ProjectDef } from "../projects/projects.ts";

/** How long the finale plays before "Finish" appears; shorter with reduced motion. */
export const FESTIVAL_MS = 10_000;
export const FESTIVAL_REDUCED_MS = 4000;
export const FINISH_LABEL = "Finish";

export interface FestivalToy {
  project: ProjectDef;
  paint: Record<string, string | null>;
}

/** Villagers: fixed positions and colors, the same for every player. */
const VILLAGERS: readonly { x: number; h: number; body: string; head: string; d: number }[] = [
  { x: 9, h: 15, body: "#c96f4a", head: "#f0c9a5", d: 0 },
  { x: 26, h: 10, body: "#4f7aa6", head: "#d9a77f", d: 0.4 },
  { x: 39, h: 14, body: "#7a9a58", head: "#f2d0b0", d: 0.9 },
  { x: 58, h: 11, body: "#e2b04a", head: "#c98f69", d: 0.2 },
  { x: 71, h: 15, body: "#8f5d8c", head: "#f0c9a5", d: 0.7 },
  { x: 92, h: 10, body: "#d0614f", head: "#e0b48e", d: 0.5 },
];

const BULBS = Array.from({ length: 23 }, (_, i) => i);
const BULB_COLORS = ["#ffd36b", "#ff9f6b", "#fff1b8", "#9fd6ff"];

function Villager({ v }: { v: (typeof VILLAGERS)[number] }) {
  return (
    <svg
      className="villager"
      viewBox="0 0 40 80"
      style={{ left: `${v.x}%`, height: `${v.h}%`, "--d": `${v.d}s` } as CSSProperties}
      aria-hidden="true"
    >
      <rect x="10" y="30" width="20" height="40" rx="9" fill={v.body} />
      <rect x="12" y="66" width="6" height="14" rx="3" fill="#4a3a2c" />
      <rect x="22" y="66" width="6" height="14" rx="3" fill="#4a3a2c" />
      <path d="M11 38l-8-12M29 38l8-12" stroke={v.body} strokeWidth="6" strokeLinecap="round" />
      <circle cx="20" cy="18" r="12" fill={v.head} />
      <circle cx="16" cy="17" r="1.6" fill="#3b2f25" />
      <circle cx="24" cy="17" r="1.6" fill="#3b2f25" />
      <path d="M15 23q5 4 10 0" stroke="#3b2f25" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/**
 * The festival finale (PRD §6): the three toys at the village festival, villagers playing with
 * them, lights. Identical for every player apart from the colors they painted; nothing here
 * depends on how the workshop was left, and no one says anything (no text but "Finish").
 */
export function FestivalScreen({
  toys,
  canFinish,
  onFinish,
}: {
  toys: readonly FestivalToy[];
  canFinish: boolean;
  onFinish: () => void;
}) {
  const [boat, train, house] = toys;
  return (
    <main className="festival" data-testid="festival">
      <div
        className="festival-scene"
        role="img"
        aria-label="The village festival: the sailboat, the train and the birdhouse with the villagers"
      >
        <div className="festival-sky" />
        <svg className="festival-lights" viewBox="0 0 1000 120" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 20Q250 110 500 40T1000 30" stroke="#5a4630" strokeWidth="3" fill="none" />
          {BULBS.map((i) => {
            const x = (i + 0.5) * (1000 / BULBS.length);
            const t = x / 1000;
            // the bulbs hang along the string (two quadratic halves, as in the path)
            const y =
              t < 0.5
                ? (1 - 2 * t) ** 2 * 20 + 2 * (2 * t) * (1 - 2 * t) * 110 + (2 * t) ** 2 * 40
                : (2 - 2 * t) ** 2 * 40 + 2 * (2 * t - 1) * (2 - 2 * t) * -30 + (2 * t - 1) ** 2 * 30;
            return (
              <circle
                key={i}
                className="bulb"
                cx={x}
                cy={y + 9}
                r="8"
                fill={BULB_COLORS[i % BULB_COLORS.length]}
                style={{ "--i": i } as CSSProperties}
              />
            );
          })}
        </svg>
        <div className="festival-ground" />

        <div className="festival-pond" />
        {boat && (
          <div className="festival-toy festival-toy--boat">
            <ToyArt project={boat.project} stage={boat.project.steps.length} paint={boat.paint} />
          </div>
        )}

        <div className="festival-track" />
        {train && (
          <div className="festival-toy festival-toy--train">
            <ToyArt project={train.project} stage={train.project.steps.length} paint={train.paint} />
          </div>
        )}

        <svg className="festival-tree" viewBox="0 0 300 520" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
          <rect x="196" y="150" width="34" height="370" rx="8" fill="#6a4a2f" />
          <path d="M210 196L28 236l-4-14 186-44z" fill="#6f4b30" />
          <circle cx="170" cy="120" r="96" fill="#5f8a4a" />
          <circle cx="245" cy="160" r="70" fill="#6b9a52" />
          <circle cx="110" cy="150" r="62" fill="#678f4d" />
          <path d="M210 196L28 236l-4-14 186-44z" fill="#6f4b30" opacity="0.9" />
        </svg>
        {house && (
          <div className="festival-toy festival-toy--house">
            <ToyArt project={house.project} stage={house.project.steps.length} paint={house.paint} />
          </div>
        )}
        {[0, 1].map((i) => (
          <svg key={i} className="festival-bird" viewBox="0 0 40 24" style={{ "--i": i } as CSSProperties} aria-hidden="true">
            <path d="M2 14c8-10 14-10 18 0 4-10 10-10 18 0-6-4-12-3-18 4-6-7-12-8-18-4z" fill="#3f3d47" />
          </svg>
        ))}

        {VILLAGERS.map((v) => (
          <Villager key={v.x} v={v} />
        ))}
      </div>
      {canFinish && (
        <button type="button" className="btn btn--primary btn--large festival-finish" onClick={onFinish} data-testid="finish">
          {FINISH_LABEL}
        </button>
      )}
    </main>
  );
}
