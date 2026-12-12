import { defineConfig } from "@playwright/test";
import { DESKTOP, playwrightConfig } from "../../scripts/e2e/shared.ts";

// Lantern Festival e2e: desktop only (research default). Run with `npm run test:e2e -- --app festival`.
// One worker on CI, and 3× the default timeouts: the map renders with WebGL and the runner has no GPU.
export default defineConfig(playwrightConfig("festival", [DESKTOP], { ciWorkers: 1, ciSlowdown: 3 }));
