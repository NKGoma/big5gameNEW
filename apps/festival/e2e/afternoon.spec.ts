import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type TestInfo } from "@playwright/test";
import type { AnyGameEvent } from "@little-worlds/schema";
import { E2E_CONFIG, SESSION_SPEED, SPEED, playDay, startAfternoon, type Policy } from "./day1.ts";
import { acceptConsent, expectCleanLog, openFestival, waitForServerEvent } from "./helpers.ts";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

const payloads = (events: AnyGameEvent[], type: string) =>
  events.filter((e) => e.type === type).map((e) => e.payload as Record<string, unknown>);

const SOLO: Policy = {
  accept: false,
  suggest: false,
  gathering: "alone",
  finale: "quiet",
  spot: "solo",
  invite: false,
  goals: ["lily_pond", "lanterns"],
};
const SOCIAL: Policy = {
  accept: true,
  suggest: true,
  gathering: "group",
  finale: "crowd",
  spot: "group",
  invite: true,
  goals: ["picnic"],
};

async function session(browser: Browser, testInfo: TestInfo, name: string, policy: Policy) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const study = `e2e_festival_day1_${name}_${Date.now().toString(36)}`;
  await openFestival(page, testInfo, { day: 1, speed: SESSION_SPEED, config: E2E_CONFIG, study, pid: `pid_${name}` });
  await startAfternoon(page);
  const crowd = await playDay(page, policy);
  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  await context.close();
  return { crowd, events };
}

