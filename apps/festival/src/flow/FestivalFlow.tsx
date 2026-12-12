import { DEFAULT_BOAT, type BoatDesign, type FestivalStagePhase } from "@little-worlds/schema";
import { ConsentScreen, DeclinedScreen, EndScreen, finishSession, useFinish } from "@little-worlds/ui-kit";
import { OpportunityTracker } from "@little-worlds/measurement";
import { useRef, useState } from "react";
import { Customize } from "../boat/Customize.tsx";
import { MakingView } from "../making/MakingView.tsx";
import { createMaking, type Making } from "../making/store.ts";
import { useFestival } from "../config/AppContext.tsx";
import { COPY } from "../copy.ts";
import { buttonOrderFor, spotOrderFor } from "../measurement/counterbalance.ts";
import { BonusSummary, Disclosure, DockView } from "../evening/TreasurerScreens.tsx";
import { createDock, type DockStore } from "../evening/dock.ts";
import { DeliveriesView } from "../evening/DeliveriesView.tsx";
import { createDeliveries, type Deliveries } from "../evening/deliveries.ts";
import { startMusic, stopMusic } from "../ui/audio.ts";

type PaidItem = { item: number; self: number; other: number };

type Step =
  | { kind: "consent" }
  | { kind: "declined" }
  | { kind: "intro" }
  | { kind: "customize" }
  | { kind: "making"; design: BoatDesign; making: Making }
  | { kind: "disclosure"; design: BoatDesign }
  | { kind: "dock"; design: BoatDesign; dock: DockStore }
  | { kind: "delivery"; design: BoatDesign; paid: PaidItem; deliveries: Deliveries }
  | { kind: "summary"; selfTokens: number; otherTokens: number }
  | { kind: "end" };

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Lantern Night, one session (Lantern Night spec §1): Consent → Intro (one line) → Boat
 * customization → A. making the lantern → B. the treasurer's boat (token disclosure, six SVO
 * items) → C. lighting the canal → the parade → bonus summary → Thank you. Everything is logged in
 * handlers (and timers they start), never in effects.
 */
export function FestivalFlow({ initialStep }: { initialStep: "consent" | "intro" }) {
  const { session, consent, config, debug } = useFestival();
  const [step, setStep] = useState<Step>({ kind: initialStep });
  const finish = useFinish();
  const [opportunities] = useState(() => new OpportunityTracker(session.logger));
  const lantern = useRef(0);
  const spotOrder = spotOrderFor(session.seed);
  const buttonOrder = buttonOrderFor(session.seed);

  /** A phase begins: the shared phase_enter and the festival's phase_start (spec §8). */
  const phase = (p: FestivalStagePhase, extra: { spotOrder?: string[] } = {}) => {
    session.enterPhase(p);
    session.logger.log("phase_start", { phase: p, ...(extra.spotOrder ? { spotOrder: [...spotOrder] } : {}) });
  };

  const begin = () => {
    startMusic(); // after a click: browsers start audio only after a gesture
    phase("customize");
    setStep({ kind: "customize" });
  };

  const startMaking = (design: BoatDesign) => {
    phase("making", { spotOrder: [...spotOrder] });
    const making = createMaking({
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
      onEnd: () => {
        // the finished lantern floats in the parade: at least the required pieces (the lantern makers finish it)
        lantern.current = Math.min(config.piecesMax, Math.max(config.piecesRequired, making.store.getState().pieces.length));
        openTreasurer(design);
      },
    });
    session.logger.log("dock_arrive", { dockId: "square" });
    making.start();
    setStep({ kind: "making", design, making });
  };

  const openTreasurer = (design: BoatDesign) => {
    phase("treasurer");
    setStep({ kind: "disclosure", design });
  };

  const openDock = (design: BoatDesign) => {
    const dock = createDock({
      logger: session.logger,
      now: () => session.now(),
      seed: session.seed,
      onDone: (paid) => startDelivery(design, paid),
    });
    dock.getState().start();
    setStep({ kind: "dock", design, dock });
  };

  const startDelivery = (design: BoatDesign, paid: PaidItem) => {
    phase("delivery");
    const deliveries = createDeliveries({
      logger: session.logger,
      now: () => session.now(),
      timers: session.clockTimers,
      watch: () => session.activity.watch(),
      activeMsBetween: (t0, t1) => session.activity.activeMsBetween(t0, t1),
      seed: session.seed,
      config,
      enterPhase: (p) => phase(p),
    });
    deliveries.start();
    setStep({ kind: "delivery", design, paid, deliveries });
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
        <main className="screen screen--festival-intro" data-testid="intro">
          <div className="intro">
            <p className="intro-line">{COPY.intro}</p>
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
            startMaking(design);
          }}
        />
      );
    case "making":
      return (
        <MakingView
          making={step.making}
          design={step.design}
          spotOrder={spotOrder}
          buttonOrder={buttonOrder}
          opportunities={opportunities}
          now={() => session.now()}
          reducedMotion={prefersReducedMotion()}
          debug={debug}
          piecesRequired={config.piecesRequired}
        />
      );
    case "disclosure":
      return <Disclosure design={step.design} onContinue={() => openDock(step.design)} />;
    case "dock":
      return <DockView dock={step.dock} />;
    case "delivery":
      return (
        <DeliveriesView
          deliveries={step.deliveries}
          design={step.design}
          cargoSpeedFactor={config.cargoSpeedFactor}
          opportunities={opportunities}
          lanternPieces={lantern.current}
          piecesRequired={config.piecesRequired}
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
