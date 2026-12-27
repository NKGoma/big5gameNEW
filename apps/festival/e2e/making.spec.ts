import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type TestInfo } from "@playwright/test";
import type { AnyGameEvent } from "@little-worlds/schema";
import { fillManifests, finishEvening, playDeliveries } from "./evening.ts";
import { E2E_CONFIG, SESSION_SPEED, SPEED, playMaking, startMaking, type Policy } from "./making.ts";
import { ciTimeout, sideBySide } from "../../../scripts/e2e/shared.ts";
import { acceptConsent, endMaking, expectCleanLog, openFestival, waitForServerEvent } from "./helpers.ts";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

const payloads = (events: AnyGameEvent[], type: string) =>
  events.filter((e) => e.type === type).map((e) => e.payload as Record<string, unknown>);

const SOLO: Policy = {
  accept: false,
  suggest: false,
  spot: "solo",
  invite: false,
  goals: ["lily_pond", "lanterns"],
  float: "alone",
};
const SOCIAL: Policy = {
  accept: true,
  suggest: true,
  spot: "group",
  invite: true,
  goals: ["picnic"],
  float: "group",
};

/** A whole session: phase A by the policy, then the treasurer (keep), phase C and the parade. */
async function session(browser: Browser, testInfo: TestInfo, name: string, policy: Policy, finale: "flotilla" | "quiet_bank") {
  const context = await browser.newContext();
  const page = await context.newPage();
  const study = `e2e_festival_${name}_${Date.now().toString(36)}`;
  await openFestival(page, testInfo, { speed: SESSION_SPEED, config: E2E_CONFIG, study, pid: `pid_${name}` });
  await startMaking(page);
  await playMaking(page, policy);
  await page.getByTestId("disclosure-continue").click();
  await fillManifests(page, "keep");
  const crowd = await playDeliveries(page, "near", finale);
  await page.getByTestId("finish").click();
  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  await context.close();
  return { crowd, events };
}

