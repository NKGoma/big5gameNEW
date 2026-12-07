import { ConfigError, ErrorScreen, fetchJson, parseConsent } from "@little-worlds/ui-kit";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { bootSession } from "./bootstrap.ts";
import { resolveConfig, withHashSwitches } from "./config/loadConfig.ts";
import { loadProfile } from "./config/profile.ts";
import "@little-worlds/ui-kit/ui-kit.css";
import "./styles.css";

// No <StrictMode>: it double-invokes effects in development, which would make the event log of
// a dev session differ from production.
async function main(): Promise<void> {
  const root = createRoot(document.getElementById("root")!);
  const base = import.meta.env.BASE_URL;
  try {
    const [rawConfig, rawConsent] = await Promise.all([
      fetchJson(`${base}research.config.json`),
      fetchJson(`${base}consent.json`),
    ]);
    const debugAllowed = import.meta.env.DEV || import.meta.env.VITE_ALLOW_DEBUG === "true";
    const search = withHashSwitches(new URLSearchParams(window.location.search), window.location.hash, debugAllowed);
    // a new hash is a new playtest: start again with its switches (debug-capable builds only)
    if (debugAllowed) window.addEventListener("hashchange", () => window.location.reload());
    const { config, participantId, debug } = resolveConfig(rawConfig, search, debugAllowed);
    const consent = parseConsent(rawConsent, config.consentVersion);
    // day 2 sails the boat designed on day 1 (cosmetic only; PRD §4.1); anything else: the default
    const savedBoat = config.day === 2 && participantId ? await loadProfile(config, participantId) : null;
    const { session, initialStep } = bootSession({
      config,
      participantId,
      appVersion: __APP_VERSION__,
      validation: import.meta.env.DEV ? "throw" : "warn",
    });
    root.render(<App data={{ config, session, consent, debug, savedBoat }} initialStep={initialStep} />);
  } catch (err) {
    const message = err instanceof ConfigError ? err.message : String(err);
    console.error(err);
    root.render(<ErrorScreen message={message} />);
  }
}

void main();
