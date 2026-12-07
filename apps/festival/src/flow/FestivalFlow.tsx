import { DEFAULT_BOAT, type BoatDesign } from "@little-worlds/schema";
import { ConsentScreen, DeclinedScreen, EndScreen, finishSession, useFinish } from "@little-worlds/ui-kit";
import { OpportunityTracker } from "@little-worlds/measurement";
import { useRef, useState } from "react";
import { BoatArt } from "../boat/BoatArt.tsx";
import { Customize } from "../boat/Customize.tsx";
import { AfternoonView } from "../afternoon/AfternoonView.tsx";
import { createAfternoon, type Afternoon } from "../afternoon/store.ts";
import { useFestival } from "../config/AppContext.tsx";
import { saveProfile } from "../config/profile.ts";
import { COPY } from "../copy.ts";
import { buttonOrderFor, spotOrderFor } from "../measurement/counterbalance.ts";

type Step =
  | { kind: "consent" }
  | { kind: "declined" }
  | { kind: "intro" }
  | { kind: "customize" }
  | { kind: "afternoon"; design: BoatDesign; afternoon: Afternoon }
  | { kind: "sunset"; design: BoatDesign }
  | { kind: "day2"; design: BoatDesign }
  | { kind: "end" };

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Day 1: Consent → Intro (one line) → Boat customization → the afternoon on the canals → Thank you
 * (festival PRD §5.1). Day 2 (from F5): Consent → Intro → … Everything is logged in handlers (and
 * timers they start), never in effects.
 */
export function FestivalFlow({ initialStep }: { initialStep: "consent" | "intro" }) {
  const { session, consent, config, savedBoat, debug } = useFestival();
  const [step, setStep] = useState<Step>({ kind: initialStep });
  const finish = useFinish();
  const day = config.day;
  const [opportunities] = useState(() => new OpportunityTracker(session.logger));
  const spotOrder = spotOrderFor(session.seed);
  const buttonOrder = buttonOrderFor(session.seed);
  const endSunsetWatch = useRef<(() => void) | null>(null);

  const begin = () => {
    session.logger.log("day_start", {
      day,
      spotOrder,
      profile: day === 1 ? "customized" : savedBoat ? "loaded" : "default",
    });
    if (day === 1) {
      session.enterPhase("customize");
      setStep({ kind: "customize" });
    } else {
      setStep({ kind: "day2", design: savedBoat ?? DEFAULT_BOAT });
    }
  };

  const startAfternoon = (design: BoatDesign) => {
    session.enterPhase("afternoon");
    const afternoon = createAfternoon({
      logger: session.logger,
      now: () => session.now(),
      timers: session.clockTimers,
      // sailing and activity scenes are watched: no input needed to stay active
      watch: () => session.activity.watch(),
      activeMsBetween: (t0, t1) => session.activity.activeMsBetween(t0, t1),
      opportunities,
      config,
      spotOrder,
      buttonOrder,
      onSunset: () => {
        // F2 placeholder for the sunset finale (F3): watched until Finish
        endSunsetWatch.current = session.activity.watch();
        setStep({ kind: "sunset", design });
      },
    });
    session.logger.log("dock_arrive", { dockId: "square" });
    afternoon.start();
    setStep({ kind: "afternoon", design, afternoon });
  };

  const end = () => {
    endSunsetWatch.current?.();
    endSunsetWatch.current = null;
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
    case "customize":
      return (
        <Customize
          initial={DEFAULT_BOAT}
          now={() => session.now()}
          onReady={(design, stats) => {
            session.logger.log("boat_customize", { ...design, ...stats });
            void saveProfile(config, session.participantId, design);
            startAfternoon(design);
          }}
        />
      );
    case "afternoon":
      return (
        <AfternoonView
          afternoon={step.afternoon}
          design={step.design}
          spotOrder={spotOrder}
          buttonOrder={buttonOrder}
          opportunities={opportunities}
          now={() => session.now()}
          reducedMotion={prefersReducedMotion()}
          debug={debug}
        />
      );
    case "sunset":
      return (
        <main className="screen screen--sunset" data-testid="sunset">
          <div className="intro">
            <BoatArt design={step.design} className="day2-boat" />
            <p className="intro-line">{COPY.sunset}</p>
            <button type="button" className="btn btn--primary" onClick={end} data-testid="finish" autoFocus>
              {COPY.finish}
            </button>
          </div>
        </main>
      );
    case "day2":
      return (
        <main className="screen screen--festival-intro" data-testid="day-2">
          <div className="intro">
            <BoatArt design={step.design} className="day2-boat" />
            <p className="festival-note">{COPY.day2NotYet}</p>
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
