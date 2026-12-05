import type { Page, TestInfo } from "@playwright/test";
import { expect } from "@playwright/test";
import type { AnyGameEvent, ResearchConfig } from "@little-worlds/schema";
import baseConfig from "../public/research.config.json" with { type: "json" };
import * as shared from "../../../scripts/e2e/shared.ts";

export { acceptConsent, expectCleanLog, ofType, uniqueStudy } from "../../../scripts/e2e/shared.ts";

const env = shared.e2eEnv("museum");
export const E2E_DATA_DIR = env.dataDir;

/**
 * Opens the game with research.config.json patched to log to the e2e server. Phones are allowed
 * unless the test passes its own `allowedDevices` (the shipped default is desktop only).
 */
export async function openGame(
  page: Page,
  testInfo: TestInfo,
  opts: { mode: "A" | "B" | "C"; pid?: string; study?: string; config?: Partial<ResearchConfig>; debug?: boolean },
): Promise<{ study: string; pid: string }> {
  const study = opts.study ?? shared.uniqueStudy(testInfo);
  const pid = opts.pid ?? `pid_${testInfo.workerIndex}_${Date.now().toString(36)}`;
  await page.route("**/research.config.json", (route) =>
    route.fulfill({ json: { ...baseConfig, logEndpoint: env.endpoint, allowedDevices: ["desktop", "mobile"], ...opts.config } }),
  );
  const q = new URLSearchParams({ mode: opts.mode, pid, study });
  if (opts.debug) q.set("debug", "1");
  await page.goto(`/?${q.toString()}`);
  return { study, pid };
}

export const serverEvents = (study: string): Promise<AnyGameEvent[]> => shared.serverEvents(env.dataDir, study);

export const waitForServerEvent = (study: string, predicate: (e: AnyGameEvent) => boolean, timeout?: number) =>
  shared.waitForServerEvent(env.dataDir, study, predicate, timeout);

/** Rates every artwork. `pick(i)` chooses the value for screen i. */
export async function rateAll(page: Page, pick: (i: number) => number = (i) => (i % 7) + 1): Promise<void> {
  for (let i = 0; i < 24; i++) {
    await expect(page.getByTestId("rating-counter")).toHaveText(`${i + 1} / 24`);
    const btn = page.locator(`.rating-btn[data-value="${pick(i)}"]`);
    await expect(btn).toBeEnabled();
    await btn.click();
  }
}
