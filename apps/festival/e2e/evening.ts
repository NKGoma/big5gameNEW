import { expect, type Page } from "@playwright/test";
import { sessionSpeed } from "../../../scripts/e2e/shared.ts";

export { toTreasurer } from "./helpers.ts";

/**
 * Fills the six manifests: the option with the most for "self" (keep) or for "other" (give), the
 * most for both together (joint), or the middle option (middle).
 */
export async function fillManifests(page: Page, policy: "keep" | "give" | "joint" | "middle") {
  for (let k = 1; k <= 6; k++) {
    const dock = page.getByTestId("dock");
    await expect(dock).toHaveAttribute("data-order", String(k));
    // focus starts on the title (read from the document: side-by-side windows may not have the focus)
    const title = page.locator("#manifest-title");
    await expect
      .poll(
        () =>
          title.evaluate((el) => {
            // inline: the function runs in the page
            const f = el.ownerDocument.activeElement;
            if (f === el) return "manifest-title";
            return f ? (f.getAttribute("data-testid") ?? (f.id ? `#${f.id}` : f.tagName.toLowerCase())) : "(none)";
          }),
        {
          message: `focus on manifest ${k}'s title`,
        },
      )
      .toBe("manifest-title");
    await expect(page.getByTestId("dispatch")).toBeDisabled(); // nothing preselected
    const self = (await page.locator(".value--self").allTextContents()).map(Number);
    const other = (await page.locator(".value--other").allTextContents()).map(Number);
    const score = (i: number) =>
      policy === "keep" ? self[i]! : policy === "give" ? other[i]! : policy === "joint" ? self[i]! + other[i]! : -Math.abs(i - 4);
    const best = self.map((_, i) => i).reduce((a, i) => (score(i) > score(a) ? i : a), 0);
    await page.getByTestId(`option-${best}`).check({ force: true });
    await page.getByTestId("dispatch").click();
  }
}

/**
 * Deliveries at 8× (the canal is lit after 37.5 s of active play, a 7.5 s parade); trips are never sped up.
 * Faster on CI (`E2E_SPEEDUP` in scripts/e2e/shared.ts).
 */
export const EVENING_SPEED = sessionSpeed(8);

const attr = (page: Page, testId: string, name: string) =>
  page
    .getByTestId(testId)
    .getAttribute(name, { timeout: 500 })
    .catch(() => null);

export type DeliveryPolicy = "keep" | "give" | "alternate" | "near" | "most" | "rest-first";

/**
 * Plays the deliveries until the parade ends, by a fixed policy: every crate for "you" (keep) or
 * for "another participant" (give), the nearest such crate on each menu; "alternate" between the
 * two; the "near" crate whoever it is for; the "most" tokens; or "rest-first" (rest by the water on
 * the first menu, then near). Returns the parade's signature (the same for everyone).
 */
export async function playDeliveries(
  page: Page,
  policy: DeliveryPolicy,
  finale: "flotilla" | "quiet_bank" = "flotilla",
): Promise<string> {
  const rank = { near: 0, canal: 1, far: 2 } as Record<string, number>;
  let choices = 0;
  for (let guard = 0; guard < 20_000; guard++) {
    await page.mouse.move(5 + (guard % 7), 5); // stay active
    if (await page.getByTestId("finale").isVisible()) {
      // a slow machine needs more than a second to see the button stable and click it
      await page
        .getByTestId(`finale-${finale}`)
        .click({ timeout: 5_000 })
        .catch(() => {});
      continue;
    }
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
      if (policy === "rest-first" && choices === 0) {
        if (
          await page
            .getByTestId("rest")
            .click({ timeout: 1_000 })
            .then(
              () => true,
              () => false,
            )
        )
          choices++;
        continue;
      }
      const want =
        policy === "keep"
          ? "self"
          : policy === "give"
            ? "other"
            : policy === "alternate"
              ? choices % 2
                ? "other"
                : "self"
              : null;
      const crates = page.locator('[data-testid^="crate-"]');
      const n = await crates.count();
      // the menu can close at any moment (sunset): a crate that is gone reads as null, never waits
      const crateAttr = (k: number, name: string) =>
        crates
          .nth(k)
          .getAttribute(name, { timeout: 500 })
          .catch(() => null);
      let best = -1;
      let bestScore = -Infinity;
      for (let k = 0; k < n; k++) {
        const who = await crateAttr(k, "data-beneficiary");
        if (who === null || (want && who !== want)) continue;
        const r = rank[(await crateAttr(k, "data-distance")) ?? "far"]!;
        const score = policy === "most" ? Number(await crateAttr(k, "data-tokens")) * 10 - r : -r;
        if (score > bestScore) [best, bestScore] = [k, score];
      }
      if (best < 0) continue;
      if (
        await page
          .getByTestId(`crate-${best}`)
          .click({ timeout: 1_000 })
          .then(
            () => true,
            () => false,
          )
      )
        choices++;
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

/** Debug builds: end phase C now, skip the parade, Continue. */
export async function skipDeliveries(page: Page) {
  await page.getByTestId("end-deliveries").click();
  await page.getByTestId("finale-flotilla").click();
  await expect(page.getByTestId("parade")).toBeVisible();
  await page.getByTestId("end-deliveries").click();
  await page.getByTestId("parade-done").click();
}

/** Debug builds: from the token disclosure to the end screen (keep, phase C and the parade skipped). */
export async function finishEvening(page: Page) {
  await page.getByTestId("disclosure-continue").click();
  await fillManifests(page, "keep");
  await skipDeliveries(page);
  await page.getByTestId("finish").click();
}
