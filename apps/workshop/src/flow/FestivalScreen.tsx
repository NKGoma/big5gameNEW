import type { CSSProperties } from "react";
import type { RequestId } from "@little-worlds/schema";
import { ItemArt } from "../art/ItemArt.tsx";
import { ToyArt } from "../art/ToyArt.tsx";
import { VILLAGER_LOOKS, VillagerArt } from "../art/VillagerArt.tsx";
import { requestDef } from "../modules/commitments/requests.ts";
import type { ProjectDef } from "../projects/projects.ts";

/** How long the finale plays before "Finish" appears; shorter with reduced motion. */
export const FESTIVAL_MS = 10_000;
export const FESTIVAL_REDUCED_MS = 4000;
export const FINISH_LABEL = "Finish";

export interface FestivalToy {
  project: ProjectDef;
  paint: Record<string, string | null>;
}

/** Where the six villagers stand (percent of the width) and when each cheers: fixed for every player. */
const VILLAGER_SPOTS: readonly { x: number; d: number }[] = [
  { x: 9, d: 0 },
  { x: 26, d: 0.4 },
  { x: 39, d: 0.9 },
  { x: 58, d: 0.2 },
  { x: 71, d: 0.7 },
  { x: 92, d: 0.5 },
];

const BULBS = Array.from({ length: 23 }, (_, i) => i);
const BULB_COLORS = ["#ffd36b", "#ff9f6b", "#fff1b8", "#9fd6ff"];

/**
 * The festival finale (PRD §6): the three toys at the village festival, villagers playing with
 * them, lights. Identical for every player apart from the colors they painted and the requested
 * items that were made: each is handed to the villager who asked for it (PRD §6), who then holds
 * it. Items not made are simply not shown; the villager looks exactly the same. Nothing here
 * depends on how the workshop was left, and no one says anything (no text but "Finish").
 */
export function FestivalScreen({
  toys,
  handedOver = [],
  canFinish,
  onFinish,
}: {
  toys: readonly FestivalToy[];
  handedOver?: readonly RequestId[];
  canFinish: boolean;
  onFinish: () => void;
}) {
  const holding = new Map(handedOver.map((id, i) => [requestDef(id).villager, { id, i }]));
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

        {VILLAGER_SPOTS.map((v, i) => {
          const look = VILLAGER_LOOKS[i]!;
          const item = holding.get(i);
          return (
            <div
              key={i}
              className="villager"
              style={{ left: `${v.x}%`, height: `${look.h}%`, "--d": `${v.d}s` } as CSSProperties}
              data-testid={item ? `handed-${item.id}` : undefined}
            >
              <VillagerArt look={look} />
              {item && (
                <span className="festival-item" style={{ "--i": item.i } as CSSProperties}>
                  <ItemArt id={item.id} stage={2} />
                </span>
              )}
            </div>
          );
        })}
      </div>
      {canFinish && (
        <button type="button" className="btn btn--primary btn--large festival-finish" onClick={onFinish} data-testid="finish">
          {FINISH_LABEL}
        </button>
      )}
    </main>
  );
}
