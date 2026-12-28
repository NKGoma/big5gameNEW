import type { DashItem, Side } from "@little-worlds/schema";
import { ConsentScreen, DeclinedScreen, EndScreen, finishSession, useFinish } from "@little-worlds/ui-kit";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { createAudio } from "../audio/audio.ts";
import { createRadio } from "../audio/radio.ts";
import { useTaxi } from "../config/AppContext.tsx";
import { COPY } from "../copy.ts";
import { exposeDriver } from "../debug/expose.ts";
import { createVoices } from "../audio/voices.ts";
import { createBreak, twoSides, type DinerBreak } from "../diner/break.ts";
import { Diner } from "../diner/Diner.tsx";
import { LOGBOOK_FIELDS, createLogbook, type EndLogbook, type LogbookPage, type OpenEntry } from "../diner/logbook.ts";
import { LogbookEnd } from "../diner/LogbookPages.tsx";
import { createDock } from "../../../festival/src/evening/dock.ts";
import { TipPool } from "../end/TipPool.tsx";
import { HarborOffer, HarborScene, type HarborChoice } from "../end/Harbor.tsx";
import { createGame, type Game } from "../game.ts";
import { RideOffer } from "../moments/RideOffer.tsx";
import { CityStage } from "../hud/CityStage.tsx";
import { Dashboard } from "../hud/Dashboard.tsx";
import { Hud } from "../hud/Hud.tsx";
import { attachDrivingKeys } from "../hud/keys.ts";
import { CarLot } from "../lot/CarLot.tsx";
import type { Scene } from "../render/scene.ts";
import { INSTALL_VOICE } from "../robin/data.ts";
import { ByHandScreen, KeepScreen, RobinReport } from "../robin/Phone.tsx";
import { breakRobin } from "../robin/robin.ts";
import { breakScript } from "../script/script.ts";
import { PauseButton, PauseMenu } from "./Pause.tsx";
import { SoundControl } from "../ui/SoundControl.tsx";
import { createSoundLog } from "../ui/sound.ts";

// PRD §6: only in builds that allow debug=1; the participant build does not contain it
const DEBUG_BUILD = import.meta.env.DEV || import.meta.env.VITE_ALLOW_DEBUG === "true";
const Researcher = DEBUG_BUILD ? lazy(() => import("../debug/Researcher.tsx")) : null;

type Step =
  | "consent"
  | "declined"
  | "soundcheck"
  | "intro"
  | "lot"
  | "shift"
  | "logbook"
  | "tip_pool"
  | "harbor"
  | "harbor_scene"
  | "over"
  | "end";

const other = (s: Side): Side => (s === "left" ? "right" : "left");

/** The logbook's page for this break: the cab, the fares since the last one, the tokens. */
function logbookPage(game: Game, n: number): LogbookPage {
  const first = n === 1 ? 1 : breakScript(n - 1).afterFare + 1;
  const last = breakScript(n).afterFare;
  return [
    { label: COPY.logbookFields.cab, value: COPY.cab[game.view.cab] },
    { label: COPY.logbookFields.fares, value: first === last ? String(first) : `${first} to ${last}` },
    { label: COPY.logbookFields.tokens, value: String(game.shift.store.getState().tokens) },
  ];
}

