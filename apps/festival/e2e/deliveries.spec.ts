import AxeBuilder from "@axe-core/playwright";
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser, type Page, type TestInfo } from "@playwright/test";
import type { AnyGameEvent } from "@little-worlds/schema";
import { EVENING_SPEED, fillManifests, playDeliveries, toTreasurer } from "./evening.ts";
import { ciTimeout, sideBySide } from "../../../scripts/e2e/shared.ts";
import { DATA_DIR, expectCleanLog, openFestival, waitForServerEvent } from "./helpers.ts";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const ROOT = join(import.meta.dirname, "..", "..", "..");
const payloads = (events: AnyGameEvent[], type: string) =>
  events.filter((e) => e.type === type).map((e) => e.payload as Record<string, unknown>);

async function session(browser: Browser, testInfo: TestInfo, study: string, policy: "keep" | "give") {
  const context = await browser.newContext();
  const page = await context.newPage();
  await openFestival(page, testInfo, { speed: EVENING_SPEED, debug: true, study, pid: `pid_${policy}` });
  await toTreasurer(page);
  await fillManifests(page, policy);
  const parade = await playDeliveries(page, policy);
  const summary = page.getByTestId("summary");
  await expect(summary).toBeVisible();
  const shown = {
    self: Number(await summary.getAttribute("data-self")),
    other: Number(await summary.getAttribute("data-other")),
  };
  await page.getByTestId("finish").click();
  const events = (await waitForServerEvent(study, (e) => e.type === "session_end" && e.participantId === `pid_${policy}`)).filter(
    (e) => e.participantId === `pid_${policy}`,
  );
  await context.close();
  return { parade, shown, events };
}

