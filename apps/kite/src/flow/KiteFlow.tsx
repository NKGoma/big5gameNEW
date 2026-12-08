import { DEFAULT_KITE, LANDSCAPES, type KiteDesign, type Landscape } from "@little-worlds/schema";
import { ConsentScreen, DeclinedScreen, EndScreen, finishSession, useFinish } from "@little-worlds/ui-kit";
import { CursorSampler, OpportunityTracker, trackPointer } from "@little-worlds/measurement";
import { useCallback, useRef, useState } from "react";
import { useStore } from "zustand";
import { Checkin } from "../checkin/Checkin.tsx";
import { useKite } from "../config/AppContext.tsx";
import { COPY } from "../copy.ts";
import { sequence } from "../data.ts";
import { KiteDesigner } from "../design/KiteDesigner.tsx";
import type { Picture } from "../flight/flight.ts";
import { JournalPages } from "../journal/Journal.tsx";
import { LandscapeView } from "../trip/LandscapeView.tsx";
import { createTrip, type Trip } from "../trip/trip.ts";
import { SoundToggle } from "../ui/SoundToggle.tsx";
import { startAmbient, stopAmbient, windResting } from "../ui/audio.ts";
import { PauseButton, PauseMenu } from "./Pause.tsx";

type Step =
  | { kind: "consent" }
  | { kind: "declined" }
  | { kind: "intro" }
  | { kind: "design"; since: number }
  | { kind: "checkin-start"; design: KiteDesign; shownAt: number }
  | { kind: "trip"; design: KiteDesign; trip: Trip }
  | { kind: "journal"; design: KiteDesign; pictures: Picture[] }
  | { kind: "checkin-end"; shownAt: number }
  | { kind: "end" };

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Consent (with the optional cursor checkbox) → Intro (one line) → Kite design → [B: check-in] →
 * Meadow → Coast → Summit → Journal → [B: final check-in] → Thank you (wind traveller PRD §4). The
 * Pause button is on every screen after consent; Stop in its menu ends the session normally
 * (`session_end { reason: "stopped" }`, base payment unchanged). Logged in handlers only.
 */
