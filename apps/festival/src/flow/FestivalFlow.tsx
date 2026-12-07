import { DEFAULT_BOAT, type BoatDesign, type DockId } from "@little-worlds/schema";
import { ConsentScreen, DeclinedScreen, EndScreen, finishSession, useFinish } from "@little-worlds/ui-kit";
import { useState } from "react";
import { BoatArt } from "../boat/BoatArt.tsx";
import { Customize } from "../boat/Customize.tsx";
import { createBoatStore, type BoatStore } from "../canals/boat.ts";
import { DOCK_LABELS, OPEN_DOCKS } from "../canals/docks.ts";
import { useFestival } from "../config/AppContext.tsx";
import { saveProfile } from "../config/profile.ts";
import { COPY } from "../copy.ts";
import { MapView } from "../map/MapView.tsx";
import { spotOrderFor } from "../measurement/counterbalance.ts";

type Step =
  | { kind: "consent" }
  | { kind: "declined" }
  | { kind: "intro" }
  | { kind: "customize" }
  | { kind: "afternoon"; design: BoatDesign; boat: BoatStore; scene: DockId | null }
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
    if (day === 1) {
      session.enterPhase("customize");
      setStep({ kind: "customize" });
    } else {
      setStep({ kind: "day2", design: savedBoat ?? DEFAULT_BOAT });
    }
  };

  const startAfternoon = (design: BoatDesign) => {
    session.enterPhase("afternoon");
    const boat = createBoatStore({
      logger: session.logger,
      now: () => session.now(),
      timers: session.clockTimers,
      // sailing is watched: no input needed to stay active (ActivityTracker.watch)
      watch: () => session.activity.watch(),
      onArrive: (dock) => setStep((s) => (s.kind === "afternoon" && dock !== "square" ? { ...s, scene: dock } : s)),
    });
    session.logger.log("dock_arrive", { dockId: "square" });
    setStep({ kind: "afternoon", design, boat, scene: null });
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
    case "afternoon": {
      const { boat, scene } = step;
      return (
        <main className="festival" data-testid="day-1">
          <MapView
            boat={boat}
            design={step.design}
            docks={OPEN_DOCKS}
            reducedMotion={prefersReducedMotion()}
            onDock={(dock, source) => {
              if (boat.getState().docked === dock) {
                if (dock !== "square") setStep({ ...step, scene: dock });
                return;
              }
              boat.getState().sailTo({ dock }, source);
            }}
          />
          {scene && (
            <section className="dock-scene" data-testid={`scene-${scene}`} aria-label={DOCK_LABELS[scene]}>
              <h2>{DOCK_LABELS[scene]}</h2>
              <button type="button" className="btn" autoFocus onClick={() => setStep({ ...step, scene: null })}>
                {COPY.backToBoat}
              </button>
            </section>
          )}
          <div className="festival-overlay">
            <button type="button" className="btn btn--primary" onClick={end} data-testid="finish">
              {COPY.finish}
            </button>
          </div>
        </main>
      );
    }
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
