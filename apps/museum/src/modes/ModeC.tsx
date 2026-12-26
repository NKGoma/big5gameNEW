import { useState } from "react";
import { useMeasurement } from "../config/AppContext.tsx";
import { MuseumFlow } from "../museum/MuseumFlow.tsx";
import { ConsentScreen, DeclinedScreen, IntroScreen } from "./screens.tsx";

type Step = "consent" | "declined" | "intro" | "museum";

/**
 * Mode C — pure gameplay:
 * Consent → Intro → Museum building (free play) → Opening → Walkthrough → Thank you / redirect.
 * Imports nothing from src/rating (enforced by test/mode-gating.test.tsx).
 */
export function ModeC({ initialStep }: { initialStep: "consent" | "intro" }) {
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
            session.enterPhase("museum");
            setStep("museum");
          }}
        />
      );
    case "museum":
      return <MuseumFlow />;
  }
}
