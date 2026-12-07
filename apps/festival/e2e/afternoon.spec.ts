import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type { AnyGameEvent } from "@little-worlds/schema";
import { acceptConsent, expectCleanLog, openFestival, waitForServerEvent } from "./helpers.ts";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/**
 * Day 1 at 6× the afternoon clock: invitations at about 15, 55 and 80 s, sunset at about 100 s of
 * play, so one activity (≈ 61 s, never sped up) fits before sunset.
 */
const SPEED = 6;

async function startAfternoon(page: Page) {
  await acceptConsent(page);
  await page.getByRole("button", { name: "Begin" }).click();
  await page.getByTestId("ready").click();
  await expect(page.getByTestId("map")).toHaveAttribute("data-docked", "square");
}

async function answerIfAsked(page: Page, accept: boolean) {
  const dialog = page.getByTestId("invitation");
  if (await dialog.isVisible()) {
    await expect(page.locator("#invite-text")).toBeFocused(); // focus starts on the question
    await page.getByTestId(accept ? "invite-accept" : "invite-decline").click();
    await expect(dialog).toBeHidden();
  }
}

/** Plays the open activity to its end the same way every time (taps, the first option, watching). */
async function playActivity(page: Page, opts: { accept: boolean; onTick?: () => Promise<void> }) {
  const activity = page.getByTestId("activity");
  for (let guard = 0; guard < 400; guard++) {
    await answerIfAsked(page, opts.accept);
    if (await page.getByTestId("sunset").isVisible()) throw new Error("the sunset came before the activity ended");
    if ((await activity.getAttribute("data-done", { timeout: 2_000 })) === "true") return;
    await opts.onTick?.();
    const tap = page.getByTestId("step-tap");
    const choose = page.locator('[data-testid^="step-choose-"]').first();
    // short timeouts: an invitation may cover the activity at any moment, then it is answered first
    if (await tap.isVisible()) await tap.click({ timeout: 1_000 }).catch(() => {});
    else if (await choose.isVisible()) await choose.click({ timeout: 1_000 }).catch(() => {});
    else await page.waitForTimeout(400);
  }
  throw new Error("the activity did not end");
}

async function waitForSunset(page: Page, accept: boolean) {
  for (let guard = 0; guard < 200; guard++) {
    await answerIfAsked(page, accept);
    if (await page.getByTestId("sunset").isVisible()) return;
    await page.mouse.move(10 + (guard % 5), 10); // stay active
    await page.waitForTimeout(500);
  }
  throw new Error("no sunset");
}

const payloads = (events: AnyGameEvent[], type: string) =>
  events.filter((e) => e.type === type).map((e) => e.payload as Record<string, unknown>);

test("F2: a fully solo afternoon: solo spot, every invitation declined, nobody invited, then sunset", async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  const { study } = await openFestival(page, testInfo, { day: 1, speed: SPEED });
  await startAfternoon(page);
  await page.getByTestId("dock-lanterns").click();
  await expect(page.getByTestId("scene-lanterns")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator("#scene-title")).toBeFocused(); // no spot preselected
  await page.getByTestId("choose-solo").click();
  await expect(page.getByTestId("player-figure")).toBeVisible();
  await playActivity(page, { accept: false });
  await expect(page.getByTestId("again")).toBeVisible();
  await waitForSunset(page, false);
  await page.getByTestId("finish").click();

  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  expect(payloads(events, "invitation_offer").map((p) => p.inviteId)).toEqual([1, 2, 3]);
  expect(payloads(events, "invitation_response").map((p) => p.accepted)).toEqual([false, false, false]);
  expect(payloads(events, "companion_join")).toEqual([]);
  expect(payloads(events, "contact_initiate")).toEqual([]);
  expect(payloads(events, "activity_spot_choose")).toEqual([
    { activityId: "lanterns", configuration: "solo", occupantsIds: [], midActivity: false },
  ]);
  expect(payloads(events, "activity_complete")).toMatchObject([
    { activityId: "lanterns", configuration: "solo", switched: false },
  ]);
  const kinds = payloads(events, "opportunity_encountered").map((p) => p.kind);
  expect(kinds.filter((k) => k === "invitation")).toHaveLength(3);
  expect(kinds).toContain("spot_choice");
  expect(kinds).toContain("contact_initiation"); // a villager was nearby, and the player did not invite
  expect(payloads(events, "position_sample").length).toBeGreaterThan(2);
});