/** The payout CSV of a study, by participant (analysis/festival_payouts.py). */
function payoutCsv(study: string): Record<string, Record<string, string>> {
  const dir = join(DATA_DIR, study);
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".ndjson"))
    .map((f) => join(dir, f));
  const csv = execFileSync("python3", [join(ROOT, "analysis", "festival_payouts.py"), ...files, "--seed", "1"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  const [head, ...lines] = csv.trim().split("\n");
  const cols = head!.split(",");
  return Object.fromEntries(
    lines.map((l) => {
      const cells = l.split(",");
      const r = Object.fromEntries(cols.map((c, i) => [c, cells[i] ?? ""]));
      return [r.participant_id!, r];
    }),
  );
}

test('F6: a "keep everything" and a "give everything" evening, side by side: identical parades, correct payouts', async ({
  browser,
}, testInfo) => {
  test.setTimeout(ciTimeout(300_000, 4)); // CI: one session after the other, at a few frames per second
  const study = `e2e_festival_evening_${Date.now().toString(36)}`;
  const [keep, give] = await sideBySide(
    () => session(browser, testInfo, study, "keep"),
    () => session(browser, testInfo, study, "give"),
  );
  expect(keep.parade).not.toBe("");
  expect(keep.parade).toBe(give.parade);

  for (const [run, want] of [
    [keep, "self"],
    [give, "other"],
  ] as const) {
    const ev = run.events;
    expectCleanLog(ev);
    const done = payloads(ev, "delivery_complete");
    expect(done.length).toBeGreaterThanOrEqual(1);
    expect(done.every((p) => p.beneficiary === want)).toBe(true);
    // every menu came from the schedule in order; every choice was a crate for `want`
    const menus = payloads(ev, "delivery_menu_shown").map((p) => p.menuId as number);
    expect(menus[0]).toBe(1);
    const choices = payloads(ev, "delivery_choice");
    expect(choices.map((c) => c.menuId)).toEqual(choices.map((_, i) => i + 1));
    // the summary: the paid manifest plus the crates delivered (a crate aboard at sunset included)
    const paid = payloads(ev, "svo_paid_item")[0]!;
    const sum = (b: string) => done.filter((p) => p.beneficiary === b).reduce((s, p) => s + (p.tokens as number), 0);
    expect(run.shown).toEqual({ self: (paid.self as number) + sum("self"), other: (paid.other as number) + sum("other") });
    expect(payloads(ev, "bonus_summary")).toEqual([{ selfTokens: run.shown.self, otherTokens: run.shown.other }]);
    const phases = payloads(ev, "phase_enter").map((p) => p.phase);
    expect(phases).toEqual(["intro", "customize", "making", "treasurer", "delivery", "parade", "summary", "end"]);
  }
  // self and other trips out of the trading dock: sailing time depends on the dock only
  const trip = (ev: AnyGameEvent[]) =>
    Object.fromEntries(
      payloads(ev, "sail_to")
        .filter((p) => p.destinationId !== "railway")
        .map((p) => [p.destinationId as string, p.travelMs as number]),
    );
  const [tk, tg] = [trip(keep.events), trip(give.events)];
  for (const dock of Object.keys(tk)) if (dock in tg) expect(tk[dock]).toBe(tg[dock]);

  // the payout script: each is the other's recipient
  const p = payoutCsv(study);
  expect(Number(p.pid_keep!.own_tokens)).toBe(keep.shown.self);
  expect(Number(p.pid_give!.gave_tokens)).toBe(give.shown.other);
  expect(p.pid_keep!.recipient_id).toBe("pid_give");
  expect(p.pid_give!.recipient_id).toBe("pid_keep");
  expect(Number(p.pid_keep!.received_tokens)).toBe(give.shown.other);
  expect(Number(p.pid_give!.received_tokens)).toBe(keep.shown.other);
  expect(Number(p.pid_keep!.total_tokens)).toBe(keep.shown.self + give.shown.other);
  expect(Number(p.pid_give!.total_tokens)).toBe(give.shown.self + keep.shown.other);
});

test("F6: keyboard only: a crate, the marked dock, back to the treasurer's boat, rest, sunset", async ({ page }, testInfo) => {
  test.setTimeout(ciTimeout(150_000, 3));
  const { study } = await openFestival(page, testInfo, { debug: true });
  await toTreasurer(page);
  await fillManifests(page, "keep");
  const tabTo = async (selector: string) => {
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      if (await page.locator(`${selector}:focus`).count()) return;
    }
    throw new Error(`could not Tab to ${selector}`);
  };
  // the menu: focus on its title, nothing chosen
  await expect(page.getByTestId("menu")).toBeVisible();
  await expect(page.locator("#menu-title")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("menu")).toBeVisible();
  // the near crate (any beneficiary): a short trip
  const near = page.locator('[data-testid^="crate-"][data-distance="near"]');
  const nearId = await near.getAttribute("data-testid");
  await tabTo(`[data-testid="${nearId}"]`);
  await page.keyboard.press("Enter");
  const dock = await page.getByTestId("cargo").getAttribute("data-dock");
  await tabTo(`[data-testid="dock-${dock}"]`);
  await expect(page.getByTestId(`dock-${dock}`)).toHaveAttribute("data-marked", "true");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("delivered")).toBeVisible({ timeout: ciTimeout(30_000, 3) });
  await tabTo('[data-testid="dock-railway"]');
  await page.keyboard.press("Enter");
  await expect(page.locator("#menu-title")).toBeFocused({ timeout: ciTimeout(30_000, 3) });
  await tabTo('[data-testid="rest"]');
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("resting")).toBeVisible();
  await tabTo('[data-testid="end-deliveries"]');
  await page.keyboard.press("Enter"); // sunset
  // the finale question: focus on the line, Tab to the left answer (the participant's order)
  await expect(page.getByTestId("finale")).toBeVisible();
  await expect(page.locator("#finale-text")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("parade")).toBeVisible();
  await tabTo('[data-testid="end-deliveries"]');
  await page.keyboard.press("Enter"); // the debug control again: skip the parade
  await expect(page.getByTestId("parade-done")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("finish")).toBeFocused();
  await page.keyboard.press("Enter");
  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  expect(payloads(events, "delivery_choice").map((c) => c.choice === "rest")).toEqual([false, true]);
  expect(payloads(events, "delivery_complete")).toHaveLength(1);
  expect(payloads(events, "delivery_rest_end")).toMatchObject([{ bySunset: true }]);
  // the crate lit its dock; the finale answer is the left one of the participant's order
  expect(payloads(events, "canal_lit")).toHaveLength(1);
  const finale = payloads(events, "finale_position")[0]!;
  expect(finale.position).toBe(finale.buttonOrder === "social_first" ? "flotilla" : "quiet_bank");
  // the boat's own sail to the treasurer at the bell is "auto"; phase C's trips were by keyboard
  expect(payloads(events, "sail_to").map((p) => p.source)).toEqual(["auto", "keyboard", "keyboard"]);
});

test("F6: the deliveries map, a menu, a crate aboard and the parade have no WCAG A/AA violations", async ({ page }, testInfo) => {
  await openFestival(page, testInfo, { debug: true });
  await toTreasurer(page);
  await fillManifests(page, "give");
  const axe = async () => expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);
  await expect(page.getByTestId("menu")).toBeVisible();
  await axe();
  await page.getByTestId("crate-0").click();
  await expect(page.getByTestId("cargo")).toBeVisible();
  await axe();
  await page.getByTestId("end-deliveries").click();
  await expect(page.getByTestId("finale")).toBeVisible();
  await expect(page.getByTestId("all-lit")).toBeVisible();
  await axe();
  await page.getByTestId("finale-quiet_bank").click();
  await expect(page.getByTestId("parade")).toBeVisible();
  await expect(page.getByTestId("parade-lantern")).toBeVisible();
  await axe();
  await skipDeliveriesFromParade(page);
});

async function skipDeliveriesFromParade(page: Page) {
  await page.getByTestId("end-deliveries").click();
  await page.getByTestId("parade-done").click();
  await expect(page.getByTestId("summary")).toBeVisible();
}
