import type { Page, TestInfo } from "@playwright/test";
import type { AnyGameEvent, FestivalConfig } from "@little-worlds/schema";
import baseConfig from "../public/research.config.json" with { type: "json" };
import * as shared from "../../../scripts/e2e/shared.ts";

export { acceptConsent, expectCleanLog, ofType } from "../../../scripts/e2e/shared.ts";

const env = shared.e2eEnv("festival");
/** Where the e2e log server writes `<study>/<date>.ndjson`. */
export const DATA_DIR = env.dataDir;
export const PROFILE_ENDPOINT = env.endpoint.replace(/\/events$/, "/profile");

/** Opens the festival with research.config.json patched to log (and keep profiles) on the e2e server. */
export async function openFestival(
  page: Page,
  testInfo: TestInfo,
  opts: { day?: 1 | 2; config?: Partial<FestivalConfig>; debug?: boolean; study?: string; pid?: string; speed?: number } = {},
): Promise<{ study: string; pid: string }> {
  const study = opts.study ?? shared.uniqueStudy(testInfo);
  const pid = opts.pid ?? `pid_${testInfo.workerIndex}_${Date.now().toString(36)}`;
  await page.route("**/research.config.json", (route) =>
    route.fulfill({ json: { ...baseConfig, logEndpoint: env.endpoint, profileEndpoint: PROFILE_ENDPOINT, ...opts.config } }),
  );
  const q = new URLSearchParams({ pid, study, day: String(opts.day ?? 1) });
  if (opts.debug) q.set("debug", "1");
  if (opts.speed) q.set("speed", String(opts.speed));
  await page.goto(`/?${q.toString()}`);
  return { study, pid };
}

export const waitForServerEvent = (study: string, predicate: (e: AnyGameEvent) => boolean, timeout?: number) =>
  shared.waitForServerEvent(env.dataDir, study, predicate, timeout);

/**
 * Ends day 1's afternoon from the debug control (needs `debug: true`): sunset, release at the
 * square, skip the release (debug), Finish.
 */
export async function endAfternoon(page: Page) {
  await page.getByTestId("end-afternoon").click();
  await page.getByTestId("finale-crowd").click();
  await page.getByTestId("release").waitFor({ timeout: 15_000 });
  await page.getByTestId("end-afternoon").click();
  await page.getByTestId("finish").click();
}
