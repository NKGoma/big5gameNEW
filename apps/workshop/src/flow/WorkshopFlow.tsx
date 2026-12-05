import { ConsentScreen, DeclinedScreen, EndScreen, finishSession, useFinish } from "@little-worlds/ui-kit";
import { useState } from "react";
import { useWorkshop } from "../config/AppContext.tsx";
import { projectForStation } from "../projects/projects.ts";
import { StationScreen } from "../stations/StationScreen.tsx";
import { createStationStore, type StationStore } from "../stations/store.ts";

type Step =
  { kind: "consent" } | { kind: "declined" } | { kind: "intro" } | { kind: "station"; store: StationStore } | { kind: "end" };

/** The only intro text (PRD §4). TO VERIFY with the research team (wording, OPEN_QUESTIONS). */
export const INTRO_TEXT = "The village festival is in three days. Your workshop is ready. Let's make some toys.";

/**
 * Consent → Intro → Station 1 (sailboat) → Test → Next project → Thank you.
 * M1 has one station; stations 2–3, the walks and the festival come in M2.
 */
export function WorkshopFlow({ initialStep }: { initialStep: "consent" | "intro" }) {
  const { session, consent, config } = useWorkshop();
  const [step, setStep] = useState<Step>({ kind: initialStep });
  const finish = useFinish();

  const openStation = () => {
    session.enterPhase("station");
    const store = createStationStore(projectForStation(1), {
      logger: session.logger,
      logSnapshot: (s) => session.logSnapshot(s),
    });
    store.getState().enter();
    setStep({ kind: "station", store });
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
        <main className="screen screen--workshop-intro" data-testid="intro">
          <div className="intro">
            <p className="intro-line">{INTRO_TEXT}</p>
            <button type="button" className="btn btn--primary btn--large" onClick={openStation} autoFocus>
              Begin
            </button>
          </div>
        </main>
      );
    case "station":
      return (
        <StationScreen
          store={step.store}
          onNext={() => {
            if (!step.store.getState().leave()) return;
            setStep({ kind: "end" });
            void finishSession(session, finish.setState);
          }}
        />
      );
    case "end":
      return <EndScreen state={finish.state} consent={consent} redirect={config.completionRedirectUrl.trim() !== ""} />;
  }
}
