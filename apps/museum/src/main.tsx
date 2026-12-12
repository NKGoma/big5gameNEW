import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { bootSession } from "./bootstrap.ts";
import { makeAppData } from "./config/AppContext.tsx";
import { ConfigError, ErrorScreen, fetchJson } from "@little-worlds/ui-kit";
import { parseConsent, parseManifest, resolveConfig } from "./config/loadConfig.ts";
import "@little-worlds/ui-kit/ui-kit.css";
import "./styles.css";

// No <StrictMode>: it double-invokes effects in development, which would make the event log of
// a dev session differ from production.
async function main(): Promise<void> {
  const root = createRoot(document.getElementById("root")!);
  const base = import.meta.env.BASE_URL;
  try {
    const [rawConfig, rawManifest, rawConsent] = await Promise.all([
      fetchJson(`${base}research.config.json`),
      fetchJson(`${base}artworks/manifest.json`),
      fetchJson(`${base}consent.json`),
    ]);
    const debugAllowed = import.meta.env.DEV || import.meta.env.VITE_ALLOW_DEBUG === "true";
    const { config, participantId, debug } = resolveConfig(rawConfig, new URLSearchParams(window.location.search), debugAllowed);
    const manifest = parseManifest(rawManifest);
    const consent = parseConsent(rawConsent, config);
    const { session, initialStep } = bootSession({
      config,
      participantId,
      manifest,
      appVersion: __APP_VERSION__,
      validation: import.meta.env.DEV ? "throw" : "warn",
    });
    const data = makeAppData({ config, manifest, session, debug, base, consent });
    root.render(<App data={data} initialStep={initialStep} />);
  } catch (err) {
    const message = err instanceof ConfigError ? err.message : String(err);
    console.error(err);
    root.render(<ErrorScreen message={message} />);
  }
}

void main();
