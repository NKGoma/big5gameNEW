import { ConsentScreen, DeclinedScreen, EndScreen, finishSession, useFinish } from "@little-worlds/ui-kit";
import { useState } from "react";
import { useTaxi } from "../config/AppContext.tsx";
import { COPY } from "../copy.ts";

type Step = "consent" | "declined" | "soundcheck" | "intro" | "end";

/** Consent → sound check → intro line → the shift → debrief (PRD §3). Logged in handlers only. */
export function TaxiFlow({ initialStep }: { initialStep: "consent" | "intro" }) {
  const { session, consent, config } = useTaxi();
  const [step, setStep] = useState<Step>(initialStep === "intro" ? "soundcheck" : "consent");
  const finish = useFinish();
  switch (step) {
    case "consent":
      return (
        <ConsentScreen
          consent={consent}
          onAccept={() => {
            session.consent();
            session.enterPhase("soundcheck");
            setStep("soundcheck");
          }}
          onDecline={() => {
            session.declineConsent();
            setStep("declined");
          }}
        />
      );
    case "declined":
      return <DeclinedScreen />;
    case "soundcheck":
      return (
        <main className="screen taxi-screen" data-testid="soundcheck">
          <div className="card center">
            <h1>{COPY.soundcheckTitle}</h1>
            <p>{COPY.soundcheck}</p>
            <button
              type="button"
              className="btn btn--primary btn--large"
              onClick={() => {
                session.enterPhase("intro");
                setStep("intro");
              }}
            >
              {COPY.soundcheckOk}
            </button>
          </div>
        </main>
      );
    case "intro":
      return (
        <main className="screen taxi-screen" data-testid="intro">
          <div className="card center">
            <p className="intro-line">{COPY.intro}</p>
            <button
              type="button"
              className="btn btn--primary btn--large"
              onClick={() => {
                setStep("end");
                void finishSession(session, finish.setState);
              }}
            >
              {COPY.begin}
            </button>
          </div>
        </main>
      );
    case "end":
      return <EndScreen state={finish.state} consent={consent} redirect={config.completionRedirectUrl.trim() !== ""} />;
  }
}
