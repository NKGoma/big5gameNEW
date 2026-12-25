import { ConsentScreen, DeclinedScreen, EndScreen, finishSession, useFinish } from "@little-worlds/ui-kit";
import { useCallback, useEffect, useRef, useState } from "react";
import { createAudio } from "../audio/audio.ts";
import { createRadio } from "../audio/radio.ts";
import { useTaxi } from "../config/AppContext.tsx";
import { COPY } from "../copy.ts";
import { exposeDriver } from "../debug/expose.ts";
import { createGame } from "../game.ts";
import { CityStage } from "../hud/CityStage.tsx";
import { Dashboard } from "../hud/Dashboard.tsx";
import { Hud } from "../hud/Hud.tsx";
import { attachDrivingKeys } from "../hud/keys.ts";
import type { Scene } from "../render/scene.ts";
import { SoundControl } from "../ui/SoundControl.tsx";
import { createSoundLog } from "../ui/sound.ts";

type Step = "consent" | "declined" | "soundcheck" | "intro" | "shift" | "end";

/** Consent → sound check → intro line → the shift → debrief (PRD §3). Logged in handlers only. */
export function TaxiFlow({ initialStep }: { initialStep: "consent" | "intro" }) {
  const { session, consent, config, debug } = useTaxi();
  const [step, setStep] = useState<Step>(initialStep === "intro" ? "soundcheck" : "consent");
  const finish = useFinish();
  const scene = useRef<Scene | null>(null);
  const minimap = useRef<(() => void) | null>(null);
  const [breakNo, setBreakNo] = useState<number | null>(null);
  const [audio] = useState(() => createAudio(import.meta.env.BASE_URL));
  const [soundLog] = useState(() =>
    createSoundLog({ logger: session.logger, timers: session.clockTimers, audible: audio.audible }),
  );
  const [radio] = useState(() => {
    const r = createRadio({ logger: session.logger, stations: config.radioStations, start: session.startStation });
    audio.attachRadio(r);
    return r;
  });
  const [game] = useState(() =>
    createGame(session, config, {
      door: audio.door,
      chime: audio.chime,
      bump: (speed) => {
        scene.current?.bump(speed);
        audio.bump(speed);
      },
      onBreak: (n) => {
        radio.air(false);
        setBreakNo(n);
      },
      onDone: () => {
        soundLog.stop();
        audio.stop();
        setStep("end");
        void finishSession(session, finish.setState);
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
  useEffect(() => (debug ? exposeDriver(game) : undefined), [game, debug]);
  const onScene = useCallback((s: Scene | null) => (scene.current = s), []);
  const onDraw = useCallback((d: (() => void) | null) => (minimap.current = d), []);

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
    return <EndScreen state={finish.state} consent={consent} redirect={config.completionRedirectUrl.trim() !== ""} />;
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
        <Dashboard radio={radio} item={null} />
      </Hud>
      <SoundControl log={soundLog} />
      {step === "intro" && (
        <div className="overlay" data-testid="intro">
          <div className="card center">
            <p className="intro-line">{COPY.intro}</p>
            <p>{COPY.keys}</p>
            <button
              type="button"
              className="btn btn--primary btn--large"
              onClick={() => {
                setStep("shift");
                radio.start();
                game.shift.start();
              }}
            >
              {COPY.begin}
            </button>
          </div>
        </div>
      )}
      {breakNo !== null && (
        <div className="overlay" data-testid="diner">
          <div className="card center">
            <button
              type="button"
              className="btn btn--primary btn--large"
              onClick={() => {
                setBreakNo(null);
                game.shift.leaveDiner();
                if (game.driving()) radio.air(true);
              }}
            >
              {COPY.backToWork}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