export function KiteFlow({ initialStep }: { initialStep: "consent" | "intro" }) {
  const { session, consent, config, debug } = useKite();
  const [step, setStep] = useState<Step>({ kind: initialStep });
  const [paused, setPaused] = useState<{ since: number } | null>(null);
  const finish = useFinish();
  const [opportunities] = useState(() => new OpportunityTracker(session.logger));
  const cursorConsent = useRef(false);
  const pointer = useRef<ReturnType<typeof trackPointer> | null>(null);
  const sampler = useRef<CursorSampler | null>(null);
  const hints = useRef(new Set<string>());
  const version = session.version;
  const log = useCallback(
    (type: string, payload: Record<string, unknown>) => session.logger.log(type as never, payload as never),
    [session],
  );

  const onStageElement = useCallback((el: HTMLElement | null) => {
    pointer.current?.dispose();
    pointer.current = el ? trackPointer(el) : null;
  }, []);

  const onPointerHint = useCallback(
    (hint: { pointerType?: string; wheelDeltaMode?: number; pinch?: boolean }) => {
      const key = JSON.stringify(hint);
      if (hints.current.has(key)) return;
      hints.current.add(key);
      session.logger.log("pointer_hint", hint);
    },
    [session],
  );

  const begin = () => {
    startAmbient(); // after a click: browsers start audio only after a gesture
    session.enterPhase("customize");
    setStep({ kind: "design", since: session.now() });
  };

  const designed = (design: KiteDesign, since: number) => {
    session.logger.log("kite_design", {
      shape: design.shape,
      colors: design.colors,
      tail: design.tail,
      pattern: design.pattern,
      designActiveMs: Math.round(session.activity.activeMsBetween(since, session.now())),
    });
    if (version === "B") {
      session.enterPhase("checkin");
      session.logger.log("checkin_shown", { at: "start" });
      setStep({ kind: "checkin-start", design, shownAt: session.now() });
    } else startTrip(design);
  };

  const startTrip = (design: KiteDesign) => {
    const trip = createTrip({
      logger: session.logger,
      opportunities,
      now: () => session.now(),
      timers: session.clockTimers,
      // the kite's glide and the walk between viewpoints are watched: no input needed to stay active
      watch: () => session.activity.watch(),
      activeMsBetween: (t0, t1) => session.activity.activeMsBetween(t0, t1),
      setIdleThreshold: (ms) => session.activity.setIdleThreshold(ms),
      config,
      version,
      sequence: sequence(session.sequence),
      enterPhase: (phase: Landscape) => session.enterPhase(phase),
      onWindResting: windResting,
      onDone: (pictures) => {
        sampler.current?.stop();
        session.enterPhase("journal");
        session.logger.log("journal_view", { pages: LANDSCAPES.length, pictures: pictures.length, where: "end" });
        setStep({ kind: "journal", design, pictures });
      },
    });
    if (cursorConsent.current) {
      const s = new CursorSampler({
        hz: config.cursorHz,
        timers: session.clockTimers,
        now: () => session.now(),
        position: () => pointer.current?.position() ?? null,
        active: () => {
          const t = trip.store.getState();
          return document.visibilityState === "visible" && document.hasFocus() && !t.paused && !t.checkin;
        },
        onBatch: (batch) => session.logger.log("cursor_batch", batch),
      });
      sampler.current = s;
      s.start();
    }
    trip.start();
    setStep({ kind: "trip", design, trip });
  };

  const checkin = (at: "start" | "end", shownAt: number, worry: number | null, irritation: number | null) => {
    session.logger.log("checkin_response", {
      at,
      worry,
      irritation,
      skipped: worry === null && irritation === null,
      latencyMs: Math.round(session.now() - shownAt),
    });
  };

  const end = (reason: "finish" | "stopped") => {
    stopAmbient();
    sampler.current?.stop();
    pointer.current?.dispose();
    if (step.kind === "trip") step.trip.stop();
    setPaused(null);
    setStep({ kind: "end" });
    void finishSession(session, finish.setState, reason);
  };

  const pause = () => {
    if (step.kind === "trip") step.trip.pause();
    else session.logger.log("pause_open", {});
    setPaused({ since: session.now() });
  };
  const resume = () => {
    if (!paused) return;
    if (step.kind === "trip") step.trip.resume();
    else session.logger.log("pause_close", { pausedMs: Math.round(session.now() - paused.since) });
    setPaused(null);
  };

  const pauseLayer = (
    <>
      <div className="corner-controls">
        <SoundToggle />
        <PauseButton onPause={pause} />
      </div>
      {paused && <PauseMenu onResume={resume} onStop={() => end("stopped")} />}
    </>
  );

  switch (step.kind) {
    case "consent":
      return (
        <ConsentScreen
          consent={consent}
          onAccept={({ optional }) => {
            session.consent();
            cursorConsent.current = optional;
            session.logger.log("cursor_consent", { given: optional });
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
        <>
          <main className="screen kite-intro" data-testid="intro">
            <div className="intro">
              <p className="intro-line">{COPY.intro}</p>
              <button type="button" className="btn btn--primary btn--large" onClick={begin} autoFocus>
                {COPY.begin}
              </button>
            </div>
          </main>
          {pauseLayer}
        </>
      );
    case "design":
      return (
        <>
          <KiteDesigner initial={DEFAULT_KITE} onReady={(d) => designed(d, step.since)} />
          {pauseLayer}
        </>
      );
    case "checkin-start":
      return (
        <>
          <main className="screen kite-checkin" data-testid="checkin-screen">
            <Checkin
              onAnswer={(w, i) => {
                checkin("start", step.shownAt, w, i);
                startTrip(step.design);
              }}
            />
          </main>
          {pauseLayer}
        </>
      );
    case "trip":
      return (
        <>
          <LandscapeView
            trip={step.trip}
            design={step.design}
            reducedMotion={prefersReducedMotion()}
            debug={debug}
            now={() => session.now()}
            log={log}
            onStageElement={onStageElement}
            onPointerHint={onPointerHint}
          />
          <TripCheckin trip={step.trip} />
          {pauseLayer}
        </>
      );
    case "journal":
      return (
        <>
          <main className="screen kite-journal" data-testid="journal-end">
            <div className="card journal-card">
              <h1>{COPY.journalTitle}</h1>
              <JournalPages pages={[...LANDSCAPES]} pictures={step.pictures} design={step.design} />
              <button
                type="button"
                className="btn btn--primary btn--large"
                data-testid="finish"
                onClick={() => {
                  if (version === "B") {
                    session.enterPhase("checkin");
                    session.logger.log("checkin_shown", { at: "end" });
                    setStep({ kind: "checkin-end", shownAt: session.now() });
                  } else end("finish");
                }}
              >
                {COPY.finish}
              </button>
            </div>
          </main>
          {pauseLayer}
        </>
      );
    case "checkin-end":
      return (
        <>
          <main className="screen kite-checkin" data-testid="checkin-screen">
            <Checkin
              onAnswer={(w, i) => {
                checkin("end", step.shownAt, w, i);
                end("finish");
              }}
            />
          </main>
          {pauseLayer}
        </>
      );
    case "end":
      return <EndScreen state={finish.state} consent={consent} redirect={config.completionRedirectUrl.trim() !== ""} />;
  }
}

/** Version B: the check-in after an event's recovery window, over the landscape (the clock is paused). */
function TripCheckin({ trip }: { trip: Trip }) {
  const pending = useTripCheckin(trip);
  if (!pending) return null;
  return <Checkin key={pending} onAnswer={(w, i) => trip.answerCheckin(w, i)} />;
}

function useTripCheckin(trip: Trip): string | null {
  return useStore(trip.store, (s) => s.checkin?.at ?? null);
}
