import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { ciTimeout } from "../../../scripts/e2e/shared.ts";
import { fillManifests, finishEvening, toTreasurer } from "./evening.ts";
import { acceptConsent, endMaking, expectCleanLog, openFestival, waitForServerEvent } from "./helpers.ts";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

test("F7: reduced motion stops every page animation; the map says where the boat is; the sound toggle is logged as a covariate", async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { study } = await openFestival(page, testInfo, { debug: true });
  await acceptConsent(page);
  await page.getByRole("button", { name: "Begin" }).click();
  await page.getByTestId("ready").click();
  await expect(page.getByTestId("where")).toHaveText("Moored at Square.");

  // the boat pond's scene has a swimming duck and a glow; nothing moves with reduced motion
  await page.getByTestId("dock-boat_pond").click();
  await expect(page.getByTestId("where")).toHaveText("Sailing to Boat pond.");
  await expect(page.getByTestId("scene-boat_pond")).toBeVisible({ timeout: ciTimeout(20_000, 3) });
  const moving = await page
    .locator(".festival *")
    .evaluateAll((els) => els.filter((el) => el.ownerDocument.defaultView!.getComputedStyle(el).animationName !== "none").length);
  expect(moving).toBe(0);

  // the sound toggle: on by default, off and on again; logged as a covariate (sound_toggle)
  const toggle = page.getByTestId("sound-toggle");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);

  await page.getByTestId("back-to-boat").click();
  await endMaking(page);
  await finishEvening(page);
  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  expect(events.find((e) => e.type === "session_start")!.payload).toMatchObject({ sound: { all: true } });
  expect(events.filter((e) => e.type === "sound_toggle").map((e) => e.payload)).toEqual([
    { channel: "all", on: false },
    { channel: "all", on: true },
  ]);
  expect(events.some((e) => /music/i.test(e.type))).toBe(false);
});

test("F7: phase C has the sound toggle and names the treasurer's boat for screen readers", async ({ page }, testInfo) => {
  await openFestival(page, testInfo, { debug: true });
  await toTreasurer(page);
  await fillManifests(page, "keep");
  await expect(page.getByTestId("where")).toHaveText("Moored at Treasurer's boat.");
  await expect(page.getByTestId("sound-toggle")).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
});
