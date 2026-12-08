import { defineConfig } from "@playwright/test";
import { DESKTOP, playwrightConfig } from "../../scripts/e2e/shared.ts";

// Wind Traveller e2e: desktop only (research default). Run with `npm run test:e2e -- --app kite`.
export default defineConfig(playwrightConfig("kite", [DESKTOP]));