test("R-F1: a fully solo and a fully social session, side by side, end with identical parades", async ({ browser }, testInfo) => {
  test.setTimeout(ciTimeout(480_000, 4)); // CI: one session after the other, at a few frames per second
  const [solo, social] = await sideBySide(
    () => session(browser, testInfo, "solo", SOLO, "quiet_bank"),
    () => session(browser, testInfo, "social", SOCIAL, "flotilla"),
  );
  expect(solo.crowd).not.toBe("");
  expect(solo.crowd).toBe(social.crowd);

  // solo: every invitation declined, no suggestion, the quiet dock, solo spots
  {
    const ev = solo.events;
    expectCleanLog(ev);
    expect(payloads(ev, "invitation_response").map((p) => p.accepted)).toEqual([false, false, false]);
    expect(payloads(ev, "group_decision_response").map((p) => p.choice)).toEqual(["none", "none", "none"]);
    expect(payloads(ev, "group_follow").map((p) => p.followed)).toEqual([false, false, false]);
    expect(payloads(ev, "companion_join")).toEqual([]);
    expect(payloads(ev, "contact_initiate")).toEqual([]);
    expect(payloads(ev, "activity_spot_choose").every((p) => p.configuration === "solo")).toBe(true);
    // the quiet dock's scene was played (to its end, or until the bell; timing depends on the machine)
    const quiet = [
      ...payloads(ev, "quiet_complete").map((p) => p.dockId),
      ...payloads(ev, "activity_leave").map((p) => p.sceneId),
    ];
    expect(quiet).toContain("lily_pond");
    expect(payloads(ev, "float_test_response").map((p) => p.choice)).toEqual(["alone"]);
    expect(payloads(ev, "finale_position").map((p) => p.position)).toEqual(["quiet_bank"]);
    // pieces only from quiet spots and solo spots
    for (const p of payloads(ev, "lantern_piece")) expect(p.configuration).toBe("solo");
  }
  // social: every invitation accepted, a suggestion every time, group spots, a passer-by invited
  {
    const ev = social.events;
    expectCleanLog(ev);
    expect(payloads(ev, "invitation_response").map((p) => p.accepted)).toEqual([true, true, true]);
    const choices = payloads(ev, "group_decision_response").map((p) => p.choice);
    expect(choices).toHaveLength(3);
    expect(choices.every((c) => c === "suggestA" || c === "suggestB")).toBe(true);
    expect(payloads(ev, "group_follow")).toHaveLength(3);
    expect(payloads(ev, "activity_spot_choose")[0]).toMatchObject({ configuration: "group", midActivity: false });
    expect(payloads(ev, "companion_join").some((j) => j.by === "villager")).toBe(true);
    expect(payloads(ev, "float_test_response").map((p) => p.choice)).toEqual(["group"]);
    expect(payloads(ev, "finale_position").map((p) => p.position)).toEqual(["flotilla"]);
  }
  for (const ev of [solo.events, social.events]) {
    // both finish with a complete lantern (made, or finished by the lantern makers at the bell)
    const complete = payloads(ev, "lantern_complete");
    expect(complete).toHaveLength(1);
    expect(complete[0]!.pieces).toBe(4);
    const made = payloads(ev, "lantern_piece").filter((p) => p.isNew).length;
    expect((complete[0]!.autoCompleted as number) + Math.min(made, 4)).toBe(4);
    const kinds = new Set(payloads(ev, "opportunity_encountered").map((p) => p.kind));
    for (const k of ["invitation", "group_decision", "float_test"]) expect(kinds.has(k), k).toBe(true);
    // the float test: offered once, answered once, the same stamp whatever the answer
    expect(payloads(ev, "float_test_offer")).toHaveLength(1);
    const floatResponse = payloads(ev, "float_test_response")[0]!;
    expect(floatResponse.buttonOrder).toBe(payloads(ev, "float_test_offer")[0]!.buttonOrder);
    // group decisions offer two stalls that still lack their piece, unless the fallback was needed
    for (const o of payloads(ev, "group_decision_offer")) expect(typeof o.bothUseful).toBe("boolean");
    expect(payloads(ev, "phase_start").map((p) => p.phase)).toEqual(["customize", "making", "treasurer", "delivery", "parade"]);
    // the bell: the boat sailed itself to the treasurer's boat, unless it was already docked there
    expect(payloads(ev, "making_end")).toHaveLength(1);
    const bell = ev.findIndex((e) => e.type === "making_end");
    const docks = ev.slice(0, bell).filter((e) => e.type === "dock_arrive" || e.type === "dock_leave");
    const last = docks.at(-1);
    const atTreasurer = last?.type === "dock_arrive" && (last.payload as { dockId: string }).dockId === "railway";
    const sailed = payloads(ev, "sail_to").some((p) => p.source === "auto" && p.destinationId === "railway");
    expect(sailed || atTreasurer).toBe(true);
    // phase C: every delivered box lights its dock; the finale asked once
    expect(payloads(ev, "canal_lit").map((p) => p.crateId)).toEqual(payloads(ev, "delivery_complete").map((p) => p.crateId));
    expect(kinds.has("finale")).toBe(true);
    // the frame-rate covariate: one sample per 10 s of active play
    const perf = payloads(ev, "perf_sample");
    expect(perf.length).toBeGreaterThan(0);
    for (const p of perf) expect(p.medianFps as number).toBeGreaterThan(0);
  }
});

test("F2: keyboard only: destinations, spots, the activity and the invitation", async ({ page }, testInfo) => {
  test.setTimeout(ciTimeout(120_000, 3));
  const { study } = await openFestival(page, testInfo, { speed: SPEED, debug: true });
  await acceptConsent(page);
  await page.keyboard.press("Enter"); // Begin has the focus
  await expect(page.getByTestId("ready")).toBeFocused();
  await page.keyboard.press("Enter");
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press("Tab");
    if (await page.getByTestId("dock-lanterns").evaluate((el) => el.ownerDocument.activeElement === el)) break;
  }
  await page.keyboard.press("Enter");
  await expect(page.locator("#scene-title")).toBeFocused({ timeout: ciTimeout(10_000, 3) });
  await page.keyboard.press("Tab"); // the first spot in this participant's order
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("step-tap")).toBeFocused();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Enter");
  // the invitation arrives at the next pause; focus on the question, then Tab to an answer
  await expect(page.getByTestId("invitation")).toBeVisible({ timeout: ciTimeout(30_000, 3) });
  await expect(page.locator("#invite-text")).toBeFocused();
  await page.keyboard.press("Enter"); // Enter on the question answers nothing
  await expect(page.getByTestId("invitation")).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("invitation")).toBeHidden();
  await endMaking(page);
  await finishEvening(page);

  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expect(payloads(events, "sail_to")[0]).toMatchObject({ destinationId: "lanterns", source: "keyboard" });
  expect(payloads(events, "activity_spot_choose")).toHaveLength(1);
  const offer = payloads(events, "invitation_offer")[0]!;
  const response = payloads(events, "invitation_response")[0]!;
  // Tab from the question reaches the left answer: which one is the participant's counterbalanced order
  expect(response.accepted).toBe(offer.buttonOrder === "accept_first");
});

