import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { AnyGameEvent } from "@little-worlds/schema";
import { fillManifests, skipDeliveries, startDay2 } from "./day2.ts";
import { acceptConsent, expectCleanLog, openFestival, waitForServerEvent } from "./helpers.ts";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const payloads = (events: AnyGameEvent[], type: string) =>
  events.filter((e) => e.type === type).map((e) => e.payload as Record<string, number | string>);

for (const policy of ["keep", "give"] as const) {
  test(`F5: the trading dock, "${policy} everything": six manifests, the paid item, the bonus summary`, async ({
    page,
  }, testInfo) => {
    const { study } = await openFestival(page, testInfo, { day: 2, debug: true });
    await startDay2(page);
    await fillManifests(page, policy);
    await skipDeliveries(page); // deliveries: deliveries.spec.ts
    const summary = page.getByTestId("summary");
    await expect(summary).toBeVisible();
    const shownSelf = Number(await summary.getAttribute("data-self"));
    await page.getByTestId("finish").click();

    const events = await waitForServerEvent(study, (e) => e.type === "session_end");
    expectCleanLog(events);
    const answers = payloads(events, "svo_item_answer");
    expect(answers).toHaveLength(6);
    const shown = events
      .filter((e) => e.type === "svo_item_shown")
      .map((e) => e.payload as { item: number; options: { self: number; other: number }[] });
    for (const a of answers) {
      // the most the item offers to one side
      const opts = shown.find((s) => s.item === a.item)!.options;
      const side = policy === "keep" ? "self" : "other";
      expect(a[side]).toBe(Math.max(...opts.map((o) => o[side])));
    }
    const paid = payloads(events, "svo_paid_item")[0]!;
    const answer = answers.find((a) => a.item === paid.item)!;
    expect({ self: paid.self, other: paid.other }).toEqual({ self: answer.self, other: answer.other });
    expect(payloads(events, "bonus_summary")).toEqual([{ selfTokens: paid.self, otherTokens: paid.other }]);
    expect(shownSelf).toBe(paid.self);
    const phases = payloads(events, "phase_enter").map((p) => p.phase);
    expect(phases).toEqual(["intro", "disclosure", "dock", "deliveries", "parade", "summary", "end"]);
  });
}

test("F5: keyboard only: disclosure, every manifest with arrows and Dispatch, the summary", async ({ page }, testInfo) => {
  const { study } = await openFestival(page, testInfo, { day: 2, debug: true });
  await startDay2(page);
  for (let k = 1; k <= 6; k++) {
    await expect(page.getByTestId("dock")).toHaveAttribute("data-order", String(k));
    await expect(page.locator("#manifest-title")).toBeFocused();
    await page.keyboard.press("Enter"); // on the heading: nothing happens
    await expect(page.getByTestId("dispatch")).toBeDisabled();
    await page.keyboard.press("Tab"); // into the options: the first one, not yet chosen
    await page.keyboard.press("ArrowRight"); // chooses
    await expect(page.getByTestId("dispatch")).toBeEnabled();
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("dispatch")).toBeFocused();
    await page.keyboard.press("Enter");
  }
  await expect(page.getByTestId("menu")).toBeVisible();
  await skipDeliveries(page);
  await expect(page.getByTestId("finish")).toBeFocused();
  await page.keyboard.press("Enter");
  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expect(payloads(events, "svo_item_answer")).toHaveLength(6);
});

test("F5: disclosure, a manifest and the summary have no WCAG A/AA violations", async ({ page }, testInfo) => {
  await openFestival(page, testInfo, { day: 2, debug: true });
  await acceptConsent(page);
  await page.getByRole("button", { name: "Begin" }).click();
  await expect(page.getByTestId("disclosure")).toBeVisible();
  const axe = async () => expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  await axe();
  await page.getByTestId("disclosure-continue").click();
  await expect(page.getByTestId("dock")).toBeVisible();
  await axe();
  for (let k = 1; k <= 6; k++) {
    await expect(page.getByTestId("dock")).toHaveAttribute("data-order", String(k));
    await page.getByTestId("option-4").check({ force: true });
    if (k === 1) await axe();
    await page.getByTestId("dispatch").click();
  }
  await skipDeliveries(page);
  await expect(page.getByTestId("summary")).toBeVisible();
  await axe();
});
