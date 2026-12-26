import { defineConfig } from "@playwright/test";
import { DESKTOP, MOBILE, playwrightConfig } from "../../scripts/e2e/shared.ts";

// Tiny Museum e2e: desktop Chromium and Pixel 7 emulation. Run with `npm run test:e2e -- --app museum`.
export default defineConfig(playwrightConfig("museum", [DESKTOP, MOBILE]));