test("F3: a group decision, a quiet scene and the bell have no WCAG A/AA violations", async ({ page }, testInfo) => {
  test.setTimeout(ciTimeout(150_000, 3));
  await openFestival(page, testInfo, { speed: SPEED, config: E2E_CONFIG, debug: true });
  await startMaking(page);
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
      break;
    }
    await page.waitForTimeout(300);
  }
  await page.getByTestId("dock-lily_pond").click();
  await expect(page.getByTestId("scene-lily_pond")).toBeVisible({ timeout: ciTimeout(15_000, 3) });
  await axe();
  for (let i = 0; i < 20 && (await page.getByTestId("invitation").isVisible()); i++)
    await page.getByTestId("invite-decline").click();
  await page.getByTestId("end-making").click();
  await expect(page.getByTestId("bell")).toBeVisible();
  await axe();
});

test("R-F3: the float test by keyboard; the dialog and the floating scene have no WCAG A/AA violations", async ({
  page,
}, testInfo) => {
  test.setTimeout(ciTimeout(150_000, 3));
  const { study } = await openFestival(page, testInfo, { speed: SPEED, config: E2E_CONFIG, debug: true });
  await startMaking(page);
  const axe = async () => expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  for (let guard = 0; guard < 400 && !(await page.getByTestId("float-test").isVisible()); guard++) {
    await page.mouse.move(5 + (guard % 7), 5);
    if (await page.getByTestId("invitation").isVisible()) await page.getByTestId("invite-decline").click();
    await page.waitForTimeout(300); // decisions are left to the group
  }
  const dialog = page.getByTestId("float-test");
  await expect(dialog).toBeVisible();
  await expect(page.locator("#float-test-text")).toBeFocused();
  await axe();
  // Tab from the question reaches the left answer, which is the participant's counterbalanced order
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("floating")).toBeVisible();
  await axe();
  await expect(page.getByTestId("floating")).toBeHidden({ timeout: ciTimeout(30_000, 3) });
  await expect(page.getByTestId("lantern-hud")).toHaveAttribute("data-floated", "true");
  await expect(page.getByTestId("float-stamp")).toBeVisible();
  await endMaking(page);
  await finishEvening(page);
  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  const offer = payloads(events, "float_test_offer")[0]!;
  const response = payloads(events, "float_test_response")[0]!;
  expect(response.choice).toBe(offer.buttonOrder === "social_first" ? "group" : "alone");
  expect(payloads(events, "opportunity_encountered").some((p) => p.kind === "float_test")).toBe(true);
});

test("F2: the scene, the activity with a passer-by, and the invitation have no WCAG A/AA violations", async ({
  page,
}, testInfo) => {
  test.setTimeout(ciTimeout(120_000, 3));
  // the invitation comes by the clock: on a slow runner the scans before it take longer than that at the usual speed
  await openFestival(page, testInfo, { speed: process.env.CI ? 1 : SPEED });
  await startMaking(page);
  await page.getByTestId("dock-lanterns").click();
  await expect(page.getByTestId("spots")).toBeVisible({ timeout: ciTimeout(10_000, 3) });
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  await page.getByTestId("choose-solo").click();
  await expect(page.locator('[data-testid="invite-aki"]')).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  // the mouse moves meanwhile: the clock of the evening stands still for a player who is away
  let moved = 0;
  await expect
    .poll(
      async () => {
        await page.mouse.move(5 + (moved++ % 7), 5);
        return page.getByTestId("invitation").isVisible();
      },
      { timeout: ciTimeout(30_000, 4), intervals: [500] },
    )
    .toBe(true);
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  await page.getByTestId("invite-accept").click();
  await expect(page.getByTestId("companions")).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
});
