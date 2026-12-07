import { expect, type Page } from "@playwright/test";
import { acceptConsent } from "./helpers.ts";

/** Day 2 up to the trading dock: consent, the intro, the token disclosure. */
export async function startDay2(page: Page) {
  await acceptConsent(page);
  await expect(page.getByTestId("intro")).toHaveAttribute("data-day", "2");
  await page.getByRole("button", { name: "Begin" }).click();
  await expect(page.getByTestId("disclosure")).toBeVisible();
  await page.getByTestId("disclosure-continue").click();
}

/** Fills the six manifests, picking the option with the most for "self" or for "other". */
export async function fillManifests(page: Page, policy: "keep" | "give") {
  for (let k = 1; k <= 6; k++) {
    const dock = page.getByTestId("dock");
    await expect(dock).toHaveAttribute("data-order", String(k));
    await expect(page.locator("#manifest-title")).toBeFocused();
    await expect(page.getByTestId("dispatch")).toBeDisabled(); // nothing preselected
    const values = await page.locator(policy === "keep" ? ".value--self" : ".value--other").allTextContents();
    const nums = values.map(Number);
    const best = nums.indexOf(Math.max(...nums));
    await page.getByTestId(`option-${best}`).check({ force: true });
    await page.getByTestId("dispatch").click();
  }
}
