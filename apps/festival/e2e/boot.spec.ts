import { expect, test } from "@playwright/test";
import { fillManifests } from "./day2.ts";
import { acceptConsent, endAfternoon, expectCleanLog, ofType, openFestival, waitForServerEvent } from "./helpers.ts";

for (const day of [1, 2] as const) {
  test(`F0: the app boots for day ${day}: consent, the day's intro line, the day, a saved session`, async ({
    page,
  }, testInfo) => {
    const { study } = await openFestival(page, testInfo, { day, debug: true });
    await acceptConsent(page);
    await expect(page.getByTestId("intro")).toHaveAttribute("data-day", String(day));
    await page.getByRole("button", { name: "Begin" }).click();
    if (day === 1) {
      await page.getByTestId("ready").click(); // boat customization (F1)
      await endAfternoon(page);
    } else {
      await page.getByTestId("disclosure-continue").click();
      await fillManifests(page, "keep");
      await page.getByTestId("deliveries-done").click();
      await page.getByTestId("finish").click();
    }
    await expect(page.getByText(/saved|thank/i).first()).toBeVisible();
    const events = await waitForServerEvent(study, (e) => e.type === "session_end");
    expectCleanLog(events);
    const start = ofType(events, "session_start")[0]!;
    expect(start.mode).toBe("F");
    expect(start.payload).toMatchObject({ module: "festival", day });
    expect(ofType(events, "day_start").map((e) => e.payload.day)).toEqual([day]);
  });
}
