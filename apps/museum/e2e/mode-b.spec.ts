import { expect, test } from "@playwright/test";
import { acceptConsent, expectCleanLog, ofType, openGame, rateAll, waitForServerEvent } from "./helpers.ts";

test("Mode B: archive ratings (same rules as A) → museum → opening → walkthrough → end", async ({ page }, testInfo) => {
  const { study } = await openGame(page, testInfo, { mode: "B" });
  await acceptConsent(page);
  await page.getByRole("button", { name: "Step inside" }).click();
  await expect(page.getByTestId("rating-screen")).toHaveClass(/rating--archive/);
  await expect(page.getByTestId("museum-room")).toHaveCount(0);
  await rateAll(page, (i) => 7 - (i % 7));

  await expect(page.getByTestId("museum-builder")).toBeVisible();
  await page.getByTestId("archive-handle").click();
  await page.getByTestId("thumb").first().click();
  await page.getByTestId("place").click();
  await page.locator('.picker-slot[data-slot="0"]').click();
  await page.getByTestId("open-museum").click();
  await page.getByTestId("confirm-open").click();
  await expect(page.getByTestId("opening")).toBeVisible();
  // let the opening play out without skipping
  await expect(page.getByTestId("walkthrough")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("finish").click();
  await expect(page.getByTestId("end")).toBeVisible();

  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  const order = ofType(events, "archive_order")[0]!.payload.order;
  const given = ofType(events, "rating_given");
  expect(given.map((e) => e.payload.artworkId)).toEqual(order); // rating order = archive order
  expect(given.map((e) => e.payload.value)).toEqual(order.map((_, i) => 7 - (i % 7)));
  expect(ofType(events, "phase_enter").map((e) => e.payload.phase)).toEqual([
    "intro",
    "rating",
    "museum",
    "opening",
    "walkthrough",
    "end",
  ]);
  // auto-fill on open ignores ratings: archive order after the placed artwork
  const fill = ofType(events, "autofill")[0]!;
  expect(fill.payload.trigger).toBe("on_open");
  expect(fill.payload.filled.map((f) => f.artworkId)).toEqual(order.slice(1, 6));
  expect(ofType(events, "walkthrough_skip")).toHaveLength(0);
});
