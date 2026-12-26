import type { DashItem } from "@little-worlds/schema";
import { ConsentScreen, DeclinedScreen, EndScreen, finishSession, useFinish } from "@little-worlds/ui-kit";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { createAudio } from "../audio/audio.ts";
import { createRadio } from "../audio/radio.ts";
import { useTaxi } from "../config/AppContext.tsx";
import { COPY } from "../copy.ts";
import { exposeDriver } from "../debug/expose.ts";
import { createBreak, type DinerBreak } from "../diner/break.ts";
import { Diner } from "../diner/Diner.tsx";
import { createGame, type Game } from "../game.ts";
import { CityStage } from "../hud/CityStage.tsx";
import { Dashboard } from "../hud/Dashboard.tsx";
import { Hud } from "../hud/Hud.tsx";
import { attachDrivingKeys } from "../hud/keys.ts";
import { CarLot } from "../lot/CarLot.tsx";
import type { Scene } from "../render/scene.ts";
import { SoundControl } from "../ui/SoundControl.tsx";
import { createSoundLog } from "../ui/sound.ts";

// PRD §6: only in builds that allow debug=1; the participant build does not contain it
const DEBUG_BUILD = import.meta.env.DEV || import.meta.env.VITE_ALLOW_DEBUG === "true";
const Researcher = DEBUG_BUILD ? lazy(() => import("../debug/Researcher.tsx")) : null;

type Step = "consent" | "declined" | "soundcheck" | "intro" | "lot" | "shift" | "over" | "end";

/** Consent → sound check → intro line → the shift → debrief (PRD §3). Logged in handlers only. */
export function TaxiFlow({ initialStep }: { initialStep: "consent" | "intro" }) {
  const { session, consent, config, debug } = useTaxi();
  const [step, setStep] = useState<Step>(initialStep === "intro" ? "soundcheck" : "consent");
  const finish = useFinish();
  const scene = useRef<Scene | null>(null);
  const minimap = useRef<(() => void) | null>(null);
  const [atDiner, setAtDiner] = useState<DinerBreak | null>(null);
  const [dash, setDash] = useState<DashItem | null>(null);
  const [audio] = useState(() => createAudio(import.meta.env.BASE_URL));
  const [soundLog] = useState(() =>
    createSoundLog({ logger: session.logger, timers: session.clockTimers, audible: audio.audible }),
  );
  const [radio] = useState(() => {
    const r = createRadio({ logger: session.logger, stations: config.radioStations, start: session.startStation });
    audio.attachRadio(r);
    return r;
  });
  const [game] = useState((): Game =>
    createGame(session, config, {
      door: audio.door,
      chime: audio.chime,
      voice: () => {},
      bump: (speed) => {
        scene.current?.bump(speed);
        audio.bump(speed);
      },
      onBreak: (n) => {
        radio.air(false);
        const b = createBreak({
          n,
          seed: session.seed,
          logger: session.logger,
          opportunities: session.opportunities,
          activity: session.activity,
          now: () => session.now(),
          timers: session.clockTimers,
          balance: game.balance,
          puzzleMaxMs: config.puzzleMaxMs,
          timeScale: config.timeScale,
          sounds: audio,
        });
        b.open();
        setAtDiner(b);
      },
      onDone: () => {
        soundLog.stop();
        audio.stop();
        session.enterPhase("end");
        session.logger.log("phase_start", { phase: "end", index: 1 });
        setStep("over");
      },
    }),
  );
  useEffect(() => {
    const number = (n: number) => {
      const s = radio.stations[n - 1];
      if (s) radio.tune(s, "key");
    };
    return attachDrivingKeys(game.world.input, game.driving, number);
  }, [game, radio]);
  useEffect(() => () => soundLog.stop(), [soundLog]);
  useEffect(() => (DEBUG_BUILD && debug ? exposeDriver(game) : undefined), [game, debug]);
  const onScene = useCallback((s: Scene | null) => (scene.current = s), []);
  const onDraw = useCallback((d: (() => void) | null) => (minimap.current = d), []);

  const researcher = (summary: boolean) =>
    debug && Researcher ? (
      <Suspense>
        <div className="taxi-debug">
          <Researcher session={session} summary={summary} />
        </div>
      </Suspense>
    ) : null;

  if (step === "consent")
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
  if (step === "declined") return <DeclinedScreen />;
  if (step === "end")
    return (
      <>
        <EndScreen state={finish.state} consent={consent} redirect={config.completionRedirectUrl.trim() !== ""} />
        {researcher(true)}
      </>
    );
  if (step === "soundcheck")
    return (
      <main className="screen taxi-screen" data-testid="soundcheck">
        <div className="card center">
          <h1>{COPY.soundcheckTitle}</h1>
          <p>{COPY.soundcheck}</p>
          <button
            type="button"
            className="btn btn--primary btn--large"
            onClick={() => {
              audio.unlock();
              audio.chime();
              soundLog.start();
              session.enterPhase("intro");
              setStep("intro");
            }}
          >
            {COPY.soundcheckOk}
          </button>
        </div>
      </main>
    );
  return (
    <main className="shift" data-testid="shift" data-step={step}>
      <CityStage
        game={game}
        onFrame={(dt) => {
          minimap.current?.();
          audio.drive(game.world, game.driving(), dt);
        }}
        onScene={onScene}
      />
      <Hud game={game} onDraw={onDraw}>
        <Dashboard radio={radio} item={dash} />
      </Hud>
      {step === "intro" && (
        <div className="overlay" data-testid="intro">
          <div className="card center">
            <p className="intro-line">{COPY.intro}</p>
            <p>{COPY.tokensLine(Math.round(1 / config.tokenEuro))}</p>
            <p>{COPY.keys}</p>
            <button
              type="button"
              className="btn btn--primary btn--large"
              onClick={() => {
                session.enterPhase("car_lot");
                session.logger.log("phase_start", { phase: "car_lot", index: 1 });
                session.opportunities.encounter({ opportunityId: "cab:1", kind: "cab", context: {} });
                setStep("lot");
              }}
            >
              {COPY.begin}
            </button>
          </div>
        </div>
      )}
      {step === "lot" && (
        <CarLot
          session={session}
          sides={game.balance.sides}
          onCab={(cab) => {
            audio.tick();
            game.view.cab = cab;
          }}
          onDash={(item) => {
            audio.tick();
            setDash(item);
            setStep("shift");
            radio.start();
            game.shift.start();
          }}
        />
      )}
      {atDiner && (
        <Diner
          at={atDiner}
          onLeave={() => {
            setAtDiner(null);
            game.shift.leaveDiner();
            if (game.driving()) radio.air(true);
          }}
        />
      )}
      {step === "over" && (
        <div className="overlay" data-testid="shift-done">
          <div className="card center">
            <p className="intro-line">{COPY.shiftDone(game.shift.store.getState().tokens)}</p>
            <button
              type="button"
              className="btn btn--primary btn--large"
              onClick={() => {
                setStep("end");
                void finishSession(session, finish.setState);
              }}
            >
              {COPY.headHome}
            </button>
          </div>
        </div>
      )}
      <SoundControl log={soundLog} />
      {researcher(false)}
    </main>
  );
}
