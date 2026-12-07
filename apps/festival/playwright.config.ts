import { defineConfig } from "@playwright/test";
import { DESKTOP, playwrightConfig } from "../../scripts/e2e/shared.ts";

// Lantern Festival e2e: desktop only (research default). Run with `npm run test:e2e -- --app festival`.
export default defineConfig(playwrightConfig("festival", [DESKTOP]));
