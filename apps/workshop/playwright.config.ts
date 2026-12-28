import { defineConfig } from "@playwright/test";
import { DESKTOP, playwrightConfig } from "../../scripts/e2e/shared.ts";

// Little Workshop e2e: desktop only (research default). Run with `npm run test:e2e -- --app workshop`.
export default defineConfig(playwrightConfig("workshop", [DESKTOP]));
