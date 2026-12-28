import type { ConsentText } from "@little-worlds/schema";
import { useState } from "react";
import type { FinishState } from "./session.ts";

/**
 * Consent wording comes from each app's public/consent.json (ethics board, TO VERIFY). It must
 * describe the study in general terms only: never mention personality or what behavior is
 * measured (universal guardrail 5).
 */
export function ConsentScreen({
  consent,
  onAccept,
  onDecline,
}: {
  consent: ConsentText;
  /** `optional`: the optional agreement's checkbox (unchecked unless the participant ticks it). */
  onAccept: (choices: { optional: boolean }) => void;
  onDecline: () => void;
}) {
  const [optional, setOptional] = useState(false);
  return (
    <main className="screen screen--paper" data-testid="consent">
      <div className="card prose">
        <h1>{consent.title}</h1>
        {consent.placeholder && <p className="todo-note">[Consent text to be supplied by the ethics board — TO VERIFY]</p>}
        {consent.paragraphs.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
        {consent.optionalConsentLabel && (
          <label className="consent-optional" data-testid="consent-optional">
            <input type="checkbox" checked={optional} onChange={(e) => setOptional(e.target.checked)} />
            <span>{consent.optionalConsentLabel}</span>
          </label>
        )}
        <div className="actions">
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => onAccept({ optional: consent.optionalConsentLabel ? optional : false })}
          >
            {consent.agreeLabel}
          </button>
          <button type="button" className="btn btn--quiet" onClick={onDecline}>
            {consent.declineLabel}
          </button>
        </div>
      </div>
    </main>
  );
}

export function DeclinedScreen() {
  return (
    <main className="screen screen--paper" data-testid="declined">
      <div className="card prose">
        <h1>Thank you</h1>
        <p>You have chosen not to take part. You can close this window now.</p>
      </div>
    </main>
  );
}

/** Thank-you screen; the debrief is shown only once the session has ended and been saved (or failed to). */
export function EndScreen({ state, consent, redirect }: { state: FinishState; consent: ConsentText; redirect: boolean }) {
  return (
    <main className="screen screen--paper" data-testid="end" data-state={state}>
      <div className="card prose center">
        <h1>Thank you!</h1>
        {state === "saving" && <p aria-live="polite">Saving…</p>}
        {state !== "saving" && redirect && <p aria-live="polite">Taking you back…</p>}
        {state !== "saving" && !redirect && <p aria-live="polite">You can close this window now.</p>}
        {state !== "saving" && consent.debrief.map((p, i) => <p key={i}>{p}</p>)}
      </div>
    </main>
  );
}

export function DeviceBlockedScreen() {
  return (
    <main className="screen screen--paper" data-testid="device-blocked">
      <div className="card prose center">
        <h1>Please play on a computer</h1>
        <p>This game is designed for a computer with a mouse or trackpad. Please open this link on a computer.</p>
      </div>
    </main>
  );
}

export function ErrorScreen({ message }: { message: string }) {
  return (
    <main className="screen screen--paper" data-testid="error">
      <div className="card prose">
        <h1>Something went wrong</h1>
        <p>The game could not start. Please try reloading the page.</p>
        <pre className="error-detail">{message}</pre>
      </div>
    </main>
  );
}

export function useFinish() {
  const [state, setState] = useState<FinishState>("saving");
  return { state, setState };
}
