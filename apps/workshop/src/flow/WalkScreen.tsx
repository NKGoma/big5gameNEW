import { StationScene } from "../stations/StationScreen.tsx";
import type { StationStore } from "../stations/store.ts";

/** The walk to the next station (PRD §4: "a short pan"); much shorter with reduced motion. */
export const WALK_MS = 2400;
export const WALK_REDUCED_MS = 400;

/**
 * One long workshop room: the station just left (as the player left it) and the next one (clean,
 * PRD §4) side by side, panning from one to the other. Both are frozen: the earlier station can
 * be seen but not returned to. Nothing is said or highlighted.
 */
export function WalkScreen({ from, to }: { from: StationStore; to: StationStore }) {
  return (
    <main className="workshop" data-testid="walk" aria-label="Walking to the next workbench">
      <header className="workshop-bar">
        <span className="workshop-bar-spacer" />
      </header>
      <div className="room">
        <div className="room-strip" style={{ animationDuration: `${WALK_MS}ms` }}>
          <div className="room-panel">
            <StationScene store={from} frozen />
          </div>
          <div className="room-panel">
            <StationScene store={to} frozen />
          </div>
        </div>
      </div>
    </main>
  );
}