test("F3: a fully solo and a fully social afternoon, side by side, end with identical sunset scenes", async ({
  browser,
}, testInfo) => {
  test.setTimeout(300_000);
  const [solo, social] = await Promise.all([
    session(browser, testInfo, "solo", SOLO),
    session(browser, testInfo, "social", SOCIAL),
  ]);
  expect(solo.crowd).not.toBe("");
  expect(solo.crowd).toBe(social.crowd);

  // solo: every invitation declined, no suggestion, a lantern floated alone, the quiet dock, a quiet finale
  {
    const ev = solo.events;
    expectCleanLog(ev);
    expect(payloads(ev, "invitation_response").map((p) => p.accepted)).toEqual([false, false, false]);
    expect(payloads(ev, "group_decision_response").map((p) => p.choice)).toEqual(["none", "none", "none"]);
    expect(payloads(ev, "group_follow").map((p) => p.followed)).toEqual([false, false, false]);
    expect(payloads(ev, "gathering_response")).toMatchObject([{ joined: "alone" }]);
    expect(payloads(ev, "companion_join")).toEqual([]);
    expect(payloads(ev, "contact_initiate")).toEqual([]);
    expect(payloads(ev, "activity_spot_choose").every((p) => p.configuration === "solo")).toBe(true);
    // the quiet dock's scene was played (to its end, or until the bell; timing depends on the machine)
    const quiet = [
      ...payloads(ev, "quiet_complete").map((p) => p.dockId),
      ...payloads(ev, "activity_leave").map((p) => p.sceneId),
    ];
    expect(quiet).toContain("lily_pond");
    const fin = payloads(ev, "finale_position");
    expect(fin).toHaveLength(1);
    expect(fin[0]).toMatchObject({ position: "quiet" });
    expect(["lily_pond", "willow_bend"]).toContain(fin[0]!.dockId); // the nearest one
    expect(fin[0]!.distanceToCrowd as number).toBeCloseTo(0.26, 2);
  }
  // social: every invitation accepted, a suggestion every time, the group gathering, the crowd at sunset
  {
    const ev = social.events;
    expectCleanLog(ev);
    expect(payloads(ev, "invitation_response").map((p) => p.accepted)).toEqual([true, true, true]);
    const choices = payloads(ev, "group_decision_response").map((p) => p.choice);
    expect(choices).toHaveLength(3);
    expect(choices.every((c) => c === "suggestA" || c === "suggestB")).toBe(true);
    expect(payloads(ev, "group_follow")).toHaveLength(3);
    expect(payloads(ev, "gathering_response")).toMatchObject([{ joined: "group" }]);
    expect(payloads(ev, "sail_to").some((p) => p.source === "auto" && p.destinationId === "square")).toBe(true);
    expect(payloads(ev, "activity_spot_choose")[0]).toMatchObject({ configuration: "group", midActivity: false });
    expect(payloads(ev, "finale_position")).toMatchObject([{ position: "crowd", dockId: "square", distanceToCrowd: 0 }]);
    expect(payloads(ev, "companion_join").some((j) => j.by === "villager")).toBe(true);
  }
  for (const ev of [solo.events, social.events]) {
    const kinds = new Set(payloads(ev, "opportunity_encountered").map((p) => p.kind));
    for (const k of ["invitation", "group_decision", "gathering", "finale"]) expect(kinds.has(k), k).toBe(true);
    expect(payloads(ev, "phase_enter").map((p) => p.phase)).toContain("finale");
    // the frame-rate covariate: one sample per 10 s of active play
    const perf = payloads(ev, "perf_sample");
    expect(perf.length).toBeGreaterThan(0);
    for (const p of perf) expect(p.medianFps as number).toBeGreaterThan(0);
  }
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
  // sunset: the question has the focus, Tab reaches the first place in this participant's order
  await page.getByTestId("end-afternoon").click();
  await expect(page.locator("#finale-text")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("release")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("end-afternoon").click();
  await page.getByTestId("finish").click();

  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expect(payloads(events, "finale_position")).toHaveLength(1);
  expect(payloads(events, "sail_to")[0]).toMatchObject({ destinationId: "lanterns", source: "keyboard" });
  expect(payloads(events, "activity_spot_choose")).toHaveLength(1);
  const offer = payloads(events, "invitation_offer")[0]!;
  const response = payloads(events, "invitation_response")[0]!;
  // Tab from the question reaches the left answer: which one is the participant's counterbalanced order
  expect(response.accepted).toBe(offer.buttonOrder === "accept_first");
});

test("F3: a group decision, the bell, the finale and the release have no WCAG A/AA violations", async ({ page }, testInfo) => {
  test.setTimeout(150_000);
  await openFestival(page, testInfo, { day: 1, speed: SPEED, config: E2E_CONFIG, debug: true });
  await startAfternoon(page);
  const axe = async () => expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  for (let guard = 0; guard < 300; guard++) {
    await page.mouse.move(5 + (guard % 7), 5);
    if (await page.getByTestId("invitation").isVisible()) await page.getByTestId("invite-decline").click();
    if (await page.getByTestId("decision").isVisible()) {
      await expect(page.locator("#decision-text")).toBeFocused();
      await axe();
      await page.getByTestId("suggest-1").click();
      await expect(page.getByTestId("decision")).toHaveAttribute("data-decided", /.+/);
      await expect(page.locator("#decision-text")).toBeFocused(); // the group's answer is read out
      await expect(page.getByTestId("decision")).toBeHidden();
    }
    if (await page.getByTestId("gathering").isVisible()) {
      await expect(page.locator("#gathering-text")).toBeFocused();
      await axe();
      await page.getByTestId("gathering-alone").click();
      await expect(page.getByTestId("floating")).toBeVisible();
      await axe();
      break;
    }
    await page.waitForTimeout(300);
  }
  await expect(page.getByTestId("floating")).toBeHidden({ timeout: 15_000 });
  await page.getByTestId("dock-lily_pond").click();
  await expect(page.getByTestId("scene-lily_pond")).toBeVisible({ timeout: 15_000 });
  await axe();
  for (let i = 0; i < 20 && (await page.getByTestId("invitation").isVisible()); i++)
    await page.getByTestId("invite-decline").click();
  await page.getByTestId("end-afternoon").click();
  await expect(page.locator("#finale-text")).toBeFocused();
  await axe();
  await page.getByTestId("finale-crowd").click();
  await expect(page.getByTestId("release")).toBeVisible({ timeout: 15_000 });
  await axe();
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
