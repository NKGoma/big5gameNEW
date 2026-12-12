import { ConsentScreen, DeclinedScreen, EndScreen, finishSession, useFinish } from "@little-worlds/ui-kit";
import type { RequestId, StationId } from "@little-worlds/schema";
import { useRef, useState } from "react";
import { useStore } from "zustand";
import { OfferDialog } from "../modules/commitments/OfferDialog.tsx";
import { requestDef, requestOnArrival } from "../modules/commitments/requests.ts";
import { CommitmentsContext, answerOrderFor, createCommitmentStore } from "../modules/commitments/store.ts";
import { TrainSetView } from "../modules/trainset/TrainSetView.tsx";
import { AidView } from "../modules/planning/AidView.tsx";
import { PLANNING_STATION, PlanningContext, createPlanningStore } from "../modules/planning/store.ts";
import { REQUESTS } from "../modules/commitments/requests.ts";
import { REQUEST_STEPS } from "@little-worlds/schema";
import { TrainSetContext, arriveAfterWheels, createTrainSetStore } from "../modules/trainset/store.ts";
import { useWorkshop } from "../config/AppContext.tsx";
import { projectForStation } from "../projects/projects.ts";
import { NEXT_PROJECT_LABEL, StationScreen } from "../stations/StationScreen.tsx";
import { createStationStore, type StationStore } from "../stations/store.ts";
import { playCue } from "../ui/audio.ts";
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
 * Consent → Intro → Station 1 (sailboat) → walk → Station 2 (locomotive) → walk → Station 3
 * (birdhouse) → Festival finale → Thank you (PRD §4). With the commitments module on, a villager's
 * request is offered on arrival at each station, before building starts, never after a test
 * (PRD §7.1). The order is fixed for every player. Everything is logged in the handlers (and in
 * timers they start), never in effects.
 */
export function WorkshopFlow({ initialStep }: { initialStep: "consent" | "intro" }) {
  const { session, consent, config } = useWorkshop();
  const [step, setStep] = useState<Step>({ kind: initialStep });
  const finish = useFinish();
  const commitmentsOn = config.modules.commitments;
  const [commitments] = useState(() => createCommitmentStore(session.logger, answerOrderFor(session.seed)));
  const openRequest = useStore(commitments, (s) => s.open);
  const trainSetOn = config.modules.trainSet;
  const [trainset] = useState(() =>
    createTrainSetStore({
      logger: session.logger,
      activeMsBetween: (a, b) => session.activity.activeMsBetween(a, b),
      watch: () => session.activity.watch(),
    }),
  );
  /** Ends the festival's passive phase (activity tracking) when Finish is pressed. */
  const endFestivalWatch = useRef<(() => void) | null>(null);
  const atTrainSet = useStore(trainset, (s) => s.open);
  const planningOn = config.modules.planningAids;
  const [planning] = useState(() =>
    createPlanningStore({ logger: session.logger, activeMsBetween: (a, b) => session.activity.activeMsBetween(a, b) }),
  );
  const openAid = useStore(planning, (s) => s.open);

  const offerDialog = openRequest && (
    <OfferDialog
      key={openRequest}
      request={requestDef(openRequest)}
      order={commitments.getState().answerOrder}
      onAnswer={(accepted) => commitments.getState().respond(accepted)}
    />
  );

  const newStation = (id: StationId) =>
    createStationStore(projectForStation(id), {
      logger: session.logger,
      logSnapshot: (s) => session.logSnapshot(s),
      sanding: config.modules.sanding,
      sandingGlow: config.sandingGlow,
      // the train set arrives at station 2 right after the wheels step, for everyone (PRD §7.4)
      onStepComplete: arriveAfterWheels(trainSetOn ? trainset : null, id),
      // the ridge piece the roof needs (planning aids, PRD §7.3)
      ridge: planningOn && id === PLANNING_STATION,
      feedback: playCue,
      // the test animation is watched: no input needed to stay active
      watch: () => session.activity.watch(),
    });

  /** Arrival at a station: station_enter, then (module on) that station's request, before any building. */
  const arrive = (store: StationStore) => {
    session.enterPhase("station");
    store.getState().enter();
    const request = requestOnArrival(store.getState().stationId);
    if (commitmentsOn && request) commitments.getState().offer(request.id);
  };

  const openFirstStation = () => {
    const store = newStation(1);
    arrive(store);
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
      endFestivalWatch.current = session.activity.watch(); // the finale is watched until Finish
      playCue({ kind: "festival" }); // the same for everyone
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
    const endWalkWatch = session.activity.watch(); // the walk is watched
    window.setTimeout(
      () => {
        endWalkWatch();
        arrive(next);
        setStep({ kind: "station", stores: walking });
      },
      reduced ? WALK_REDUCED_MS : WALK_MS,
    );
  };

  return (
    <CommitmentsContext.Provider value={commitmentsOn ? commitments : null}>
      <TrainSetContext.Provider value={trainSetOn ? trainset : null}>
        <PlanningContext.Provider value={planningOn ? planning : null}>{screen()}</PlanningContext.Provider>
      </TrainSetContext.Provider>
    </CommitmentsContext.Provider>
  );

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
              <button type="button" className="btn btn--primary btn--large" onClick={openFirstStation} autoFocus>
                Begin
              </button>
            </div>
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
              blocked={openRequest !== null || atTrainSet || openAid !== null}
            />
            {offerDialog}
            {planningOn && openAid && (
              <AidView
                aid={openAid}
                store={planning}
                openItems={
                  commitmentsOn
                    ? REQUESTS.filter(
                        (r) =>
                          commitments.getState().status[r.id] === "accepted" &&
                          commitments.getState().stepsDone[r.id] < REQUEST_STEPS,
                      )
                    : []
                }
                onClose={() => document.querySelector<HTMLElement>(`[data-testid="aid-open-${openAid}"]`)?.focus()}
              />
            )}
            {trainSetOn && atTrainSet && (
              <TrainSetView
                store={trainset}
                onExit={() => document.querySelector<HTMLElement>('[data-testid="trainset-open"]')?.focus()}
              />
            )}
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
              endFestivalWatch.current?.();
              endFestivalWatch.current = null;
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