/** Consent → sound check → intro line → the shift → debrief (PRD §3). Logged in handlers only. */
export function TaxiFlow({ initialStep }: { initialStep: "consent" | "intro" }) {
  const { session, consent, config, debug } = useTaxi();
  const [step, setStep] = useState<Step>(initialStep === "intro" ? "soundcheck" : "consent");
  const finish = useFinish();
  const scene = useRef<Scene | null>(null);
  const minimap = useRef<(() => void) | null>(null);
  const [atDiner, setAtDiner] = useState<{ b: DinerBreak; page: LogbookPage } | null>(null);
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
  const [voices] = useState(() => createVoices(audio, config.timeScale));
  /** Pages of the logbook put off in a break, and the logbook at the end of the shift. */
  const openPages = useRef<OpenEntry[]>([]);
  const [book, setBook] = useState<EndLogbook | null>(null);
  const [game] = useState((): Game => {
    const startTipPool = () => {
      session.enterPhase("tip_pool");
      session.logger.log("phase_start", { phase: "tip_pool", index: 1 });
      setStep("tip_pool");
    };
    const game = createGame(session, config, {
      door: audio.door,
      tick: audio.tick,
      honk: audio.honk,
      work: audio.work,
      voice: (id) => voices.dispatch(id),
      bump: (speed) => {
        scene.current?.bump(speed);
        audio.bump(speed);
      },
      onBreak: (n) => {
        radio.air(false);
        const page = logbookPage(game, n);
        const b = createBreak({
          n,
          seed: session.seed,
          logger: session.logger,
          opportunities: session.opportunities,
          activity: session.activity,
          items: breakScript(n).items,
          now: game.clock.now,
          timers: game.clock.timers,
          balance: game.balance,
          config,
          sounds: audio,
          robin: {
            ...breakRobin(game),
            install() {
              game.moments.robin.install();
              voices.dispatch(INSTALL_VOICE);
            },
          },
          onVoucher: (r) => game.moments.money.voucher(r),
          onEnd: (fields) => {
            if (fields < LOGBOOK_FIELDS) openPages.current.push({ break: n, page, fields });
            setAtDiner(null);
            game.shift.leaveDiner();
            if (!game.driving()) return;
            radio.air(true);
            game.shift.dispatch(COPY.backToWork, "back_on_road");
          },
        });
        b.open();
        setAtDiner({ b, page });
      },
      onDone: () => {
        if (openPages.current.length === 0) return startTipPool();
        // whatever was put off is written now, the same pages in the same time
        session.enterPhase("logbook");
        session.logger.log("phase_start", { phase: "logbook", index: 1 });
        setBook(
          createLogbook({
            entries: openPages.current,
            logger: session.logger,
            now: game.clock.now,
            timers: game.clock.timers,
            timeScale: config.timeScale,
            tick: audio.tick,
            onDone: startTipPool,
          }),
        );
        setStep("logbook");
      },
    });
    voices.attach(game);
    return game;
  });
  const harborAt = useRef(0);
  const [tips, setTips] = useState<{ self: number; other: number } | null>(null);
  const [pool] = useState(() =>
    createDock({
      logger: session.logger,
      now: game.clock.now,
      seed: session.seed,
      onDone(paid) {
        setTips(paid);
        session.enterPhase("harbor");
        session.logger.log("phase_start", { phase: "harbor", index: 1 });
        session.opportunities.encounter({ opportunityId: "harbor:1", kind: "harbor", context: {} });
        harborAt.current = game.clock.now();
        setStep("harbor");
      },
    }),
  );
  /** The city stops being heard and the last card shows. */
  const wind = useCallback(() => {
    soundLog.stop();
    audio.stop();
    session.enterPhase("end");
    session.logger.log("phase_start", { phase: "end", index: 1 });
    setStep("over");
  }, [audio, session, soundLog]);

  const [paused, setPaused] = useState(false);
  const pause = useCallback(() => {
    game.pause();
    audio.hush(true);
    setPaused(true);
  }, [audio, game]);
  const resume = useCallback(() => {
    game.resume();
    audio.hush(false);
    setPaused(false);
  }, [audio, game]);
  /** "Stop here": a normal end with the tokens so far. */
  const stopHere = () => {
    game.resume();
    soundLog.stop();
    audio.stop();
    setPaused(false);
    setAtDiner(null);
    setStep("end");
    void finishSession(session, finish.setState, "stopped");
  };
  const canPause = !["consent", "declined", "over", "end"].includes(step);
  useEffect(() => {
    if (!canPause) return;
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.code !== "Escape") return;
      e.preventDefault();
      if (paused) resume();
      else pause();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [canPause, paused, pause, resume]);
  const pauseLayer = (
    <>
      {canPause && !paused && <PauseButton onPause={pause} />}
      {paused && <PauseMenu onResume={resume} onStop={stopHere} />}
    </>
  );

  useEffect(() => {
    const number = (n: number) => {
      const s = radio.stations[n - 1];
      if (s) radio.tune(s, "key");
    };
    const onKey = (code: string) => {
      if (code === "KeyE") return game.driving() && game.moments.actions.use();
      if (code === "KeyC" && game.inCab()) {
        game.moments.channel.toggle("key");
        return true;
      }
      if (code === "KeyM" && game.inCab()) {
        game.moments.messages.toggle("key");
        return true;
      }
      return game.inCab() && (game.moments.prompts.key(code) || game.moments.robin.key(code));
    };
    return attachDrivingKeys(game.world.input, game.driving, number, onKey, () => game.moments.setbacks.press());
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
        {pauseLayer}
      </main>
    );
  return (
    <main className="shift" data-testid="shift" data-step={step}>
      {/* everything but the pause menu: still, and out of reach while it is open */}
      <div className="shift-all" data-paused={paused} {...(paused ? { inert: "" } : {})}>
        <CityStage
          game={game}
          onFrame={(dt) => {
            minimap.current?.();
            audio.drive(game.world, game.driving(), dt);
            voices.frame(atDiner?.b.store.getState().seat ?? null, step === "harbor_scene");
          }}
          onScene={onScene}
        />
        <Hud game={game} onDraw={onDraw}>
          <Dashboard radio={radio} item={dash} game={game} />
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
            at={atDiner.b}
            page={atDiner.page}
            seed={session.seed}
            robin={{ order: game.balance.robin.optionOrder, settings: game.moments.robin.store.getState().settings }}
          />
        )}
        {atDiner && <RobinReport game={game} />}
        {step === "shift" && !atDiner && <ByHandScreen game={game} />}
        {step === "shift" && !atDiner && <KeepScreen game={game} tokens={config.robin.wtpTokens} />}
        {step === "shift" && !atDiner && <RideOffer game={game} tokens={config.tokensPerFare} />}
        {step === "logbook" && book && <LogbookEnd book={book} />}
        {step === "tip_pool" && <TipPool pool={pool} onBegin={() => pool.getState().start()} />}
        {step === "harbor" && (
          <HarborOffer
            sides={twoSides<HarborChoice>("join", "home", game.balance.sides.harbor)}
            onChoose={(choice) => {
              session.logger.log("harbor_choice", {
                choice,
                position: choice === "join" ? game.balance.sides.harbor : other(game.balance.sides.harbor),
                latencyMs: Math.round(game.clock.now() - harborAt.current),
              });
              audio.tick();
              if (choice === "join") {
                audio.shore(true);
                setStep("harbor_scene");
              } else wind();
            }}
          />
        )}
        {step === "harbor_scene" && (
          <HarborScene seconds={60} timeScale={config.timeScale} timers={game.clock.timers} onLeave={wind} />
        )}
        {step === "over" && (
          <div className="overlay" data-testid="shift-done">
            <div className="card center">
              <p className="intro-line">{COPY.shiftDone(game.shift.store.getState().tokens)}</p>
              {tips && <p>{COPY.tipPool.paid(tips.self, tips.other)}</p>}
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
      </div>
      {pauseLayer}
      <SoundControl log={soundLog} />
      {researcher(false)}
    </main>
  );
}
