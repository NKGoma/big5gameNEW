import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { useStore } from "zustand";
import { COPY } from "../copy.ts";
import { text } from "../data.ts";
import type { Weather } from "../weather/engine.ts";
import { fillWonder } from "../camera/targeting.ts";

/**
 * The weather station (wind traveller PRD §5.4): a small vane in the same corner, the same size and
 * look all session. It opens a card with one line about the current conditions; the line changes
 * only at scripted moments, so opening again shows the same words. Opening costs nothing and pauses
 * nothing: the card is not modal and the kite keeps flying. Logged here, in the click handlers.
 */
export function WeatherVane({
  weather,
  log,
  now,
  onOpenChange,
  closeRef,
}: {
  weather: Weather;
  log: (type: "weather_card_open" | "weather_card_close", payload: Record<string, unknown>) => void;
  now: () => number;
  onOpenChange?: (open: boolean) => void;
  /** Set to a function that closes the card (logged) if it is open: used before leaving the landscape. */
  closeRef?: MutableRefObject<(() => void) | null>;
}) {
  const card = useStore(weather.store, (s) => s.card);
  const target = useStore(weather.store, (s) => s.target);
  const [open, setOpen] = useState(false);
  const openedAt = useRef(0);
  const button = useRef<HTMLButtonElement>(null);

  const show = () => {
    openedAt.current = now();
    log("weather_card_open", { textId: card });
    setOpen(true);
    onOpenChange?.(true);
  };
  const hide = (refocus = true) => {
    log("weather_card_close", { textId: weather.store.getState().card, openMs: Math.round(now() - openedAt.current) });
    setOpen(false);
    onOpenChange?.(false);
    if (refocus) button.current?.focus();
  };
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    if (!closeRef) return;
    closeRef.current = () => {
      if (openRef.current) hide(false);
    };
    return () => {
      closeRef.current = null;
    };
  });

  return (
    <div className="vane">
      <button
        ref={button}
        type="button"
        className="vane-button"
        aria-label={COPY.weather}
        aria-expanded={open}
        aria-controls="weather-card"
        data-testid="weather-vane"
        onClick={() => (open ? hide() : show())}
      >
        <svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true">
          <line x1="20" y1="10" x2="20" y2="36" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <path d="M8 12 L28 12 L33 9 L33 15 L28 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
          <path d="M8 12 L4 8 M8 12 L4 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <circle cx="20" cy="12" r="2.2" fill="currentColor" />
          <path d="M14 36 h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <div
          id="weather-card"
          className="weather-card"
          role="region"
          aria-label={COPY.weatherTitle}
          data-testid="weather-card"
          data-text-id={card}
          onKeyDown={(e) => {
            if (e.key === "Escape") hide();
          }}
        >
          <h2 className="weather-card-title">{COPY.weatherTitle}</h2>
          <p className="weather-card-line">{fillWonder(text(card), target)}</p>
          <button type="button" className="btn btn--quiet" data-testid="weather-close" onClick={() => hide()} autoFocus>
            {COPY.close}
          </button>
        </div>
      )}
    </div>
  );
}
