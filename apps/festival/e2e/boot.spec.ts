import { expect, test } from "@playwright/test";
import { fillManifests, skipDeliveries } from "./evening.ts";
import { acceptConsent, endMaking, expectCleanLog, ofType, openFestival, waitForServerEvent } from "./helpers.ts";

test("R-F1: one session boots: consent, the intro line, every phase in order, a saved session", async ({ page }, testInfo) => {
  const { study } = await openFestival(page, testInfo, { debug: true });
  await acceptConsent(page);
  await expect(page.getByTestId("intro")).toContainText("Make your lantern");
  await page.getByRole("button", { name: "Begin" }).click();
  await page.getByTestId("ready").click(); // boat customization
  await expect(page.getByTestId("lantern-hud")).toHaveAttribute("data-pieces", "0");
  await expect(page.getByTestId("lantern-hud")).toContainText("Every stall and quiet spot gives one lantern piece.");
  await page.getByTestId("end-making").click();
  // no pieces at the bell: the lantern makers finish it
  await expect(page.getByTestId("lantern-help")).toBeVisible();
  await expect(page.getByTestId("lantern-hud")).toHaveAttribute("data-complete", "true");
  await endMaking(page);
  await page.getByTestId("disclosure-continue").click();
  await fillManifests(page, "keep");
  await skipDeliveries(page);
  await page.getByTestId("finish").click();
  await expect(page.getByText(/saved|thank/i).first()).toBeVisible();
  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  const start = ofType(events, "session_start")[0]!;
  expect(start.mode).toBe("F");
  expect(start.payload).toMatchObject({ module: "festival" });
  expect(start.payload).not.toHaveProperty("day");
  expect(ofType(events, "phase_start").map((e) => e.payload.phase)).toEqual([
    "customize",
    "making",
    "treasurer",
    "delivery",
    "parade",
  ]);
  expect(ofType(events, "phase_start")[1]!.payload.spotOrder).toHaveLength(3);
  expect(events.some((e) => (e.type as string) === "day_start")).toBe(false);
  expect(ofType(events, "lantern_complete").map((e) => e.payload)).toEqual([{ pieces: 4, autoCompleted: 4 }]);
});
