import type { RadioFile, RadioStation } from "@little-worlds/schema";
import type { Logger } from "@little-worlds/measurement";
import { createStore } from "zustand/vanilla";

export interface RadioState {
  station: RadioStation;
  /** The cab's radio can be heard: not before the shift and not in the diner. */
  onAir: boolean;
}

/** Where a station's program is after `seconds` on the air: the stations keep playing while nobody listens. */
export function programAt(
  tracks: readonly { file: string; seconds: number }[],
  seconds: number,
): { file: string; at: number; index: number } | null {
  const total = tracks.reduce((n, t) => n + t.seconds, 0);
  if (total <= 0) return null;
  let s = seconds % total;
  for (const [index, t] of tracks.entries()) {
    if (s < t.seconds) return { file: t.file, at: s, index };
    s -= t.seconds;
  }
  return { file: tracks[0]!.file, at: 0, index: 0 };
}

/** The cab's radio (PRD §4.2): starts on the counterbalanced station; every change is logged with its source. */
export function createRadio(deps: { logger: Pick<Logger, "log">; stations: readonly RadioStation[]; start: RadioStation }) {
  const store = createStore<RadioState>()(() => ({ station: deps.start, onAir: false }));
  let started = false;
  const air = (on: boolean) => {
    if (store.getState().onAir === on) return;
    store.setState({ onAir: on });
    deps.logger.log("radio_air", { on, station: store.getState().station });
  };
  return {
    store,
    stations: deps.stations,
    /** The shift starts: the radio is already on. */
    start() {
      if (started) return;
      started = true;
      deps.logger.log("radio_start", { station: store.getState().station });
      air(true);
    },
    /** In and out of the cab at the diner. */
    air,
    tune(to: RadioStation, source: "key" | "click") {
      const { station, onAir } = store.getState();
      if (!onAir || to === station || !deps.stations.includes(to)) return;
      store.setState({ station: to });
      deps.logger.log("radio_change", { from: station, to, source });
    },
  };
}
export type Radio = ReturnType<typeof createRadio>;
export type StationTracks = RadioFile["stations"][number]["tracks"];
