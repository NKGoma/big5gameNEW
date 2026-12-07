import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { acceptConsent, endAfternoon, expectCleanLog, ofType, openFestival, waitForServerEvent } from "./helpers.ts";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function toCustomize(page: Page) {
  await acceptConsent(page);
  await page.getByRole("button", { name: "Begin" }).click();
  await expect(page.getByTestId("ready")).toBeVisible();
}

test("F1: customize the boat, then sail by click, by keyboard and by tapping the water", async ({ page }, testInfo) => {
  const { study } = await openFestival(page, testInfo, { day: 1, debug: true });
  await toCustomize(page);
  await page.getByTestId("boat-coral").click();
  await page.getByTestId("lantern-mint").click();
  await page.getByTestId("sail-twin").click();
  await page.getByTestId("ready").click();

  const map = page.getByTestId("map");
  await expect(map).toHaveAttribute("data-docked", "square");
  await expect(page.getByTestId("pixi-stage").locator("canvas")).toBeVisible();

  // pointer: a click on a dock sails there; the scene opens on arrival
  await page.getByTestId("dock-lanterns").click();
  await expect(map).toHaveAttribute("data-sailing", "lanterns");
  await expect(page.getByTestId("scene-lanterns")).toBeVisible({ timeout: 10_000 });
  await expect(map).toHaveAttribute("data-docked", "lanterns");
  await page.getByRole("button", { name: "Back to the boat" }).click();

  // keyboard: Enter on a focused dock
  await page.getByTestId("dock-picnic").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("scene-picnic")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Back to the boat" }).click();

  // the water: a tap near the canal from the square to the lily pond (map x 0.56, y 0.31)
  const box = (await map.boundingBox())!;
  await page.mouse.click(box.x + 0.56 * box.width, box.y + (0.31 / 0.625) * box.height);
  await expect(map).toHaveAttribute("data-sailing", "canal");
  await expect(map).toHaveAttribute("data-docked", "", { timeout: 15_000 });
  await expect(map).toHaveAttribute("data-sailing", "", { timeout: 15_000 });

  await endAfternoon(page);
  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  expect(ofType(events, "boat_customize")[0]!.payload).toMatchObject({ boatColor: "coral", lanternColor: "mint", sail: "twin" });
  const sails = ofType(events, "sail_to").map((e) => [e.payload.destinationId, e.payload.source]);
  expect(sails[0]).toEqual(["lanterns", "tap"]);
  expect(sails[1]).toEqual(["picnic", "keyboard"]);
  expect(sails[2]![0]).toMatch(/^canal:/);
  // the last arrival: the boat sails itself to the square for the sunset release
  expect(ofType(events, "dock_arrive").map((e) => e.payload.dockId)).toEqual(["square", "lanterns", "picnic", "square"]);
  expect(ofType(events, "dock_leave").map((e) => e.payload.dockId)).toEqual(["square", "lanterns", "picnic"]);
});

test("F1: the boat is saved with the participant and comes back on day 2", async ({ page }, testInfo) => {
  const { study, pid } = await openFestival(page, testInfo, { day: 1, debug: true });
  await toCustomize(page);
  await page.getByTestId("boat-plum").click();
  await page.getByTestId("lantern-gold").click();
  await page.getByTestId("sail-curved").click();
  await page.getByTestId("ready").click();
  await expect(page.getByTestId("map")).toBeVisible();
  await endAfternoon(page);
  await waitForServerEvent(study, (e) => e.type === "session_end");

  await openFestival(page, testInfo, { day: 2, study, pid });
  await acceptConsent(page);
  await page.getByRole("button", { name: "Begin" }).click();
  const art = page.getByTestId("boat-art");
  await expect(art).toHaveAttribute("data-boat", "plum");
  await expect(art).toHaveAttribute("data-lantern", "gold");
  await expect(art).toHaveAttribute("data-sail", "curved");
  const events = await waitForServerEvent(study, (e) => e.type === "day_start" && e.payload.day === 2);
  // two sessions in one study file: their events may interleave, so compare by day
  const profiles = ofType(events, "day_start").map((e) => `${e.payload.day}:${e.payload.profile}`);
  expect(profiles.sort()).toEqual(["1:customized", "2:loaded"]);
});

test("F1: customization and the map have no WCAG A/AA violations", async ({ page }, testInfo) => {
  await openFestival(page, testInfo, { day: 1 });
  await toCustomize(page);
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  // keyboard only: arrows move within a choice, Ready has the focus to start with
  await page.getByTestId("boat-teal").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("boat-sky")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("ready").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("map")).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
});
