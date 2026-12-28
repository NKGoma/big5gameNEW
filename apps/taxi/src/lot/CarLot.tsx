import type { Cab, DashItem, Side } from "@little-worlds/schema";
import { useState } from "react";
import { CabPicture } from "../art/Cab.tsx";
import { DashFigure } from "../art/DashFigure.tsx";
import { COPY } from "../copy.ts";
import { twoSides } from "../diner/break.ts";
import type { TaxiSession } from "../measurement/session.ts";
import { Choice } from "../ui/Choice.tsx";

/** The car lot (PRD §4.1): the cab, then a figure for the dashboard. Nothing is selected at first. */
export function CarLot({
  session,
  sides,
  onCab,
  onDash,
}: {
  session: TaxiSession;
  sides: { cab: Side; dash: Side };
  onCab: (cab: Cab) => void;
  onDash: (item: DashItem) => void;
}) {
  const [step, setStep] = useState<{ name: "cab" | "dash"; at: number }>(() => ({ name: "cab", at: session.now() }));
  const latencyMs = () => Math.round(session.now() - step.at);
  const cabs = twoSides<Cab>("mural", "plain", sides.cab);
  const items = twoSides<DashItem>("dragon", "dice", sides.dash);
  const cab = (id: Cab) => ({ id, label: COPY.cab[id], picture: <CabPicture cab={id} /> });
  const item = (id: DashItem) => ({ id, label: COPY.dash[id], picture: <DashFigure item={id} size={150} /> });
  return (
    <div className="overlay" data-testid="lot" data-step={step.name}>
      <section className="counter lot">
        {step.name === "cab" ? (
          <Choice
            key="cab"
            prompt={COPY.cabPrompt}
            options={{ left: cab(cabs.left), right: cab(cabs.right) }}
            testId="cab"
            onChoose={(choice, position) => {
              session.logger.log("cab_choice", { choice, position, latencyMs: latencyMs() });
              onCab(choice);
              session.opportunities.encounter({ opportunityId: "dash:1", kind: "dash", context: {} });
              setStep({ name: "dash", at: session.now() });
            }}
          />
        ) : (
          <Choice
            key="dash"
            prompt={COPY.dashPrompt}
            options={{ left: item(items.left), right: item(items.right) }}
            testId="dash"
            onChoose={(choice, position) => {
              session.logger.log("dash_choice", { choice, position, latencyMs: latencyMs() });
              onDash(choice);
            }}
          />
        )}
      </section>
    </div>
  );
}
