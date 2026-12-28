import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ciTimeout } from "../../../scripts/e2e/shared.ts";
import { fillManifests, skipDeliveries } from "./evening.ts";
import { acceptConsent, endMaking, expectCleanLog, ofType, openFestival, waitForServerEvent } from "./helpers.ts";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function toCustomize(page: Page) {
  await acceptConsent(page);
  await page.getByRole("button", { name: "Begin" }).click();
  await expect(page.getByTestId("ready")).toBeVisible();
}

test("F1: customize the boat, then sail by click, by keyboard and by tapping the water", async ({ page }, testInfo) => {
  const { study } = await openFestival(page, testInfo, { debug: true });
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
  await expect(page.getByTestId("scene-lanterns")).toBeVisible({ timeout: ciTimeout(10_000, 3) });
  await expect(map).toHaveAttribute("data-docked", "lanterns");
  await page.getByRole("button", { name: "Back to the boat" }).click();

  // keyboard: Enter on a focused dock
  await page.getByTestId("dock-picnic").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("scene-picnic")).toBeVisible({ timeout: ciTimeout(15_000, 3) });
  await page.getByRole("button", { name: "Back to the boat" }).click();

  // the water: a tap near the canal from the square to the lily pond (map x 0.56, y 0.31)
  const box = (await map.boundingBox())!;
  await page.mouse.click(box.x + 0.56 * box.width, box.y + (0.31 / 0.625) * box.height);
  await expect(map).toHaveAttribute("data-sailing", "canal");
  await expect(map).toHaveAttribute("data-docked", "", { timeout: ciTimeout(15_000, 3) });
  await expect(map).toHaveAttribute("data-sailing", "", { timeout: ciTimeout(15_000, 3) });

  await endMaking(page);
  await page.getByTestId("disclosure-continue").click();
  await fillManifests(page, "keep");
  await skipDeliveries(page);
  await page.getByTestId("finish").click();
  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  expect(ofType(events, "boat_customize")[0]!.payload).toMatchObject({ boatColor: "coral", lanternColor: "mint", sail: "twin" });
  const sails = ofType(events, "sail_to").map((e) => [e.payload.destinationId, e.payload.source]);
  expect(sails[0]).toEqual(["lanterns", "tap"]);
  expect(sails[1]).toEqual(["picnic", "keyboard"]);
  expect(sails[2]![0]).toMatch(/^canal:/);
  // the last arrival: at the bell the boat sails itself to the treasurer's boat (the railway dock)
  // (phase C then starts moored there and logs its own arrival)
  expect(
    ofType(events, "dock_arrive")
      .map((e) => e.payload.dockId)
      .slice(0, 4),
  ).toEqual(["square", "lanterns", "picnic", "railway"]);
  expect(
    ofType(events, "dock_leave")
      .map((e) => e.payload.dockId)
      .slice(0, 3),
  ).toEqual(["square", "lanterns", "picnic"]);
});

test("F1: customization and the map have no WCAG A/AA violations", async ({ page }, testInfo) => {
  await openFestival(page, testInfo, {});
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
