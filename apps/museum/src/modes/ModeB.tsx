import { useState } from "react";
import { useMeasurement } from "../config/AppContext.tsx";
import { MuseumFlow } from "../museum/MuseumFlow.tsx";
import { RatingSequence } from "../rating/RatingSequence.tsx";
import { ConsentScreen, DeclinedScreen, IntroScreen } from "./screens.tsx";

type Step = "consent" | "declined" | "intro" | "rating" | "museum";

/**
 * Mode B — gamified measurement:
 * Consent → Intro → Archive rating sequence (museum-styled) → Museum building (as Mode C)
 * → Opening → Walkthrough → Thank you / redirect.
 *
 * The rating phase has exactly Mode A's rules (same component, same scale object, same
 * order). Ratings are only logged: nothing is passed from the rating phase to MuseumFlow
 * (guardrail 12; see test/modeB.no-dependency.test.tsx).
 */
export function ModeB({ initialStep }: { initialStep: "consent" | "intro" }) {
  const session = useMeasurement();
  const [step, setStep] = useState<Step>(initialStep);

  switch (step) {
    case "consent":
      return (
        <ConsentScreen
          onAccept={() => {
            session.consent();
            session.enterPhase("intro");
            setStep("intro");
          }}
          onDecline={() => {
            session.declineConsent();
            setStep("declined");
          }}
        />
      );
    case "declined":
      return <DeclinedScreen />;
    case "intro":
      return (
        <IntroScreen
          onBegin={() => {
            session.enterPhase("rating");
            setStep("rating");
          }}
        />
      );
    case "rating":
      return (
        <main className="screen screen--archive">
          <RatingSequence
            variant="archive"
            onComplete={() => {
              session.enterPhase("museum");
              setStep("museum");
            }}
          />
        </main>
      );
    case "museum":
      return <MuseumFlow />;
  }
}
