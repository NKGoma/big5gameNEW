import { ConsentScreen as KitConsentScreen, EndScreen as KitEndScreen, type FinishState } from "@little-worlds/ui-kit";
import { useApp } from "../config/AppContext.tsx";

export {
  DeclinedScreen,
  DeviceBlockedScreen,
  ErrorScreen,
  finishSession,
  useFinish,
  type FinishState,
} from "@little-worlds/ui-kit";

/** The shared consent screen (@little-worlds/ui-kit) with the museum's consent.json wording. */
export function ConsentScreen({ onAccept, onDecline }: { onAccept: () => void; onDecline: () => void }) {
  const { consent } = useApp();
  return <KitConsentScreen consent={consent} onAccept={onAccept} onDecline={onDecline} />;
}

/** The shared thank-you / debrief screen with the museum's wording and redirect setting. */
export function EndScreen({ state }: { state: FinishState }) {
  const { config, consent } = useApp();
  return <KitEndScreen state={state} consent={consent} redirect={config.completionRedirectUrl.trim() !== ""} />;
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
