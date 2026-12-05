import { useState } from "react";
import { useMeasurement } from "../config/AppContext.tsx";
import { RatingSequence } from "../rating/RatingSequence.tsx";
import { ConsentScreen, DeclinedScreen, EndScreen, IntroScreen, finishSession, useFinish } from "./screens.tsx";

export type ModeAStep = "consent" | "declined" | "intro" | "rating" | "end";

/**
 * Mode A — research baseline:
 * Consent → Intro → Rating sequence (24 artworks) → Thank you / redirect.
 * Imports nothing from src/museum (enforced by test/mode-gating.test.tsx).
 */
export function ModeA({ initialStep }: { initialStep: "consent" | "intro" }) {
  const session = useMeasurement();
  const [step, setStep] = useState<ModeAStep>(initialStep);
  const finish = useFinish();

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
        <main className="screen screen--neutral">
          <RatingSequence
            variant="plain"
            onComplete={() => {
              setStep("end");
              void finishSession(session, finish.setState);
            }}
          />
        </main>
      );
    case "end":
      return <EndScreen state={finish.state} />;
  }
}
