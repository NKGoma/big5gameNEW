import { expect, type Page } from "@playwright/test";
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

/**
 * Optional clicks: true if done. 3 s, because a runner that renders the map in software needs more
 * than a second to see a button stable (two frames) before clicking it.
 */
const click = (page: Page, testId: string) =>
  page
    .getByTestId(testId)
    .click({ timeout: 3_000 })
    .then(() => true)
    .catch(() => false);

/** What the phase A bot looks at on each pass. */
interface Seen {
  invitation: boolean;
  decision: { options: string; decided: string | null } | null;
  floatTest: boolean;
  floating: boolean;
  disclosure: boolean;
  bell: boolean;
  /** The map's data-sailing (null when not sailing). */
  sailing: string | null;
  /** The dock of the open scene, and whether it is shown. */
  scene: string | null;
  sceneShown: boolean;
  /** The activity's data-done and data-step. */
  done: boolean;
  step: string | null;
  choose: Record<Policy["spot"], boolean>;
  moveSolo: boolean;
  tap: boolean;
  stepChoose: boolean;
}

/**
 * Everything the bot needs on a pass, read in one round trip: on a runner that renders the map in
 * software at a few frames per second, every separate query waits for the busy renderer. "Shown" is
 * Playwright's notion of visible (a non-empty box, not `visibility: hidden`), of the first match.
 */
const look = (page: Page): Promise<Seen> =>
  page.locator("body").evaluate((body) => {
    // the document through the element: this folder compiles without the DOM library
    const doc = body.ownerDocument;
    const q = (selector: string) => doc.querySelector(selector);
    const el = (id: string) => q(`[data-testid="${id}"]`);
    const shownEl = (e: ReturnType<typeof q>) => {
      if (!e) return false;
      const box = e.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && doc.defaultView?.getComputedStyle(e).visibility !== "hidden";
    };
    const shown = (id: string) => shownEl(el(id));
    const decision = el("decision");
    const scenes = doc.querySelectorAll('[data-testid^="scene-"]');
    // one scene at a time (two would be ambiguous: read as none, as a strict locator would)
    const scene = scenes.length === 1 ? scenes[0]! : null;
    const activity = el("activity");
    return {
      invitation: shown("invitation"),
      decision: shownEl(decision)
        ? { options: decision!.getAttribute("data-options") ?? "", decided: decision!.getAttribute("data-decided") }
        : null,
      floatTest: shown("float-test"),
      floating: shown("floating"),
      disclosure: shown("disclosure"),
      bell: shown("bell"),
      sailing: el("map")?.getAttribute("data-sailing") ?? null,
      scene: scene ? (scene.getAttribute("data-testid") ?? "").slice("scene-".length) : null,
      sceneShown: shownEl(scene),
      done: activity?.getAttribute("data-done") === "true",
      step: activity?.getAttribute("data-step") ?? null,
      choose: { solo: shown("choose-solo"), companion: shown("choose-companion"), group: shown("choose-group") },
      moveSolo: shown("move-solo"),
      tap: shown("step-tap"),
      stepChoose: shownEl(q('[data-testid^="step-choose-"]')),
    };
  });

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
    const s = await look(page);

    // a finished goal counts at once, even if a moment covers it now
    if (goals.length > 0 && s.scene === goals[0] && s.done) goals.shift();

    if (s.invitation) {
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
          { message: "focus on the invitation's question" },
        )
        .toBe("invite-text");
      await click(page, policy.accept ? "invite-accept" : "invite-decline");
      continue;
    }
    if (s.decision) {
      const { options, decided } = s.decision;
      if (decided && policy.suggest && !followed.has(options)) {
        followed.add(options);
        goals.unshift(decided); // follow the group
      } else if (!decided && policy.suggest) await click(page, "suggest-0");
      else await page.waitForTimeout(300); // the group decides
      continue;
    }
    if (s.floatTest) {
      await click(page, policy.float === "group" ? "float-group" : "float-alone");
      continue;
    }
    if (s.floating) {
      await page.waitForTimeout(300); // the lantern floats for 30 s whatever was chosen
      continue;
    }
    if (s.disclosure) return;
    if (s.bell || s.sailing) {
      await page.waitForTimeout(300);
      continue;
    }

    if (s.sceneShown) {
      if (s.scene !== goals[0]) {
        await click(page, "back-to-boat");
        continue;
      }
      if (s.choose[policy.spot]) {
        await click(page, `choose-${policy.spot}`);
        continue;
      }
      if (s.done) {
        goals.shift(); // the same dock twice in a row: it counts for both, as it always has
        await click(page, "back-to-boat");
        continue;
      }
      if (policy.invite && !invited && s.moveSolo && s.step !== "choose-spot") {
        if (await click(page, "move-solo")) {
          // whoever is moored here by schedule (nobody, some days: then there is nothing to log)
          const nearby = page.locator('.nearby[data-testid^="invite-"]').first();
          if (
            await nearby.waitFor({ timeout: 3_000 }).then(
              () => true,
              () => false,
            )
          )
            await nearby.click({ timeout: 3_000 }).catch(() => {});
          invited = true;
          continue;
        }
      }
      if (s.tap) await click(page, "step-tap");
      else if (s.stepChoose)
        await page
          .locator('[data-testid^="step-choose-"]')
          .first()
          .click({ timeout: 3_000 })
          .catch(() => {});
      else await page.waitForTimeout(300);
      continue;
    }

    // on the map
    if (policy.endWhenDone && goals.length === 0) {
      await click(page, "end-making");
      continue;
    }
    if (goals.length > 0) {
      if (!(await click(page, `dock-${goals[0]}`))) await page.waitForTimeout(300);
    } else await page.waitForTimeout(300);
  }
  throw new Error("phase A did not end");
}
