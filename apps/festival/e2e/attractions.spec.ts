import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { finishEvening } from "./evening.ts";
import { E2E_CONFIG, playMaking, startMaking } from "./making.ts";
import { expectCleanLog, ofType, openFestival, waitForServerEvent } from "./helpers.ts";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

test("F4: Music, Painting and the Miniature railway play to the end at the companion spot", async ({ page }, testInfo) => {
  test.setTimeout(400_000); // real time: no rush; the debug control rings the bell after the third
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
  test.setTimeout(120_000);
  await openFestival(page, testInfo, { config: E2E_CONFIG });
  await startMaking(page);
  for (const dock of ["music", "painting", "railway"]) {
    await page.getByTestId(`dock-${dock}`).click();
    await expect(page.getByTestId(`scene-${dock}`)).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("choose-solo").click();
    await expect(page.getByTestId("step-tap")).toBeVisible();
    expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations, dock).toEqual([]);
    await page.getByTestId("back-to-boat").click();
  }
});
