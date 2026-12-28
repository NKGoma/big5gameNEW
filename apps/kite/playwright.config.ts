import { defineConfig } from "@playwright/test";
import { DESKTOP, playwrightConfig } from "../../scripts/e2e/shared.ts";

// Wind Traveller e2e: desktop only (research default). Run with `npm run test:e2e -- --app kite`.
// One worker on CI, and 2× the default timeouts: the scene renders with WebGL and the runner has no GPU.
export default defineConfig(playwrightConfig("kite", [DESKTOP], { ciWorkers: 1, ciSlowdown: 2 }));
