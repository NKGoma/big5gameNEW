import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  acceptConsent,
  buildSailboat,
  drag,
  dragToScene,
  expectCleanLog,
  ofType,
  openWorkshop,
  waitForServerEvent,
} from "./helpers.ts";

async function enterStation(page: Page) {
  await acceptConsent(page);
  await expect(page.getByText("The village festival is in three days.")).toBeVisible();
  await page.getByRole("button", { name: "Begin" }).click();
  await expect(page.getByTestId("station")).toBeVisible();
}

async function testAndLeave(page: Page) {
  await page.getByRole("button", { name: "Launch boat" }).click();
  await expect(page.getByTestId("test-scene")).toBeVisible();
  await page.getByRole("button", { name: "Next project" }).click({ timeout: 12_000 });
}

test("Never tidying: build, test, leave; both snapshots reach the server with everything left out", async ({
  page,
}, testInfo) => {
  const { study } = await openWorkshop(page, testInfo);
  await enterStation(page);
  await buildSailboat(page);
  await testAndLeave(page);
  await expect(page.getByTestId("end")).toBeVisible();

  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  expect(events.every((e) => e.mode === "W")).toBe(true);
  expect(ofType(events, "session_start")[0]!.payload).toMatchObject({ module: "workshop" });
  expect(ofType(events, "step_complete").map((e) => e.payload.step)).toEqual([
    "saw_hull",
    "assemble_hull",
    "attach_mast_sail",
    "paint",
  ]);
  const snaps = ofType(events, "snapshot").map((e) => e.payload);
  expect(snaps.map((p) => p.trigger)).toEqual(["test", "leave"]);
  expect(snaps[1]).toMatchObject({
    stationId: 1,
    requiredToolsStored: 0,
    extraToolsOut: 0,
    tinsOpen: 2,
    scrapsSpawned: 6,
    scrapsRemaining: 6,
    clutterItems: 12,
    toolLocations: { saw: "toy", hammer: "toy", clamp: "toy", brush: "toy", screwdriver: "hook", sanding_block: "hook" },
  });
  expect(snaps[1]!.msSinceTestPressed).toBeGreaterThan(0);
  expect(ofType(events, "station_leave")).toHaveLength(1);
});

test("Tidying everything after the test (drag, close, sweep) gives 4 stored, 0 open, 0 scraps", async ({ page }, testInfo) => {
  const { study } = await openWorkshop(page, testInfo);
  await enterStation(page);
  await buildSailboat(page);
  await page.getByRole("button", { name: "Launch boat" }).click();
  await expect(page.getByRole("button", { name: "Next project" })).toBeVisible({ timeout: 12_000 });

  // every tool lying on the toy can be grabbed directly: one drag each puts it back
  for (const t of ["saw", "hammer", "clamp", "brush"]) {
    await drag(page, `[data-testid="tool-${t}"]`, '[data-testid="pegboard"]', { y: -60 });
  }
  await expect(page.locator('[data-testid^="tool-"]:not([data-at="hook"])')).toHaveCount(0);
  await page.getByTestId("tin-fasteners").click();
  await page.getByTestId("tin-paint").click();
  // one scrap by hand, the others with sweep strokes along the bench
  await drag(page, '[data-testid="scrap"] >> nth=0', '[data-testid="bin"]');
  const scene = (await page.getByTestId("scene").boundingBox())!;
  const at = (x: number, y: number) => [scene.x + (scene.width * x) / 100, scene.y + (scene.height * y) / 100] as const;
  for (const [x0, x1, y] of [
    [9, 30, 58],
    [9, 30, 61.5],
    [57, 77, 58.5],
    [57, 77, 62],
  ] as const) {
    await page.mouse.move(...at(x0, y));
    await page.mouse.down();
    await page.mouse.move(...at(x1, y), { steps: 14 });
    await page.mouse.up();
  }
  await expect(page.getByTestId("scrap")).toHaveCount(0);
  await page.getByRole("button", { name: "Next project" }).click();

  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  const leave = ofType(events, "snapshot").find((e) => e.payload.trigger === "leave")!.payload;
  expect(leave).toMatchObject({ requiredToolsStored: 4, tinsOpen: 0, scrapsRemaining: 0, clutterItems: 0 });
  const clears = ofType(events, "scrap_clear").map((e) => e.payload);
  expect(clears[0]).toMatchObject({ count: 1, method: "drag" });
  expect(clears.slice(1).every((c) => c.method === "sweep")).toBe(true);
  expect(clears.reduce((n, c) => n + c.count, 0)).toBe(6);
});

