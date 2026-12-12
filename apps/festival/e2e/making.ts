import { expect, type Locator, type Page } from "@playwright/test";
import { startMaking } from "./helpers.ts";

export { startMaking };

/**
 * Phase A at 6× the phase clock (the treasurer's bell at 90 s of play) with 5 s closing scenes
 * (activityWatchMs), so an activity takes about 30–40 s. Activities themselves are never sped up.
 * Whole sessions run at 4× (the bell at 135 s).
 */
export const SPEED = 6;
/**
 * Whole sessions at 4×, also on CI: activities and boat trips are real time at any clock speed, so
 * a faster phase clock on a slow runner would only leave less time for them (no `E2E_SPEEDUP` here).
 */
export const SESSION_SPEED = 4;
/** Short closing scenes; a longer decision wait, so a busy test machine still gets to suggest. */
export const E2E_CONFIG = { activityWatchMs: 5_000, groupDecisionWaitMs: 15_000 };

export interface Policy {
  accept: boolean;
  /** Suggest the left destination and sail after the group. */
  suggest: boolean;
  spot: "solo" | "companion" | "group";
  /** After the first tap at a group spot: move to the free spot and invite whoever is nearby. */
  invite: boolean;
  /** Docks to visit in order (each played to the end; a scene closed early is played again). */
  goals: string[];
  /** The float test at 3:15 (default: alone). */
  float?: "group" | "alone";
  /** Debug builds: once every goal is done, ring the treasurer's bell (debug control). */
  endWhenDone?: boolean;
}

/** An attribute now, or null if the element is gone (scenes and dialogs close at any moment). */
const attr = (l: Locator, name: string) => l.getAttribute(name, { timeout: 500 }).catch(() => null);
const visible = (page: Page, testId: string) => page.getByTestId(testId).isVisible();
const click = (page: Page, testId: string) =>
  page
    .getByTestId(testId)
    .click({ timeout: 1_000 })
    .then(() => true)
    .catch(() => false);

/**
 * Plays phase A by a fixed policy, answering every moment as it appears, until the treasurer's
 * bell has rung and the boat has reached the treasurer (the token disclosure is showing).
 */
export async function playMaking(page: Page, policy: Policy): Promise<void> {
  const goals = [...policy.goals];
  let invited = false;
  const followed = new Set<string>();
  for (let guard = 0; guard < 20_000; guard++) {
    await page.mouse.move(5 + (guard % 7), 5); // stay active

    // a finished goal counts at once, even if a moment covers it now
    const open = page.locator('[data-testid^="scene-"]');
    if (goals.length > 0 && (await attr(open, "data-testid")) === `scene-${goals[0]}`) {
      if ((await attr(page.getByTestId("activity"), "data-done")) === "true") goals.shift();
    }

    if (await visible(page, "invitation")) {
      // focus starts on the question (read from the document: with two contexts side by side the
      // window itself may not have the focus, which toBeFocused reports as "inactive")
      const line = page.locator("#invite-text");
      await expect
        .poll(
          () =>
            line
              .evaluate((el) => {
                // inline: the function runs in the page
                const f = el.ownerDocument.activeElement;
                if (f === el) return "invite-text";
                return f ? (f.getAttribute("data-testid") ?? (f.id ? `#${f.id}` : f.tagName.toLowerCase())) : "(none)";
              })
              .catch(() => "invite-text"),
          {
            message: "focus on the invitation's question",
          },
        )
        .toBe("invite-text");
      await click(page, policy.accept ? "invite-accept" : "invite-decline");
      continue;
    }
    const decision = page.getByTestId("decision");
    if (await decision.isVisible()) {
      const options = (await attr(decision, "data-options")) ?? "";
      const decided = await attr(decision, "data-decided");
      if (decided && policy.suggest && !followed.has(options)) {
        followed.add(options);
        goals.unshift(decided); // follow the group
      } else if (!decided && policy.suggest) await click(page, "suggest-0");
      else await page.waitForTimeout(300); // the group decides
      continue;
    }
    if (await visible(page, "float-test")) {
      await click(page, policy.float === "group" ? "float-group" : "float-alone");
      continue;
    }
    if (await visible(page, "floating")) {
      await page.waitForTimeout(300); // the lantern floats for 30 s whatever was chosen
      continue;
    }
    if (await visible(page, "disclosure")) return;
    if ((await visible(page, "bell")) || (await attr(page.getByTestId("map"), "data-sailing"))) {
      await page.waitForTimeout(300);
      continue;
    }

    const scene = page.locator('[data-testid^="scene-"]');
    if (await scene.isVisible()) {
      const dock = ((await attr(scene, "data-testid")) ?? "").slice("scene-".length);
      if (dock !== goals[0]) {
        await click(page, "back-to-boat");
        continue;
      }
      if (await visible(page, `choose-${policy.spot}`)) {
        await click(page, `choose-${policy.spot}`);
        continue;
      }
      const activity = page.getByTestId("activity");
      if ((await attr(activity, "data-done")) === "true") {
        goals.shift(); // it may have ended since the check above
        await click(page, "back-to-boat");
        continue;
      }
      if (policy.invite && !invited && (await visible(page, "move-solo"))) {
        if ((await attr(activity, "data-step")) !== "choose-spot" && (await click(page, "move-solo"))) {
          // whoever is moored here by schedule (nobody, some days: then there is nothing to log)
          const nearby = page.locator('.nearby[data-testid^="invite-"]').first();
          if (
            await nearby.waitFor({ timeout: 3_000 }).then(
              () => true,
              () => false,
            )
          )
            await nearby.click({ timeout: 1_000 }).catch(() => {});
          invited = true;
          continue;
        }
      }
      const tap = page.getByTestId("step-tap");
      const choose = page.locator('[data-testid^="step-choose-"]').first();
      if (await tap.isVisible()) await tap.click({ timeout: 1_000 }).catch(() => {});
      else if (await choose.isVisible()) await choose.click({ timeout: 1_000 }).catch(() => {});
      else await page.waitForTimeout(300);
      continue;
    }

    // on the map
    if (policy.endWhenDone && goals.length === 0) {
      await click(page, "end-making");
      continue;
    }
    if (goals.length > 0 && !(await attr(page.getByTestId("map"), "data-sailing"))) {
      if (!(await click(page, `dock-${goals[0]}`))) await page.waitForTimeout(300);
    } else await page.waitForTimeout(300);
  }
  throw new Error("phase A did not end");
}
