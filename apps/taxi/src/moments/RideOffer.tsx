import { useStore } from "zustand";
import { COPY } from "../copy.ts";
import { fareText } from "../data.ts";
import { twoOptions } from "../diner/break.ts";
import type { Game } from "../game.ts";
import type { PassengerGroup } from "../shift/shift.ts";
import { Choice } from "../ui/Choice.tsx";

/** Two fare cards from dispatch: the same trip, the same pay, one passenger or three (v2 PRD §9). */
export function RideOffer({ game, tokens }: { game: Game; tokens: number }) {
  const offer = useStore(game.moments.rides.store, (s) => s.offer);
  if (!offer) return null;
  const f = fareText(offer.fare);
  const option = (id: PassengerGroup) => ({
    id,
    label: `${COPY.ride[id]}: ${(id === "group" ? f.group! : f.solo).passenger}`,
    note: `${f.pickup.label} to ${f.destination.label}, ${tokens} tokens`,
    picture: <Riders n={id === "group" ? 3 : 1} />,
  });
  return (
    <div className="overlay" data-testid="ride" data-fare={offer.fare}>
      <section className="counter ride-offer" aria-label={COPY.dispatch}>
        <div className="counter-body">
          <Choice
            prompt={COPY.ridePrompt}
            options={twoOptions(offer.sides, option)}
            onChoose={(id) => game.moments.rides.choose(id)}
            testId="ride-choice"
          />
        </div>
      </section>
    </div>
  );
}

/** Who waits at the curb: the same people on both cards, one or three of them. */
function Riders({ n }: { n: 1 | 3 }) {
  const at = n === 1 ? [140] : [82, 140, 198];
  return (
    <svg viewBox="0 0 280 150" width="280" height="150" aria-hidden="true">
      <rect width="280" height="150" rx="14" fill="#dfe8df" />
      <rect y="116" width="280" height="34" fill="#e9d9b2" />
      <rect y="112" width="280" height="6" fill="#cdb98d" />
      {at.map((x, i) => {
        const k = n === 1 ? 0 : i;
        return (
          <g key={x}>
            <path d={`M${x - 24} 130 q0 -56 24 -56 q24 0 24 56 z`} fill={["#d9604c", "#3f8f94", "#e3a73f"][k]} />
            <circle cx={x} cy="54" r="18" fill={["#a8704a", "#f0c9a0", "#d9a077"][k]} />
            <path d={`M${x - 19} 51 q2 -21 19 -21 q17 0 19 21 q-19 -9 -38 0 z`} fill={["#3a3541", "#8a5a3c", "#4b4550"][k]} />
          </g>
        );
      })}
    </svg>
  );
}
