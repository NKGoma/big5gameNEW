import { ConsentScreen, DeclinedScreen, EndScreen, finishSession, useFinish } from "@little-worlds/ui-kit";
import { useState } from "react";
import { useFestival } from "../config/AppContext.tsx";
import { COPY } from "../copy.ts";
import { PixiStage } from "../map/PixiStage.tsx";
import { spotOrderFor } from "../measurement/counterbalance.ts";

type Step = { kind: "consent" } | { kind: "declined" } | { kind: "intro" } | { kind: "day" } | { kind: "end" };

/**
 * Consent → Intro (one line) → the day → Thank you (festival PRD §5.1, §6.1). Everything is
 * logged in handlers (and timers they start), never in effects.
 */
export function FestivalFlow({ initialStep }: { initialStep: "consent" | "intro" }) {
  const { session, consent, config, savedBoat } = useFestival();
  const [step, setStep] = useState<Step>({ kind: initialStep });
  const finish = useFinish();
  const day = config.day;

  const begin = () => {
    session.logger.log("day_start", {
      day,
      spotOrder: spotOrderFor(session.seed),
      profile: day === 1 ? "customized" : savedBoat ? "loaded" : "default",
    });
    if (day === 1) session.enterPhase("afternoon");
    setStep({ kind: "day" });
  };

  const end = () => {
    setStep({ kind: "end" });
    void finishSession(session, finish.setState);
  };

  switch (step.kind) {
    case "consent":
      return (
        <ConsentScreen
          consent={consent}
          onAccept={() => {
            session.consent();
            session.enterPhase("intro");
            setStep({ kind: "intro" });
          }}
          onDecline={() => {
            session.declineConsent();
            setStep({ kind: "declined" });
          }}
        />
      );
    case "declined":
      return <DeclinedScreen />;
    case "intro":
      return (
        <main className="screen screen--festival-intro" data-testid="intro" data-day={day}>
          <div className="intro">
            <p className="intro-line">{day === 1 ? COPY.introDay1 : COPY.introDay2}</p>
            <button type="button" className="btn btn--primary btn--large" onClick={begin} autoFocus>
              {COPY.begin}
            </button>
          </div>
        </main>
      );
    case "day":
      return (
        <main className="festival" data-testid={`day-${day}`}>
          <PixiStage className="festival-stage" label="The canals" setup={() => undefined} />
          <div className="festival-overlay">
            {day === 2 && <p className="festival-note">{COPY.day2NotYet}</p>}
            <button type="button" className="btn btn--primary" onClick={end} data-testid="finish">
              {COPY.finish}
            </button>
          </div>
        </main>
      );
    case "end":
      return <EndScreen state={finish.state} consent={consent} redirect={config.completionRedirectUrl.trim() !== ""} />;
  }
}
