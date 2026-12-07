import { DEFAULT_BOAT, type BoatDesign } from "@little-worlds/schema";
import { ConsentScreen, DeclinedScreen, EndScreen, finishSession, useFinish } from "@little-worlds/ui-kit";
import { OpportunityTracker } from "@little-worlds/measurement";
import { useState } from "react";
import { Customize } from "../boat/Customize.tsx";
import { AfternoonView } from "../afternoon/AfternoonView.tsx";
import { createAfternoon, type Afternoon } from "../afternoon/store.ts";
import { useFestival } from "../config/AppContext.tsx";
import { saveProfile } from "../config/profile.ts";
import { COPY } from "../copy.ts";
import { buttonOrderFor, spotOrderFor } from "../measurement/counterbalance.ts";
import { BonusSummary, Disclosure, DockView } from "../day2/Day2Screens.tsx";
import { createDock, type DockStore } from "../day2/dock.ts";
import { DeliveriesView } from "../day2/DeliveriesView.tsx";
import { createDeliveries, type Deliveries } from "../day2/deliveries.ts";
import { startMusic, stopMusic } from "../ui/audio.ts";

type PaidItem = { item: number; self: number; other: number };

type Step =
  | { kind: "consent" }
  | { kind: "declined" }
  | { kind: "intro" }
  | { kind: "customize" }
  | { kind: "afternoon"; design: BoatDesign; afternoon: Afternoon }
  | { kind: "disclosure"; design: BoatDesign }
  | { kind: "dock"; design: BoatDesign; dock: DockStore }
  | { kind: "deliveries"; design: BoatDesign; paid: PaidItem; deliveries: Deliveries }
  | { kind: "summary"; selfTokens: number; otherTokens: number }
  | { kind: "end" };

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Day 1: Consent → Intro (one line) → Boat customization → the afternoon on the canals → the
 * sunset lantern release → Thank you
 * (festival PRD §5.1). Day 2 (§6.1): Consent → Intro → token disclosure → trading dock (6 SVO
 * manifests) → deliveries until sunset → lantern parade → bonus summary → Thank you. Everything is logged in handlers (and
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

  const begin = () => {
    startMusic(); // after a click: browsers start audio only after a gesture
    session.logger.log("day_start", {
      day,
      spotOrder,
      profile: day === 1 ? "customized" : savedBoat ? "loaded" : "default",
    });
    if (day === 1) {
      session.enterPhase("customize");
      setStep({ kind: "customize" });
    } else {
      session.enterPhase("disclosure");
      setStep({ kind: "disclosure", design: savedBoat ?? DEFAULT_BOAT });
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
      seed: session.seed,
      spotOrder,
      buttonOrder,
      enterPhase: (phase) => session.enterPhase(phase),
    });
    session.logger.log("dock_arrive", { dockId: "square" });
    afternoon.start();
    setStep({ kind: "afternoon", design, afternoon });
  };

  const openDock = (design: BoatDesign) => {
    session.enterPhase("dock");
    const dock = createDock({
      logger: session.logger,
      now: () => session.now(),
      seed: session.seed,
      onDone: (paid) => startDeliveries(design, paid),
    });
    dock.getState().start();
    setStep({ kind: "dock", design, dock });
  };

  const startDeliveries = (design: BoatDesign, paid: PaidItem) => {
    session.enterPhase("deliveries");
    const deliveries = createDeliveries({
      logger: session.logger,
      now: () => session.now(),
      timers: session.clockTimers,
      watch: () => session.activity.watch(),
      activeMsBetween: (t0, t1) => session.activity.activeMsBetween(t0, t1),
      seed: session.seed,
      config,
      enterPhase: (phase) => session.enterPhase(phase),
    });
    deliveries.start();
    setStep({ kind: "deliveries", design, paid, deliveries });
  };

  const summary = (selfTokens: number, otherTokens: number) => {
    session.enterPhase("summary");
    session.logger.log("bonus_summary", { selfTokens, otherTokens });
    setStep({ kind: "summary", selfTokens, otherTokens });
  };

  const end = () => {
    stopMusic();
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
          onFinish={end}
        />
      );
    case "disclosure":
      return <Disclosure design={step.design} onContinue={() => openDock(step.design)} />;
    case "dock":
      return <DockView dock={step.dock} />;
    case "deliveries":
      return (
        <DeliveriesView
          deliveries={step.deliveries}
          design={step.design}
          cargoSpeedFactor={config.cargoSpeedFactor}
          reducedMotion={prefersReducedMotion()}
          debug={debug}
          onFinish={(tokens) => summary(step.paid.self + tokens.self, step.paid.other + tokens.other)}
        />
      );
    case "summary":
      return (
        <BonusSummary
          selfTokens={step.selfTokens}
          otherTokens={step.otherTokens}
          rateLabel={config.tokenRateLabel}
          onFinish={end}
        />
      );
    case "end":
      return <EndScreen state={finish.state} consent={consent} redirect={config.completionRedirectUrl.trim() !== ""} />;
  }
}
