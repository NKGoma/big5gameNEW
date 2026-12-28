import { expect, type Page, type TestInfo } from "@playwright/test";
import { TOOL_IDS, type AnyGameEvent, type StationId, type WorkshopConfig } from "@little-worlds/schema";
import { projectForStation } from "../src/projects/projects.ts";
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

/**
 * Drags a tool the way a person does (playtest finding): grabs it by its handle, not its middle,
 * carries it on a curved path in real time, and lets go once the tool's working part (the middle
 * of the held tool) is over the target point, so the pointer itself can be beside the target.
 * Returns where the pointer was when it let go.
 */
export async function dragLikeAPerson(
  page: Page,
  tool: string,
  target: { x: number; y: number },
): Promise<{ x: number; y: number }> {
  const t = await page.getByTestId(`tool-${tool}`).boundingBox();
  if (!t) throw new Error(`no box for tool ${tool}`);
  const grab = { x: t.x + t.width / 2, y: t.y + t.height * 0.15 }; // the handle end
  await page.mouse.move(grab.x, grab.y);
  await page.waitForTimeout(150);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(grab.x + i * 2, grab.y + i * 3);
    await page.waitForTimeout(16);
  }
  const held = await page.locator(".ghost").boundingBox();
  if (!held) throw new Error("no held tool");
  const from = { x: grab.x + 16, y: grab.y + 24 };
  // the pointer's offset from the middle of the held tool stays the same while it is carried
  const end = { x: target.x - (held.x + held.width / 2 - from.x), y: target.y - (held.y + held.height / 2 - from.y) };
  for (let i = 1; i <= 30; i++) {
    const e = i / 30;
    await page.mouse.move(from.x + (end.x - from.x) * e, from.y + (end.y - from.y) * e - Math.sin(e * Math.PI) * 30);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(350); // a short look before letting go
  await page.mouse.up();
  await page.waitForTimeout(300);
  return end;
}

/** The middle of an element's box (for dragLikeAPerson). */
export async function middleOf(page: Page, selector: string): Promise<{ x: number; y: number }> {
  const b = await page.locator(selector).boundingBox();
  if (!b) throw new Error(`no box for ${selector}`);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/** Where on the toy each step's tool is dropped (all inside the toy's drop area). */
const DROP_OFFSETS = [{ y: 60 }, { x: -40, y: 60 }, { x: 40, y: 60 }, { y: 70 }] as const;

/**
 * Builds station `id`'s toy from its project data: opens each tin just before the first step
 * that needs it, drags each step's tool onto the toy, then paints the parts (part i gets color i).
 */
export async function buildStation(page: Page, id: StationId): Promise<void> {
  await expect(page.getByTestId("station")).toHaveAttribute("data-station", String(id));
  const project = projectForStation(id);
  const opened = new Set<string>();
  for (const [i, step] of project.steps.entries()) {
    if (step.tin && !opened.has(step.tin)) {
      await page.getByTestId(`tin-${step.tin}`).click();
      opened.add(step.tin);
    }
    await drag(page, `[data-testid="tool-${step.tool}"]`, '[data-testid="toy"]', DROP_OFFSETS[i]);
  }
  await expect(page.getByTestId("step-badge")).toHaveCount(0);
  for (const [i, part] of project.paintParts.entries()) {
    await page.getByTestId(`paint-${part.id}-${project.colors[i]!.id}`).click();
  }
}

/** Presses Test and waits until the next button appears (the test animation has played). */
export async function runTest(page: Page, id: StationId): Promise<void> {
  await page.getByRole("button", { name: projectForStation(id).testLabel }).click();
  await expect(page.getByTestId("test-scene")).toBeVisible();
  await expect(page.getByTestId("next-project")).toBeVisible({ timeout: 12_000 });
}

/** Presses the next button; from stations 1–2, waits through the walk until the next station is there. */
export async function leaveStation(page: Page, id: StationId): Promise<void> {
  await page.getByTestId("next-project").click();
  if (id < 3) {
    await expect(page.getByTestId("walk")).toBeVisible();
    await expect(page.getByTestId("station")).toHaveAttribute("data-station", String(id + 1), { timeout: 8000 });
    await expect(page.getByTestId("walk")).toHaveCount(0);
  } else {
    await expect(page.getByTestId("festival")).toBeVisible();
  }
}

/** Puts every tool back on its hook, closes the open tins and drags each scrap into the bin. */
export async function tidyByDragging(page: Page): Promise<void> {
  for (const t of TOOL_IDS) {
    const tool = page.getByTestId(`tool-${t}`);
    if ((await tool.getAttribute("data-at")) !== "hook")
      await drag(page, `[data-testid="tool-${t}"]`, '[data-testid="pegboard"]', { y: -60 });
  }
  await expect(page.locator('[data-testid^="tool-"]:not([data-at="hook"])')).toHaveCount(0);
  for (const tin of ["fasteners", "paint"]) {
    const button = page.getByTestId(`tin-${tin}`);
    if ((await button.getAttribute("aria-pressed")) === "true") await button.click();
  }
  for (let n = await page.getByTestId("scrap").count(); n > 0; n--) {
    await drag(page, '[data-testid="scrap"] >> nth=0', '[data-testid="bin"]');
    await expect(page.getByTestId("scrap")).toHaveCount(n - 1);
  }
}

/** research.config.json `modules` with every module off (PRD §15: "all modules off"). */
export const MODULES_OFF = { modules: { commitments: false, sanding: false, trainSet: false, planningAids: false } };

/** Answers the villager's request that is open now (and checks which one it is). */
export async function answerOffer(page: Page, request: string, accept: boolean): Promise<void> {
  const offer = page.getByTestId("offer");
  await expect(offer).toHaveAttribute("data-request", request);
  await page.getByTestId(accept ? "offer-accept" : "offer-decline").click();
  await expect(offer).toHaveCount(0);
}

/** Makes an accepted item on the request shelf: the saw, then the hammer, each dragged onto it. */
export async function makeItem(page: Page, id: string): Promise<void> {
  const item = page.getByTestId(`item-${id}`);
  for (const [i, tool] of ["saw", "hammer"].entries()) {
    await expect(item).toHaveAttribute("data-stage", String(i));
    await drag(page, `[data-testid="tool-${tool}"]`, `[data-testid="item-${id}"]`);
  }
  await expect(item).toHaveAttribute("data-stage", "2");
}
