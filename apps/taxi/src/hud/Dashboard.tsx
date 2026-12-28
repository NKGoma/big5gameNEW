import type { DashItem, RadioStation } from "@little-worlds/schema";
import { useStore } from "zustand";
import { DashFigure } from "../art/DashFigure.tsx";
import type { Radio } from "../audio/radio.ts";
import { COPY } from "../copy.ts";
import { RADIO } from "../data.ts";
import type { Game } from "../game.ts";
import { RobinKeys, RobinPhone } from "../robin/Phone.tsx";

export const stationLabel = (id: RadioStation) => RADIO.stations.find((s) => s.id === id)!.label;

/** The other drivers, on top of the radio (v2 PRD §9). While it is on, what they say is written here too. */
export function ChannelButton({ game }: { game: Game }) {
  const { on, line } = useStore(game.moments.channel.store);
  return (
    <div className="channel" data-testid="channel" data-on={on}>
      {on && (
        <p className="channel-line" data-testid="channel-line">
          {line && (
            <>
              <b>{line.who}</b> {line.text}
            </>
          )}
        </p>
      )}
      <button
        type="button"
        aria-pressed={on}
        onClick={(e) => {
          game.moments.channel.toggle("click");
          if (e.detail > 0) e.currentTarget.blur();
        }}
      >
        <kbd>C</kbd> {COPY.channel}
        <span>{on ? COPY.channelOn : COPY.channelOff}</span>
      </button>
    </div>
  );
}

/** Speed and fuel, with the lamp that comes on at the last drop-off if nobody ever refueled. */
export function Gauges({ game }: { game: Game }) {
  const kmh = useStore(game.moments.rules.store, (s) => s.kmh);
  const { level, warning } = useStore(game.moments.fuel.store);
  return (
    <div className="gauges" data-testid="gauges" data-level={level.toFixed(2)} data-warning={warning}>
      <div className="gauge-speed">
        <b>{kmh}</b> {COPY.speed}
      </div>
      <div
        className="gauge-fuel"
        role="meter"
        aria-label={COPY.fuel}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(level * 100)}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path
            d="M4 21 V4 q0 -2 2 -2 h6 q2 0 2 2 V21 z M6.5 5 v5 h5 V5 z M15 11 q3 0 3 3 v3 q0 1.5 1.4 1.5 T20.800 17 V9 L18 6"
            fill={warning ? "#ffb14a" : "#f3e6cd"}
            fillRule="evenodd"
            stroke={warning ? "#ffb14a" : "#f3e6cd"}
            strokeWidth="1"
          />
        </svg>
        <span className="gauge-bar">
          <i style={{ width: `${Math.round(level * 100)}%` }} />
        </span>
      </div>
    </div>
  );
}

/**
 * The cab's dashboard: the radio with its seven buttons (PRD §4.2: names only, all alike) and the
 * figure picked at the car lot, which wobbles the same way whichever it is.
 */
export function Dashboard({ radio, item, game }: { radio: Radio; item: DashItem | null; game?: Game }) {
  const station = useStore(radio.store, (s) => s.station);
  return (
    <div className="dashboard" data-testid="dashboard">
      {item && (
        <div className="dash-spot" data-testid="dash-item">
          <DashFigure item={item} size={92} />
        </div>
      )}
      {game && <RobinPhone game={game} />}
      {game && <RobinKeys game={game} />}
      {game && <Gauges game={game} />}
      {game && <ChannelButton game={game} />}
      <div className="radio" role="group" aria-label="Radio" data-testid="radio" data-station={station}>
        <div className="radio-display" aria-live="polite">
          <span>{stationLabel(station)}</span>
        </div>
        <div className="radio-keys">
          {radio.stations.map((s, i) => (
            <button
              key={s}
              type="button"
              aria-pressed={s === station}
              data-testid={`radio-${s}`}
              onClick={(e) => {
                radio.tune(s, "click");
                if (e.detail > 0) e.currentTarget.blur(); // a mouse click gives the arrow keys back
              }}
            >
              <kbd>{i + 1}</kbd>
              {stationLabel(s)}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
