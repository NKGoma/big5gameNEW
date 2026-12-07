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

/** Deliveries at 8× (sunset after 60 s of active play, a 7.5 s parade); trips are never sped up. */
export const DAY2_SPEED = 8;

const attr = (page: Page, testId: string, name: string) =>
  page
    .getByTestId(testId)
    .getAttribute(name, { timeout: 500 })
    .catch(() => null);

/**
 * Plays the deliveries until the parade ends, by a fixed policy: every crate for "you" (keep) or
 * for "another participant" (give), the nearest such crate on each menu. Returns the parade's
 * signature (the same for everyone).
 */
export async function playDeliveries(page: Page, policy: "keep" | "give"): Promise<string> {
  const want = policy === "keep" ? "self" : "other";
  const rank = { near: 0, canal: 1, far: 2 } as Record<string, number>;
  for (let guard = 0; guard < 2_000; guard++) {
    await page.mouse.move(5 + (guard % 7), 5); // stay active
    const parade = page.getByTestId("parade");
    if (await parade.isVisible()) {
      if ((await attr(page, "parade", "data-phase")) === "done") {
        const signature = (await attr(page, "parade", "data-parade")) ?? "";
        await page.getByTestId("parade-done").click();
        return signature;
      }
      await page.waitForTimeout(300);
      continue;
    }
    if (await page.getByTestId("menu").isVisible()) {
      const crates = page.locator('[data-testid^="crate-"]');
      const n = await crates.count();
      let best = -1;
      let bestRank = 9;
      for (let k = 0; k < n; k++) {
        const c = crates.nth(k);
        if ((await c.getAttribute("data-beneficiary")) !== want) continue;
        const r = rank[(await c.getAttribute("data-distance")) ?? "far"]!;
        if (r < bestRank) [best, bestRank] = [k, r];
      }
      await page
        .getByTestId(`crate-${best}`)
        .click({ timeout: 1_000 })
        .catch(() => {});
      continue;
    }
    const sailing = await attr(page, "map", "data-sailing");
    if (!sailing) {
      const target = (await attr(page, "cargo", "data-dock")) ?? "railway";
      if ((await attr(page, "map", "data-docked")) !== target)
        await page
          .getByTestId(`dock-${target}`)
          .click({ timeout: 1_000 })
          .catch(() => {});
    }
    await page.waitForTimeout(300);
  }
  throw new Error("the deliveries did not end");
}

/** Debug builds: sunset now, skip the parade, Continue. */
export async function skipDeliveries(page: Page) {
  await page.getByTestId("end-deliveries").click();
  await expect(page.getByTestId("parade")).toBeVisible();
  await page.getByTestId("end-deliveries").click();
  await page.getByTestId("parade-done").click();
}
