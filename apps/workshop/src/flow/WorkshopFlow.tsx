import { ConsentScreen, DeclinedScreen, EndScreen, finishSession, useFinish } from "@little-worlds/ui-kit";
import type { RequestId, StationId } from "@little-worlds/schema";
import { useState } from "react";
import { useStore } from "zustand";
import { OfferDialog } from "../modules/commitments/OfferDialog.tsx";
import { FIRST_REQUEST, requestAfterTest, requestDef } from "../modules/commitments/requests.ts";
import { CommitmentsContext, createCommitmentStore } from "../modules/commitments/store.ts";
import { useWorkshop } from "../config/AppContext.tsx";
import { projectForStation } from "../projects/projects.ts";
import { NEXT_PROJECT_LABEL, StationScreen } from "../stations/StationScreen.tsx";
import { createStationStore, type StationStore } from "../stations/store.ts";
import { FESTIVAL_MS, FESTIVAL_REDUCED_MS, FestivalScreen } from "./FestivalScreen.tsx";
import { WALK_MS, WALK_REDUCED_MS, WalkScreen } from "./WalkScreen.tsx";

type Step =
  | { kind: "consent" }
  | { kind: "declined" }
  | { kind: "intro" }
  | { kind: "station"; stores: StationStore[] }
  | { kind: "walk"; stores: StationStore[] }
  | { kind: "festival"; stores: StationStore[]; canFinish: boolean; handedOver: RequestId[] }
  | { kind: "end" };

/** The only intro text (PRD §4). Decided with the research team after M1 (OPEN_QUESTIONS). */
export const INTRO_TEXT = "The village festival is in three days. Your workshop is ready. Let's make some toys.";
/** The last station's leave button: there is no next project, the festival comes next. */
export const TO_FESTIVAL_LABEL = "Go to the festival";

const LAST_STATION: StationId = 3;

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Consent → Intro → [request 1] → Station 1 (sailboat) [request 2 after its test] → walk →
 * Station 2 (locomotive) [request 3 after its test] → walk → Station 3 (birdhouse) → Festival
 * finale → Thank you (PRD §4, §7.1). The order is fixed for every player; the requests come only
 * with the commitments module on. Everything is logged in the handlers (and in timers they
 * start), never in effects.
 */
export function WorkshopFlow({ initialStep }: { initialStep: "consent" | "intro" }) {
  const { session, consent, config } = useWorkshop();
  const [step, setStep] = useState<Step>({ kind: initialStep });
  const finish = useFinish();
  const commitmentsOn = config.modules.commitments;
  const [commitments] = useState(() => createCommitmentStore(session.logger));
  const openRequest = useStore(commitments, (s) => s.open);

  /** The answer to the open request; after the first one, station 1 opens. */
  const answer = (accepted: boolean) => {
    const id = commitments.getState().open;
    commitments.getState().respond(accepted);
    if (id === FIRST_REQUEST.id) openFirstStation();
  };
  const offerDialog = openRequest && <OfferDialog key={openRequest} request={requestDef(openRequest)} onAnswer={answer} />;

  const newStation = (id: StationId) =>
    createStationStore(projectForStation(id), {
      logger: session.logger,
      logSnapshot: (s) => session.logSnapshot(s),
    });

  const openFirstStation = () => {
    session.enterPhase("station");
    const store = newStation(1);
    store.getState().enter();
    setStep({ kind: "station", stores: [store] });
  };

  /** Next project: leave this station, then walk to the next one (or go to the festival after the last). */
  const leaveStation = (stores: StationStore[]) => {
    const current = stores.at(-1)!;
    if (!current.getState().leave()) return;
    const id = current.getState().stationId;
    const reduced = prefersReducedMotion();
    if (id === LAST_STATION) {
      session.enterPhase("festival");
      current.getState().endSnapshot();
      const handedOver = commitmentsOn ? commitments.getState().fulfilled() : [];
      session.logger.log("festival_start", { fulfilledRequests: handedOver });
      setStep({ kind: "festival", stores, canFinish: false, handedOver });
      window.setTimeout(
        () => setStep((s) => (s.kind === "festival" ? { ...s, canFinish: true } : s)),
        reduced ? FESTIVAL_REDUCED_MS : FESTIVAL_MS,
      );
      return;
    }
    session.enterPhase("walk");
    const next = newStation((id + 1) as StationId);
    const walking = [...stores, next];
    setStep({ kind: "walk", stores: walking });
    window.setTimeout(
      () => {
        session.enterPhase("station");
        next.getState().enter();
        setStep({ kind: "station", stores: walking });
      },
      reduced ? WALK_REDUCED_MS : WALK_MS,
    );
  };

  return <CommitmentsContext.Provider value={commitmentsOn ? commitments : null}>{screen()}</CommitmentsContext.Provider>;

  function screen() {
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
              {!openRequest && (
                <button
                  type="button"
                  className="btn btn--primary btn--large"
                  onClick={() => {
                    // the first request comes before station 1 (PRD §4); without the module, straight on
                    if (!(commitmentsOn && commitments.getState().offer(FIRST_REQUEST.id))) openFirstStation();
                  }}
                  autoFocus
                >
                  Begin
                </button>
              )}
            </div>
            {offerDialog}
          </main>
        );
      case "station": {
        const current = step.stores.at(-1)!;
        const id = current.getState().stationId;
        return (
          <>
            <StationScreen
              key={id}
              store={current}
              nextLabel={id === LAST_STATION ? TO_FESTIVAL_LABEL : NEXT_PROJECT_LABEL}
              onNext={() => leaveStation(step.stores)}
              onTestFinished={() => {
                const request = requestAfterTest(id);
                if (commitmentsOn && request) commitments.getState().offer(request.id);
              }}
              blocked={openRequest !== null}
            />
            {offerDialog}
          </>
        );
      }
      case "walk":
        return <WalkScreen from={step.stores.at(-2)!} to={step.stores.at(-1)!} />;
      case "festival":
        return (
          <FestivalScreen
            toys={step.stores.map((s) => ({ project: s.getState().project, paint: s.getState().paint }))}
            handedOver={step.handedOver}
            canFinish={step.canFinish}
            onFinish={() => {
              setStep({ kind: "end" });
              void finishSession(session, finish.setState);
            }}
          />
        );
      case "end":
        return <EndScreen state={finish.state} consent={consent} redirect={config.completionRedirectUrl.trim() !== ""} />;
    }
  }
}