/** The tool a press at the middle of `tool` would reach (what is on top there). */
async function toolUnderItsMiddle(page: Page, tool: string): Promise<string | null> {
  const b = (await page.getByTestId(`tool-${tool}`).boundingBox())!;
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  // a plain-string script: this tsconfig has no DOM types
  return page.evaluate<string | null>(`document.elementFromPoint(${x}, ${y})?.closest("[data-testid]")?.dataset.testid ?? null`);
}

test("A messy bench never slows building: six tools dropped on one spot, each required tool is picked up on the first try", async ({
  page,
}, testInfo) => {
  const { study } = await openWorkshop(page, testInfo);
  await enterStation(page);
  const tools = ["hammer", "screwdriver", "brush", "clamp", "saw", "sanding_block"];
  for (const t of tools) await dragToScene(page, `[data-testid="tool-${t}"]`, { x: 20, y: 60 });
  for (const t of tools) {
    await expect(page.getByTestId(`tool-${t}`)).toHaveAttribute("data-at", "bench");
    expect(await toolUnderItsMiddle(page, t)).toBe(`tool-${t}`);
  }

  // build with one drag per tool, straight from the pile; each must complete its step at once
  const badge = page.getByTestId("step-badge");
  const use = async (t: string) => {
    expect(await toolUnderItsMiddle(page, t)).toBe(`tool-${t}`);
    await drag(page, `[data-testid="tool-${t}"]`, '[data-testid="toy"]', { y: 60 });
    await expect(page.getByTestId(`tool-${t}`)).not.toHaveAttribute("data-at", "bench");
  };
  await use("saw");
  await expect(page.getByTestId("scrap")).toHaveCount(6);
  // the scraps that sawing put on the bench lie on none of the tools' middles
  for (const t of tools.filter((x) => x !== "saw")) expect(await toolUnderItsMiddle(page, t)).toBe(`tool-${t}`);
  await page.getByTestId("tin-fasteners").click();
  await use("hammer");
  await use("clamp");
  await page.getByTestId("tin-paint").click();
  await use("brush");
  await expect(badge).toHaveCount(0);
  await page.getByTestId("paint-hull-red").click();
  await page.getByTestId("paint-sail-white").click();
  await page.getByRole("button", { name: "Launch boat" }).click();
  await page.getByRole("button", { name: "Next project" }).click({ timeout: 12_000 });

  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  // 6 pickups to make the pile, then exactly one per building step, each of the right tool: no missed grabs
  const pickups = ofType(events, "tool_pickup").map((e) => `${e.payload.toolId}<${e.payload.from}`);
  expect(pickups.slice(6)).toEqual(["saw<bench", "hammer<bench", "clamp<bench", "brush<bench"]);
  expect(ofType(events, "step_complete")).toHaveLength(4);
});

test("Keyboard only: every move through the alphabetical menu", async ({ page }, testInfo) => {
  const { study } = await openWorkshop(page, testInfo);
  await enterStation(page);
  const moveToToy = async (name: string) => {
    await page.getByRole("button", { name }).focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: "Toy" }).press("Enter");
  };
  await moveToToy("Saw");
  await page.getByRole("button", { name: "Nails tin" }).press("Enter");
  await moveToToy("Hammer");
  await moveToToy("Clamp");
  await page.getByRole("button", { name: "Paint tin" }).press("Enter");
  await moveToToy("Paintbrush");
  await page.getByRole("radiogroup", { name: "Hull" }).getByRole("radio", { name: "Blue" }).press("Enter");
  await page.getByRole("radiogroup", { name: "Sail" }).getByRole("radio", { name: "Yellow" }).press("Enter");
  await page.getByRole("button", { name: "Launch boat" }).press("Enter");
  await page.getByRole("button", { name: "Next project" }).press("Enter", { timeout: 12_000 });
  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  expect(ofType(events, "step_complete")).toHaveLength(4);
  expect(ofType(events, "snapshot").map((e) => e.payload.trigger)).toEqual(["test", "leave"]);
});

test("The station has no WCAG A/AA violations", async ({ page }, testInfo) => {
  await openWorkshop(page, testInfo);
  await enterStation(page);
  await drag(page, '[data-testid="tool-saw"]', '[data-testid="toy"]', { y: 60 });
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
});
