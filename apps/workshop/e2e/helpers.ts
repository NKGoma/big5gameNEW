import type { Page, TestInfo } from "@playwright/test";
import type { AnyGameEvent, WorkshopConfig } from "@little-worlds/schema";
import baseConfig from "../public/research.config.json" with { type: "json" };
import * as shared from "../../../scripts/e2e/shared.ts";

export { acceptConsent, expectCleanLog, ofType } from "../../../scripts/e2e/shared.ts";

const env = shared.e2eEnv("workshop");

/** Opens the workshop with research.config.json patched to log to the e2e server. */
export async function openWorkshop(
  page: Page,
  testInfo: TestInfo,
  opts: { config?: Partial<WorkshopConfig>; debug?: boolean } = {},
): Promise<{ study: string; pid: string }> {
  const study = shared.uniqueStudy(testInfo);
  const pid = `pid_${testInfo.workerIndex}_${Date.now().toString(36)}`;
  await page.route("**/research.config.json", (route) =>
    route.fulfill({ json: { ...baseConfig, logEndpoint: env.endpoint, ...opts.config } }),
  );
  const q = new URLSearchParams({ pid, study });
  if (opts.debug) q.set("debug", "1");
  await page.goto(`/?${q.toString()}`);
  return { study, pid };
}

export const waitForServerEvent = (study: string, predicate: (e: AnyGameEvent) => boolean, timeout?: number) =>
  shared.waitForServerEvent(env.dataDir, study, predicate, timeout);

/** Drags with the mouse from the center of one element to a point inside another (offset from its center). */
export async function drag(page: Page, from: string, to: string, offset: { x?: number; y?: number } = {}): Promise<void> {
  const a = await page.locator(from).boundingBox();
  const b = await page.locator(to).boundingBox();
  if (!a || !b) throw new Error(`no box for ${from} or ${to}`);
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 8, a.y + a.height / 2 + 8, { steps: 3 });
  await page.mouse.move(b.x + b.width / 2 + (offset.x ?? 0), b.y + b.height / 2 + (offset.y ?? 0), { steps: 12 });
  await page.mouse.up();
  // dnd-kit swallows clicks for 50 ms after a drag ends; no human clicks that fast
  await page.waitForTimeout(120);
}

/** Drags with the mouse from the center of an element to a point of the scene, in scene percent. */
export async function dragToScene(page: Page, from: string, to: { x: number; y: number }): Promise<void> {
  const a = await page.locator(from).boundingBox();
  const scene = await page.getByTestId("scene").boundingBox();
  if (!a || !scene) throw new Error(`no box for ${from} or the scene`);
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 8, a.y + a.height / 2 + 8, { steps: 3 });
  await page.mouse.move(scene.x + (scene.width * to.x) / 100, scene.y + (scene.height * to.y) / 100, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(120);
}

/** Builds the sailboat by dragging each tool onto the toy and choosing two colors. */
export async function buildSailboat(page: Page): Promise<void> {
  const toy = '[data-testid="toy"]';
  await drag(page, '[data-testid="tool-saw"]', toy, { y: 60 });
  await page.getByTestId("tin-fasteners").click();
  await drag(page, '[data-testid="tool-hammer"]', toy, { x: -40, y: 60 });
  await drag(page, '[data-testid="tool-clamp"]', toy, { x: 40, y: 60 });
  await page.getByTestId("tin-paint").click();
  await drag(page, '[data-testid="tool-brush"]', toy, { y: 70 });
  await page.getByTestId("paint-hull-red").click();
  await page.getByTestId("paint-sail-white").click();
}