test("F2: a fully social afternoon: group spot, every invitation accepted, a nearby villager invited, then sunset", async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  const { study } = await openFestival(page, testInfo, { day: 1, speed: SPEED });
  await startAfternoon(page);
  await page.getByTestId("dock-picnic").click();
  await expect(page.getByTestId("scene-picnic")).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("choose-group").click();
  await expect(page.getByTestId("occupant-picnic_2")).toBeVisible();
  // the free spot is always there: move over mid-activity, then invite whoever is nearby
  await page.getByTestId("step-tap").click();
  await page.getByTestId("move-solo").click();
  await expect(page.getByTestId("spot-solo").getByTestId("player-figure")).toBeVisible();
  const nearby = page
    .locator('[data-testid^="invite-"]:not([data-testid^="invite-accept"]):not([data-testid^="invite-decline"])')
    .first();
  await nearby.waitFor();
  await nearby.click();
  await expect(page.getByTestId("companions")).toBeVisible();
  await playActivity(page, { accept: true });
  // companions stay for one activity
  await expect(page.getByTestId("companions")).toBeHidden();
  await page.getByTestId("again").click();
  await expect(page.getByTestId("spots")).toBeVisible();
  await waitForSunset(page, true);
  await page.getByTestId("finish").click();

  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  expect(payloads(events, "invitation_response").map((p) => p.accepted)).toEqual([true, true, true]);
  const spots = payloads(events, "activity_spot_choose");
  expect(spots[0]).toMatchObject({ configuration: "group", midActivity: false });
  expect(spots[1]).toMatchObject({ configuration: "solo", midActivity: true });
  expect(payloads(events, "contact_initiate")).toHaveLength(1);
  expect(payloads(events, "activity_complete")).toMatchObject([{ activityId: "picnic", configuration: "group", switched: true }]);
  const joins = payloads(events, "companion_join");
  expect(joins[0]).toMatchObject({ by: "player" });
  expect(joins.some((j) => j.by === "villager")).toBe(true);
  expect(payloads(events, "companion_leave").every((l) => l.by === "villager")).toBe(true);
});

test("F2: keyboard only: destinations, spots, the activity and the invitation", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const { study } = await openFestival(page, testInfo, { day: 1, speed: SPEED, debug: true });
  await acceptConsent(page);
  await page.keyboard.press("Enter"); // Begin has the focus
  await expect(page.getByTestId("ready")).toBeFocused();
  await page.keyboard.press("Enter");
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press("Tab");
    if (await page.getByTestId("dock-lanterns").evaluate((el) => el.ownerDocument.activeElement === el)) break;
  }
  await page.keyboard.press("Enter");
  await expect(page.locator("#scene-title")).toBeFocused({ timeout: 10_000 });
  await page.keyboard.press("Tab"); // the first spot in this participant's order
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("step-tap")).toBeFocused();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Enter");
  // the invitation arrives at the next pause; focus on the question, then Tab to an answer
  await expect(page.getByTestId("invitation")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#invite-text")).toBeFocused();
  await page.keyboard.press("Enter"); // Enter on the question answers nothing
  await expect(page.getByTestId("invitation")).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("invitation")).toBeHidden();
  await page.getByTestId("end-afternoon").click();
  await page.getByTestId("finish").click();

  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expect(payloads(events, "sail_to")[0]).toMatchObject({ destinationId: "lanterns", source: "keyboard" });
  expect(payloads(events, "activity_spot_choose")).toHaveLength(1);
  const offer = payloads(events, "invitation_offer")[0]!;
  const response = payloads(events, "invitation_response")[0]!;
  // Tab from the question reaches the left answer: which one is the participant's counterbalanced order
  expect(response.accepted).toBe(offer.buttonOrder === "accept_first");
});

test("F2: the scene, the activity with a passer-by, and the invitation have no WCAG A/AA violations", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await openFestival(page, testInfo, { day: 1, speed: SPEED });
  await startAfternoon(page);
  await page.getByTestId("dock-lanterns").click();
  await expect(page.getByTestId("spots")).toBeVisible({ timeout: 10_000 });
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  await page.getByTestId("choose-solo").click();
  await expect(page.locator('[data-testid="invite-aki"]')).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  await expect(page.getByTestId("invitation")).toBeVisible({ timeout: 30_000 });
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  await page.getByTestId("invite-accept").click();
  await expect(page.getByTestId("companions")).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
});
