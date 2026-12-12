import { expect, type Page } from "@playwright/test";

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
 * Also 8× on CI: at 16× a slow runner's evening ended before one trip was done (no `E2E_SPEEDUP` here).
 */
export const EVENING_SPEED = 8;

/** Optional clicks: true if done (3 s: a runner rendering in software needs over a second). */
const click = (page: Page, testId: string, timeout = 3_000) =>
  page
    .getByTestId(testId)
    .click({ timeout })
    .then(() => true)
    .catch(() => false);

/** What the deliveries bot looks at on each pass. */
interface Seen {
  finale: boolean;
  parade: { phase: string | null; signature: string | null } | null;
  menu: boolean;
  rest: boolean;
  crates: { beneficiary: string | null; distance: string | null; tokens: string | null }[];
  sailing: string | null;
  docked: string | null;
  cargo: string | null;
}

/**
 * Everything the bot needs on a pass, read in one round trip: on a runner that renders the map in
 * software at a few frames per second, every separate query waits for the busy renderer (and the
 * menu can close between two of them). "Shown" is Playwright's visible: a non-empty box, not
 * `visibility: hidden`.
 */
const look = (page: Page): Promise<Seen> =>
  page.locator("body").evaluate((body) => {
    // the document through the element: this folder compiles without the DOM library
    const doc = body.ownerDocument;
    const el = (id: string) => doc.querySelector(`[data-testid="${id}"]`);
    const shown = (id: string) => {
      const e = el(id);
      if (!e) return false;
      const box = e.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && doc.defaultView?.getComputedStyle(e).visibility !== "hidden";
    };
    const parade = el("parade");
    return {
      finale: shown("finale"),
      parade: shown("parade")
        ? { phase: parade!.getAttribute("data-phase"), signature: parade!.getAttribute("data-parade") }
        : null,
      menu: shown("menu"),
      rest: shown("rest"),
      crates: [...doc.querySelectorAll('[data-testid^="crate-"]')].map((c) => ({
        beneficiary: c.getAttribute("data-beneficiary"),
        distance: c.getAttribute("data-distance"),
        tokens: c.getAttribute("data-tokens"),
      })),
      sailing: el("map")?.getAttribute("data-sailing") ?? null,
      docked: el("map")?.getAttribute("data-docked") ?? null,
      cargo: el("cargo")?.getAttribute("data-dock") ?? null,
    };
  });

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
    const s = await look(page);
    if (s.finale) {
      await click(page, `finale-${finale}`, 5_000);
      continue;
    }
    if (s.parade) {
      if (s.parade.phase === "done") {
        await page.getByTestId("parade-done").click();
        return s.parade.signature ?? "";
      }
      await page.waitForTimeout(300);
      continue;
    }
    if (s.menu) {
      if (policy === "rest-first" && choices === 0) {
        if (s.rest && (await click(page, "rest"))) choices++;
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
      let best = -1;
      let bestScore = -Infinity;
      s.crates.forEach((c, k) => {
        if (c.beneficiary === null || (want && c.beneficiary !== want)) return;
        const r = rank[c.distance ?? "far"]!;
        const score = policy === "most" ? Number(c.tokens) * 10 - r : -r;
        if (score > bestScore) [best, bestScore] = [k, score];
      });
      if (best >= 0 && (await click(page, `crate-${best}`))) choices++;
      continue;
    }
    if (!s.sailing) {
      const target = s.cargo ?? "railway";
      if (s.docked !== target) await click(page, `dock-${target}`);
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
