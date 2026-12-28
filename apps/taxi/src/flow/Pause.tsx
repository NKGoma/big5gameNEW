import { Dialog } from "@little-worlds/ui-kit";
import { COPY } from "../copy.ts";

/** On every screen after the consent (v2 PRD §1.8): everything stands still while the menu is open. */
export function PauseButton({ onPause }: { onPause: () => void }) {
  return (
    <button type="button" className="pause-button" data-testid="pause" onClick={onPause}>
      <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
        <rect x="4" y="3" width="4" height="14" rx="1.5" fill="currentColor" />
        <rect x="12" y="3" width="4" height="14" rx="1.5" fill="currentColor" />
      </svg>
      {COPY.pause}
    </button>
  );
}

/** Go on, or stop here: a normal end, with the tokens so far. */
export function PauseMenu({ onResume, onStop }: { onResume: () => void; onStop: () => void }) {
  return (
    <Dialog title={COPY.paused} onCancel={onResume}>
      <div className="pause-menu" data-testid="pause-menu">
        <button type="button" className="btn btn--primary btn--large" data-testid="resume" onClick={onResume}>
          {COPY.resume}
        </button>
        <button type="button" className="btn btn--quiet" data-testid="stop" onClick={onStop}>
          {COPY.stop}
        </button>
        <p>{COPY.stopHint}</p>
      </div>
    </Dialog>
  );
}
