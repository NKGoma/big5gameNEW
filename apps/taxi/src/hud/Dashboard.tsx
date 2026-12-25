import type { DashItem, RadioStation } from "@little-worlds/schema";
import { useStore } from "zustand";
import { DashFigure } from "../art/DashFigure.tsx";
import type { Radio } from "../audio/radio.ts";
import { RADIO } from "../data.ts";

export const stationLabel = (id: RadioStation) => RADIO.stations.find((s) => s.id === id)!.label;

/**
 * The cab's dashboard: the radio with its seven buttons (PRD §4.2: names only, all alike) and the
 * figure picked at the car lot, which wobbles the same way whichever it is.
 */
export function Dashboard({ radio, item }: { radio: Radio; item: DashItem | null }) {
  const station = useStore(radio.store, (s) => s.station);
  return (
    <div className="dashboard" data-testid="dashboard">
      {item && (
        <div className="dash-spot" data-testid="dash-item">
          <DashFigure item={item} size={92} />
        </div>
      )}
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
