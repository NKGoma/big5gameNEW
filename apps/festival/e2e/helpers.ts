import type { Page, TestInfo } from "@playwright/test";
import type { AnyGameEvent, FestivalConfig } from "@little-worlds/schema";
import baseConfig from "../public/research.config.json" with { type: "json" };
import * as shared from "../../../scripts/e2e/shared.ts";

export { acceptConsent, expectCleanLog, ofType } from "../../../scripts/e2e/shared.ts";

const env = shared.e2eEnv("festival");
/** Where the e2e log server writes `<study>/<date>.ndjson`. */
export const DATA_DIR = env.dataDir;

/** Opens Lantern Night with research.config.json patched to log on the e2e server. */
export async function openFestival(
  page: Page,
  testInfo: TestInfo,
  opts: { config?: Partial<FestivalConfig>; debug?: boolean; study?: string; pid?: string; speed?: number } = {},
): Promise<{ study: string; pid: string }> {
  const study = opts.study ?? shared.uniqueStudy(testInfo);
  const pid = opts.pid ?? `pid_${testInfo.workerIndex}_${Date.now().toString(36)}`;
  await page.route("**/research.config.json", (route) =>
    route.fulfill({ json: { ...baseConfig, logEndpoint: env.endpoint, ...opts.config } }),
  );
  const q = new URLSearchParams({ pid, study });
  if (opts.debug) q.set("debug", "1");
  if (opts.speed) q.set("speed", String(opts.speed));
  await page.goto(`/?${q.toString()}`);
  return { study, pid };
}

export const waitForServerEvent = (study: string, predicate: (e: AnyGameEvent) => boolean, timeout?: number) =>
  shared.waitForServerEvent(env.dataDir, study, predicate, timeout);

/** Consent, the intro line, the boat customization: phase A begins at the square. */
export async function startMaking(page: Page) {
  await shared.acceptConsent(page);
  await page.getByRole("button", { name: "Begin" }).click();
  await page.getByTestId("ready").click();
  await page.getByTestId("map").waitFor();
}

/**
 * Debug builds: rings the treasurer's bell now (phase A ends), waits for the boat to reach the
 * treasurer's boat and for the token disclosure.
 */
export async function endMaking(page: Page) {
  await page
    .getByTestId("end-making")
    .click({ timeout: shared.ciTimeout(2_000, 3) })
    .catch(() => {}); // already rung
  await page.getByTestId("disclosure").waitFor({ timeout: shared.ciTimeout(20_000, 3) });
}

/** Debug builds: from the start to the first manifest (phase A ended by the debug control). */
export async function toTreasurer(page: Page) {
  await startMaking(page);
  await endMaking(page);
  await page.getByTestId("disclosure-continue").click();
}
