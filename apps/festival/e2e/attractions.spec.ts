import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { ciTimeout } from "../../../scripts/e2e/shared.ts";
import { finishEvening } from "./evening.ts";
import { E2E_CONFIG, playMaking, startMaking } from "./making.ts";
import { endMaking, expectCleanLog, ofType, openFestival, waitForServerEvent } from "./helpers.ts";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

test("F4: Music, Painting and the Miniature railway play to the end at the companion spot", async ({ page }, testInfo) => {
  // real time, also on CI: activities and trips are never sped up, so a faster phase clock would
  // only ring the bell before the third is done; the debug control rings it after the third
  test.setTimeout(ciTimeout(400_000));
  const { study } = await openFestival(page, testInfo, { config: E2E_CONFIG, debug: true });
  await startMaking(page);
  await playMaking(page, {
    accept: false,
    suggest: false,
    spot: "companion",
    invite: false,
    goals: ["music", "painting", "railway"],
    endWhenDone: true,
  });
  await finishEvening(page);
  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  const done = ofType(events, "activity_complete").map((e) => e.payload);
  for (const id of ["music", "painting", "railway"])
    expect(
      done.some((p) => p.activityId === id && p.configuration === "companion"),
      id,
    ).toBe(true);
});

test("F4: every attraction scene has no WCAG A/AA violations", async ({ page }, testInfo) => {
  test.setTimeout(ciTimeout(120_000, 3));
  await openFestival(page, testInfo, { config: E2E_CONFIG });
  await startMaking(page);
  for (const dock of ["music", "painting", "railway"]) {
    await page.getByTestId(`dock-${dock}`).click();
    await expect(page.getByTestId(`scene-${dock}`)).toBeVisible({ timeout: ciTimeout(15_000, 3) });
    await page.getByTestId("choose-solo").click();
    await expect(page.getByTestId("step-tap")).toBeVisible();
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations, dock).toEqual([]);
    await page.getByTestId("back-to-boat").click();
  }
});

test('R-F2: a quiet spot gives its piece once: the note, the HUD, then "You already have this piece."', async ({
  page,
}, testInfo) => {
  test.setTimeout(ciTimeout(240_000, 3));
  const { study } = await openFestival(page, testInfo, { config: E2E_CONFIG, debug: true });
  await startMaking(page);
  const hud = page.getByTestId("lantern-hud");
  await expect(hud).toHaveAttribute("data-pieces", "0");
  await page.getByTestId("dock-lily_pond").click();
  await expect(page.getByTestId("scene-lily_pond")).toBeVisible({ timeout: ciTimeout(15_000, 3) });
  const playThrough = async () => {
    for (let g = 0; g < 400; g++) {
      await page.mouse.move(5 + (g % 7), 5);
      if (await page.getByTestId("invitation").isVisible()) await page.getByTestId("invite-decline").click();
      if ((await page.getByTestId("activity").getAttribute("data-done")) === "true") return;
      const tap = page.getByTestId("step-tap");
      const choose = page.locator('[data-testid^="step-choose-"]').first();
      if (await tap.isVisible()) await tap.click({ timeout: ciTimeout(1_000, 3) }).catch(() => {});
      else if (await choose.isVisible()) await choose.click({ timeout: ciTimeout(1_000, 3) }).catch(() => {});
      else await page.waitForTimeout(300);
    }
    throw new Error("the quiet activity did not end");
  };
  await playThrough();
  await expect(page.getByTestId("piece-note")).toHaveText("Lotus petal for your lantern.");
  await expect(hud).toHaveAttribute("data-pieces", "1");
  await expect(hud).toContainText("1 of 4 pieces");
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  // on a slow runner the scheduled invitation can come before the click: it is declined first, like in playThrough
  await expect(async () => {
    if (await page.getByTestId("invitation").isVisible()) await page.getByTestId("invite-decline").click();
    await page.getByTestId("again").click({ timeout: ciTimeout(2_000) });
  }).toPass({ timeout: ciTimeout(20_000, 3) });
  await playThrough();
  await expect(page.getByTestId("piece-note")).toHaveText("You already have this piece.");
  await expect(hud).toHaveAttribute("data-pieces", "1");
  await page.getByTestId("back-to-boat").click();
  await endMaking(page);
  await finishEvening(page);
  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  expect(ofType(events, "lantern_piece").map((e) => [e.payload.sourceId, e.payload.isNew])).toEqual([
    ["lily_pond", true],
    ["lily_pond", false],
  ]);
  expect(ofType(events, "lantern_complete").map((e) => e.payload)).toEqual([{ pieces: 4, autoCompleted: 3 }]);
});
