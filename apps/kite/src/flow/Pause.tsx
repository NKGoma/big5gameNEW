import { Dialog } from "@little-worlds/ui-kit";
import { COPY } from "../copy.ts";

/** Always visible (wind traveller PRD §12.6): pausing stops the active-time clock and every event. */
export function PauseButton({ onPause }: { onPause: () => void }) {
  return (
    <button type="button" className="btn pause-button" data-testid="pause" onClick={onPause}>
      <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
        <rect x="4" y="3" width="4" height="14" rx="1.5" fill="currentColor" />
        <rect x="12" y="3" width="4" height="14" rx="1.5" fill="currentColor" />
      </svg>
      {COPY.pause}
    </button>
  );
}

/** The pause menu: Resume, or Stop here (a normal end, base payment unchanged). */
export function PauseMenu({ onResume, onStop }: { onResume: () => void; onStop: () => void }) {
  return (
    <Dialog title={COPY.paused} onCancel={onResume}>
      <div className="pause-menu" data-testid="pause-menu">
        <button type="button" className="btn btn--primary" data-testid="resume" onClick={onResume}>
          {COPY.resume}
        </button>
        <button type="button" className="btn btn--quiet" data-testid="stop" onClick={onStop}>
          {COPY.stop}
        </button>
        <p className="pause-hint">{COPY.stopHint}</p>
      </div>
    </Dialog>
  );
}
