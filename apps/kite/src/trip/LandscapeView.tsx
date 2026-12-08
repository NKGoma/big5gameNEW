import type { KiteDesign, Viewpoint } from "@little-worlds/schema";
import type { Application } from "pixi.js";
import { useEffect, useMemo, useReducer, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from "react";
import { useStore } from "zustand";
import { COPY } from "../copy.ts";
import { text } from "../data.ts";
import { START_POINT, clampSky, type SkyPoint } from "../flight/flight.ts";
import { JournalPages, journalPagesUpTo } from "../journal/Journal.tsx";
import { drawScene, SKY_SHARE } from "../landscape/drawScene.ts";
import { PixiStage } from "./PixiStage.tsx";
import { createFramer } from "./sceneFrame.ts";
import type { Trip } from "./trip.ts";
import { WeatherVane } from "./WeatherVane.tsx";
import { Dialog } from "@little-worlds/ui-kit";

/** Arrow keys move the keyboard target marker this far (a share of the sky). */
const KEY_STEP = 0.05;
/** The overlay (captions, travel prompt) re-reads the clock this often. */
const OVERLAY_TICK_MS = 250;

export interface LandscapeViewProps {
  trip: Trip;
  design: KiteDesign;
  reducedMotion: boolean;
  debug: boolean;
  now: () => number;
  log: (type: string, payload: Record<string, unknown>) => void;
  /** The element whose box the cursor sampler normalizes to (or null when it unmounts). */
  onStageElement?: (el: HTMLElement | null) => void;
  /** Pointer covariates (pointer type, wheel mode); logged once per new value by the caller. */
  onPointerHint?: (hint: { pointerType?: string; wheelDeltaMode?: number; pinch?: boolean }) => void;
}

/**
 * One landscape of the island (wind traveller PRD §4–5): the sky to fly the kite in, the three
 * viewpoints, the Picture and Journal buttons, the weather vane, captions, and "Travel on" when the
 * landscape's time is up. The click-target interface stays the same before, during and after every
 * event (§9): nothing here moves, hides or changes size because of the weather. Logged only in
 * handlers (through the trip's stores and `log`).
 */
export function LandscapeView({
  trip,
  design,
  reducedMotion,
  debug,
  now,
  log,
  onStageElement,
  onPointerHint,
}: LandscapeViewProps) {
  const s = useStore(trip.store);
  const flightState = useStore(s.flight);
  const weatherState = useStore(s.weather.store);
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const [marker, setMarker] = useState<SkyPoint>(START_POINT);
  const [keyboard, setKeyboard] = useState(false);
  const [journalOpen, setJournalOpen] = useState(false);
  const [saved, setSaved] = useState(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const skyRef = useRef<HTMLDivElement>(null);
  const framer = useMemo(() => createFramer(), []);
  const closeCard = useRef<(() => void) | null>(null);

  useEffect(() => {
    const h = window.setInterval(tick, OVERLAY_TICK_MS);
    return () => window.clearInterval(h);
  }, []);
  useEffect(() => {
    onStageElement?.(stageRef.current);
    return () => onStageElement?.(null);
  }, [onStageElement]);

  const setup = (app: Application) =>
    drawScene(app, {
      design,
      reducedMotion,
      frame: () => framer(trip.store.getState(), now()),
    });

  const t = s.clock.elapsed();
  const caption = weatherState.caption && weatherState.caption.until > t ? text(weatherState.caption.textId) : null;
  const resting = weatherState.interruption !== null;
  const gliding = flightState.glide !== null;

  const skyPoint = (e: PointerEvent<HTMLDivElement>): SkyPoint => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  const onSkyPointer = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    onPointerHint?.({ pointerType: e.pointerType });
    setKeyboard(false);
    s.flight.target(skyPoint(e));
  };

  const onSkyKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-KEY_STEP, 0],
      ArrowRight: [KEY_STEP, 0],
      ArrowUp: [0, -KEY_STEP],
      ArrowDown: [0, KEY_STEP],
    };
    const m = moves[e.key];
    if (m) {
      e.preventDefault();
      setKeyboard(true);
      setMarker((p) => clampSky({ x: p.x + m[0], y: p.y + m[1] }));
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setKeyboard(true);
      s.flight.target(marker);
    }
  };

  const onWheel = (e: WheelEvent<HTMLDivElement>) => onPointerHint?.({ wheelDeltaMode: e.deltaMode, pinch: e.ctrlKey });

  const openJournal = () => {
    const pages = journalPagesUpTo(s.landscape);
    log("journal_view", { pages: pages.length, pictures: flightState.pictures.length, where: "trip" });
    setJournalOpen(true);
  };

  const status = resting ? COPY.kiteResting : gliding ? COPY.kiteGliding : COPY.kiteAt(flightState.at.x, flightState.at.y);

  return (
    <main
      className={`screen landscape landscape--${s.landscape}${s.travelReady ? " landscape--dusk" : ""}`}
      data-testid="landscape"
      data-landscape={s.landscape}
    >
      <div ref={stageRef} className="stage" onWheel={onWheel}>
        <PixiStage setup={setup} label={COPY.landscape[s.landscape]} className="stage-canvas" key={s.landscape} />
        <div className="dusk" aria-hidden="true" />
        <div
          ref={skyRef}
          className={`sky${keyboard ? " sky--keyboard" : ""}`}
          style={{ height: `${SKY_SHARE * 100}%` }}
          role="application"
          tabIndex={0}
          aria-label={COPY.sky}
          aria-describedby="kite-status"
          data-testid="sky"
          data-resting={resting}
          onPointerDown={onSkyPointer}
          onKeyDown={onSkyKey}
          onBlur={() => setKeyboard(false)}
        >
          {keyboard && (
            <span className="sky-marker" style={{ left: `${marker.x * 100}%`, top: `${marker.y * 100}%` }} aria-hidden="true" />
          )}
        </div>
        <p id="kite-status" className="visually-hidden" aria-live="polite">
          {status}
        </p>
      </div>

      <header className="landscape-top">
        <h1 className="landscape-name">{COPY.landscape[s.landscape]}</h1>
        <WeatherVane weather={s.weather} now={now} log={log} closeRef={closeCard} key={`vane-${s.landscape}`} />
      </header>

      <div className="captions" aria-live="polite" data-testid="caption">
        {caption && <p className="caption">{caption}</p>}
        {resting && (
          <p className="caption caption--rest" data-testid="wind-back">
            {text("bi_indicator")}
          </p>
        )}
      </div>

      <nav className="landscape-bar" aria-label={COPY.viewpoints}>
        <div className="viewpoints" role="group" aria-label={COPY.viewpoints}>
          {([0, 1, 2] as Viewpoint[]).map((v) => (
            <button
              key={v}
              type="button"
              className="btn viewpoint"
              aria-pressed={(flightState.moving?.to ?? flightState.viewpoint) === v}
              data-testid={`viewpoint-${v}`}
              onClick={() => s.flight.moveTo(v)}
            >
              {COPY.viewpoint(v)}
            </button>
          ))}
        </div>
        <div className="landscape-actions">
          <button
            type="button"
            className="btn"
            data-testid="picture"
            onClick={() => {
              s.flight.picture();
              setSaved((n) => n + 1);
            }}
          >
            {COPY.picture}
          </button>
          <button type="button" className="btn" data-testid="journal" onClick={openJournal}>
            {COPY.journal}
          </button>
          {debug && s.stage === "fly" && !s.travelReady && (
            <button type="button" className="btn btn--quiet debug-skip" data-testid="debug-skip" onClick={() => trip.debugSkip()}>
              {COPY.debugSkip}
            </button>
          )}
        </div>
        <p className="visually-hidden" aria-live="polite">
          {saved > 0 ? `${COPY.pictureSaved} (${saved})` : ""}
        </p>
      </nav>

      {s.travelReady && s.stage === "fly" && (
        <div className="travel" data-testid="travel">
          <p className="travel-hint">{COPY.travelHint[s.landscape]}</p>
          <button
            type="button"
            className="btn btn--primary"
            data-testid="travel-on"
            onClick={() => {
              closeCard.current?.();
              trip.travelOn();
            }}
          >
            {COPY.travelOn}
          </button>
        </div>
      )}
      {s.stage === "travel" && (
        <div className="traveling" data-testid="traveling" aria-live="polite">
          <p>{COPY.traveling(COPY.landscape[nextOf(s.landscape)])}</p>
        </div>
      )}

      {journalOpen && (
        <Dialog title={COPY.journalTitle} onCancel={() => setJournalOpen(false)}>
          <div className="journal-dialog" data-testid="journal-dialog">
            <button type="button" className="btn btn--quiet" data-testid="journal-close" onClick={() => setJournalOpen(false)}>
              {COPY.closeJournal}
            </button>
            <JournalPages pages={journalPagesUpTo(s.landscape)} pictures={flightState.pictures} design={design} />
          </div>
        </Dialog>
      )}
    </main>
  );
}

function nextOf(l: "meadow" | "coast" | "summit") {
  return l === "meadow" ? "coast" : "summit";
}
