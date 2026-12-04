import { useState } from "react";
import { completionUrl } from "../config/loadConfig.ts";
import type { MeasurementSession } from "../measurement/session.ts";
import { useApp } from "../config/AppContext.tsx";

/**
 * Consent text is a placeholder until the ethics board approves the final wording
 * (OPEN_QUESTIONS #6). It must describe the study in general terms only: never mention
 * personality or what behavior is measured (guardrail 8).
 */
export function ConsentScreen({ onAccept, onDecline }: { onAccept: () => void; onDecline: () => void }) {
  return (
    <main className="screen screen--paper" data-testid="consent">
      <div className="card prose">
        <h1>Before you begin</h1>
        <p className="todo-note">[Consent text to be supplied by the ethics board — TO VERIFY]</p>
        <p>
          This is a short study in which you play a small game in your web browser. The game records how you interact with it (for
          example which buttons you press and when). No name or contact details are collected.
        </p>
        <p>Taking part is voluntary. You can stop at any time by closing this window.</p>
        <div className="actions">
          <button type="button" className="btn btn--primary" onClick={onAccept}>
            I agree, start
          </button>
          <button type="button" className="btn btn--quiet" onClick={onDecline}>
            No, thanks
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

const INTRO_TEXT = {
  A: ["You will see 24 paintings, one at a time.", "For each one, choose how much you like it."],
  B: [
    "Your museum is empty. Twenty-four artworks have arrived.",
    "Unpack the crates one at a time and choose how much you like each painting.",
  ],
  C: ["Your museum is empty. Twenty-four artworks have arrived."],
} as const;

export function IntroScreen({ onBegin }: { onBegin: () => void }) {
  const { config } = useApp();
  const lines = INTRO_TEXT[config.mode];
  const museum = config.mode !== "A";
  return (
    <main className={`screen ${museum ? "screen--museum-intro" : "screen--neutral"}`} data-testid="intro">
      <div className={`intro ${museum ? "intro--museum" : ""}`}>
        {lines.map((l) => (
          <p key={l} className="intro-line">
            {l}
          </p>
        ))}
        <button type="button" className="btn btn--primary btn--large" onClick={onBegin} autoFocus>
          {museum ? "Step inside" : "Begin"}
        </button>
      </div>
    </main>
  );
}

export type FinishState = "saving" | "saved" | "unsaved";

/** Logs session_end, flushes the queue, then redirects (if configured). */
export async function finishSession(session: MeasurementSession, onState: (s: FinishState) => void): Promise<void> {
  session.enterPhase("end");
  onState("saving");
  let ok: boolean;
  try {
    ok = await session.finish();
  } catch {
    ok = false;
  }
  onState(ok ? "saved" : "unsaved");
  const template = session.config.completionRedirectUrl.trim();
  if (template) {
    const url = completionUrl(template, {
      pid: session.participantId,
      study: session.config.studyId,
      session: session.sessionId,
    });
    window.setTimeout(() => window.location.assign(url), 1200);
  }
}

export function EndScreen({ state }: { state: FinishState }) {
  const { config } = useApp();
  const redirect = config.completionRedirectUrl.trim() !== "";
  return (
    <main className="screen screen--paper" data-testid="end" data-state={state}>
      <div className="card prose center">
        <h1>Thank you!</h1>
        {state === "saving" && <p aria-live="polite">Saving…</p>}
        {state !== "saving" && redirect && <p aria-live="polite">Taking you back…</p>}
        {state !== "saving" && !redirect && <p aria-live="polite">You can close this window now.</p>}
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
