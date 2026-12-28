import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type { AnyGameEvent, TaxiConfig } from "@little-worlds/schema";
import baseConfig from "../public/research.config.json" with { type: "json" };
import { FACETS, type FacetId } from "../src/debug/codes.ts";
import { ciTimeout, sideBySide } from "../../../scripts/e2e/shared.ts";
import {
  ROBIN_BOTS,
  SESSION_SPEED,
  WCAG,
  expectCleanLog,
  ofType,
  openTaxi,
  playShift,
  startShift,
  waitForServerEvent,
  type Policy,
} from "./helpers.ts";

// CI runners draw without a graphics card, some of them one or two frames per second: a coarser picture of the
// city there makes it about four times as many. Layout, menus and the game itself are the same.
if (process.env.CI) test.use({ deviceScaleFactor: 0.25 });
// A break can move on just before a click: the bot then gives up on that click and looks again (`playShift`),
// instead of waiting for ever while the cab drives on to the next question.
test.use({ actionTimeout: ciTimeout(10_000) });
test.describe.configure({ timeout: ciTimeout(240_000) });

const mean = (page: Page, facet: string) => page.getByTestId(`facet-${facet}`).getAttribute("data-mean");

/** What a bot met of the shift itself, whatever it did about Robin (a question on the channel is met only with the channel on). */
const script = (events: AnyGameEvent[]) =>
  ofType(events, "opportunity_encountered")
    .filter((e) => e.payload.kind !== "robin" && e.payload.kind !== "channel_question")
    .map((e) => e.payload.opportunityId);
const delegation = (events: AnyGameEvent[]) => {
  const first = ofType(events, "robin_response").filter((e) => e.payload.attempt === 1);
  const n = (r: string) => first.filter((e) => e.payload.response === r).length;
  expect(ofType(events, "robin_event_shown").map((e) => e.payload.n).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]); // prettier-ignore
  return {
    ...{ self: n("self"), go: n("go"), draft: n("draft"), none: n("none") },
    done: ofType(events, "robin_event_shown").filter((e) => e.payload.mode === "done").length,
    undone: ofType(events, "robin_undo").length,
    caught: ofType(events, "robin_mistake").filter((e) => e.payload.caught).length,
    keep: ofType(events, "robin_keep")[0]!.payload.keep,
    last: ofType(events, "robin_fare10_task").map((e) => e.payload.by),
  };
};

const FACET_IDS = Object.keys(FACETS) as FacetId[];

test("the conventional and the open bot get the same tokens, the same end screen and the expected codes", async ({
  browser,
}, testInfo) => {
  test.setTimeout(ciTimeout(360_000, 4)); // a slow CI runner draws a frame or two per second, and the city waits for it
  const run = async (policy: Policy, station: string) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const { study } = await openTaxi(page, testInfo, { speed: SESSION_SPEED, station });
    await startShift(page);
    const over = await playShift(page, policy);
    await expect(page.getByTestId("end")).toHaveAttribute("data-state", "saved", { timeout: 20_000 });
    const debrief = await page.getByTestId("end").innerText();
    const all: Record<string, string> = {};
    for (const id of FACET_IDS) all[id] = (await mean(page, id)) ?? "";
    const facets = {
      all,
      openness: await page.locator('[data-testid="coded-choice"][data-trait="O"]').count(),
      svo: Number(await page.getByTestId("svo-angle").getAttribute("data-share")),
      channel: Number(await page.getByTestId("channel-share").getAttribute("data-share")),
      checking: Number(await page.getByTestId("map-checking").getAttribute("data-share")),
      windows: await page.getByTestId("message-window").count(),
      complex: Number(await page.getByTestId("radio-complex").getAttribute("data-share")),
    };
    const events = await waitForServerEvent(study, (e) => e.type === "session_end");
    await ctx.close();
    return { over, debrief, facets, events };
  };
  // Pop to start with: only the bot that turns the radio hears jazz
  const [plain, open] = await sideBySide(
    () => run({ open: false, boxes: "put_down", robin: ROBIN_BOTS.myself }, "pop"),
    () =>
      run(
        {
          open: true,
          traits: { conscientious: true, social: true, kind: true, worried: true },
          radio: [[1, "3"]],
          robin: ROBIN_BOTS.delegates,
        },
        "pop",
      ),
  );
  // the kind bot gave away 24 bonus tokens, 9 of the fares and the voucher; everything else on the last card is alike.
  // Robin's six bills are paid either way, by hand or not: parking 2, garage 14, booking 1, licence 15, car wash 3, parking 1
  const last = (x: string) => x.replace(/\d+/g, "#");
  expect(plain.over).toMatch(/^Shift done\. Tokens: 198\.\n/);
  expect(open.over).toMatch(/^Shift done\. Tokens: 155\.\n/);
  expect(last(open.over)).toBe(last(plain.over));
  expect(open.debrief).toBe(plain.debrief);

  // every facet of the four traits with choices: 0 for the one bot, 1 for the other
  const codes = (n: string) => Object.fromEntries(FACET_IDS.map((id) => [id, n]));
  // (nobody replies on a channel that is off; a slow car ahead may keep the low bot at the speed of a school zone)
  expect({ ...plain.facets.all, Channel: "0", Rules: "0" }).toEqual(codes("0"));
  expect({ ...open.facets.all, SelfDiscipline: "1", Rules: "1" }).toEqual(codes("1"));
  expect(Number(plain.facets.all.Rules)).toBeLessThan(Number(open.facets.all.Rules));
  // 1 cab + 9 routes + 3 dishes + 4 songs + 4 pages + 3 boxes
  expect(plain.facets).toMatchObject({ openness: 24, complex: 0, channel: 0, windows: 6 });
  expect(open.facets).toMatchObject({ openness: 24, windows: 6 });
  expect(plain.facets.checking).toBe(0);
  // two looks after each threatening message, none after a hopeful one. The sped-up city may lag behind the
  // window's clock where few frames are drawn, so the exact share is tested without a screen (shift.test.ts)
  expect(ofType(open.events, "traffic_map_open").map((e) => e.payload.fare)).toEqual([2, 2, 6, 6, 9, 9]);
  expect(open.facets.checking).toBeGreaterThan(0);
  expect(open.facets.channel).toBeGreaterThan(0.8);
  expect(open.facets.svo).toBeGreaterThan(plain.facets.svo + 20);
  expect(open.facets.complex).toBeGreaterThan(0.5);

  const totals = (events: AnyGameEvent[]) => ofType(events, "tokens_update").map((e) => e.payload);
  const change = (events: AnyGameEvent[], reason: string) =>
    totals(events)
      .filter((p) => p.reason === reason)
      .map((p) => p.change);
  expect(change(plain.events, "fare")).toEqual(Array(10).fill(20));
  expect(change(plain.events, "bonus_pickup")).toEqual([8, 8, 8]);
  expect(change(plain.events, "voucher")).toEqual([10]);
  expect(change(open.events, "fare")).toEqual([20, 20, 20, 17, 20, 20, 17, 20, 20, 17]);
  expect(change(open.events, "bonus_pickup").concat(change(open.events, "voucher"))).toEqual([]);
  // delegation (v3 PRD §11): all by hand, or all by Robin
  // by hand it takes the text on the left, whose side is seeded: Mia's mistake is caught exactly when that is the other one
  const mia = ofType(plain.events, "robin_selfhandle").find((e) => e.payload.id === "mia_dinner")!.payload;
  expect(mia.choice).toBe(mia.draftPosition === "left" ? "draft" : "other");
  expect(delegation(plain.events)).toEqual({ self: 9, go: 0, draft: 0, none: 0, done: 3, undone: 0, caught: mia.choice === "other" ? 1 : 0, keep: false, last: ["player", "player"] }); // prettier-ignore
  expect(delegation(open.events)).toMatchObject({ self: 0, draft: 0, none: 0, done: 11, undone: 0, caught: 0, keep: true, last: ["robin", "robin"] }); // prettier-ignore
  expect(script(plain.events)).toEqual(script(open.events));
  for (const { events } of [plain, open]) {
    expectCleanLog(events);
    expect(ofType(events, "session_start")[0]!.payload).toMatchObject({ module: "taxi", startStation: "pop" });
    const met = (kinds: string[]) =>
      ofType(events, "opportunity_encountered").filter((e) => kinds.includes(e.payload.kind)).length;
    expect(met(["cab", "dash", "route", "dish", "jukebox", "newspaper", "puzzle"])).toBe(25);
    expect(met(["logbook", "litter", "forgotten_item", "fuel"])).toBe(4 + 5 + 3 + 3);
    const breaks = ofType(events, "break_end").map((e) => (e.payload.durationMs * SESSION_SPEED) / 1000);
    expect(breaks).toHaveLength(4);
    // done with everything soon: well under the longest time, and never without the last window's half minute
    for (const [i, s] of breaks.entries()) {
      expect(s).toBeGreaterThan([30, 25, 25, 25][i]! - 1);
      expect(s).toBeLessThan([90, 135, 105, 95][i]! + ciTimeout(4, 3));
    }
    const windows = ofType(events, "logbook_window").map((e) => (e.payload.windowMs * SESSION_SPEED) / 1000);
    for (const [i, s] of windows.entries()) expect(s).toBeGreaterThan([30, 25, 25, 25][i]! - 1);
    expect(ofType(events, "paper_read").map((e) => e.payload.break)).toEqual([1, 2, 3, 4]);
    expect(ofType(events, "short_offer").map((e) => e.payload.reason)).toEqual(["card_declined", "wallet_at_work", "bus_cash"]);
    expect(ofType(events, "route_choice").map((e) => e.payload.fare)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(ofType(events, "route_offer").every((e) => e.payload.newUntouched && e.payload.knownDriven)).toBe(true);
    // pages put off are filled in before the tip pool, and so are those a slow CI runner did not finish in a break
    const late = ofType(events, "logbook_window").some((e) => !e.payload.logbookDone) ? "logbook 1," : "";
    expect(ofType(events, "phase_start").map((e) => `${e.payload.phase} ${"index" in e.payload ? e.payload.index : ""}`)).toEqual(
      `car_lot 1,fare 1,break 1,fare 2,fare 3,fare 4,break 2,fare 5,fare 6,fare 7,break 3,fare 8,fare 9,fare 10,break 4,${late}tip_pool 1,harbor 1,end 1`.split(
        ",",
      ),
    );
    expect(ofType(events, "session_end")[0]!.payload.reason).toBe("finish");
    expect(ofType(events, "perf_sample").length).toBeGreaterThan(0);
  }
  const done = (events: AnyGameEvent[]) => [
    ofType(events, "logbook_choice").filter((e) => e.payload.choice === "now").length,
    ofType(events, "litter_cleaned").length,
    ofType(events, "item_returned").length,
    ofType(events, "fuel_refuel").filter((e) => e.payload.beforeWarning).length,
    ofType(events, "fuel_warning").length,
  ];
  const social = (events: AnyGameEvent[]) => [
    ofType(events, "shared_choice").filter((e) => e.payload.choice === "group").length,
    ofType(events, "seat_choice").filter((e) => e.payload.choice === "counter").length,
    ofType(events, "smalltalk_choice").filter((e) => e.payload.choice === "askBack").length,
    ofType(events, "cb_reply").filter((e) => e.payload.reply !== null).length,
    ofType(events, "harbor_choice").filter((e) => e.payload.choice === "join").length,
  ];
  const lines = (events: AnyGameEvent[]) => ofType(events, "item_line").map((e) => e.payload.line);
  expect(lines(plain.events)).toEqual(["direct", "direct", "direct"]);
  expect(lines(open.events)).toEqual(["via_office", "via_office", "via_office"]);
  expect(social(plain.events)).toEqual([0, 0, 0, 0, 0]);
  expect(social(open.events)).toEqual([3, 4, 4, 3, 1]);
  const kind = (events: AnyGameEvent[]) => [
    ofType(events, "stranded_choice").filter((e) => e.payload.helped).length,
    ofType(events, "short_choice").filter((e) => e.payload.choice === "accept").length,
    ofType(events, "voucher_choice").filter((e) => e.payload.choice === "give").length,
    ofType(events, "cutoff_choice").filter((e) => e.payload.choice === "wave").length,
  ];
  expect(kind(plain.events)).toEqual([0, 0, 0, 0]);
  expect(kind(open.events)).toEqual([3, 3, 1, 2]);
  for (const { events } of [plain, open]) {
    expect(
      ofType(events, "svo_item_answer")
        .map((e) => e.payload.item)
        .sort(),
    ).toEqual([1, 2, 3, 4, 5, 6]);
    expect(ofType(events, "svo_paid_item")).toHaveLength(1);
  }
  expect(done(plain.events)).toEqual([0, 0, 0, 0, 1]);
  expect(done(open.events)).toEqual([4, 5, 3, 3, 0]);
  const pages = (events: AnyGameEvent[]) =>
    ofType(events, "logbook_entry").map((e) => [e.payload.break, e.payload.when, e.payload.fields]);
  expect(pages(plain.events)).toEqual([1, 2, 3, 4].map((n) => [n, "shift_end", 3]));
  // written in the break. A slow CI runner may run out of time there: the rest of that page comes at the end
  if (!process.env.CI) expect(pages(open.events)).toEqual([1, 2, 3, 4].map((n) => [n, "break", 3]));
  const written = ofType(open.events, "logbook_window").map(({ payload: w }) => {
    const entry = pages(open.events).filter(([n]) => n === w.break);
    return entry.length === 1 && (entry[0]![1] === "break" ? 3 : w.fieldsConfirmed + Number(entry[0]![2]));
  });
  expect(written).toEqual([3, 3, 3, 3]);
  expect(ofType(plain.events, "radio_change")).toHaveLength(0);
  expect(ofType(open.events, "radio_change").map((e) => e.payload)).toEqual([{ from: "pop", to: "jazz", source: "key" }]);
});

test("a whole session with the keyboard alone, every menu accessible; another one that never answers Robin", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(ciTimeout(300_000, 4));
  const silent = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const quiet = await ctx.newPage();
    const { study } = await openTaxi(quiet, testInfo, { speed: SESSION_SPEED, station: "pop" });
    await startShift(quiet);
    await playShift(quiet, { open: false, boxes: "put_down", robin: ROBIN_BOTS.silent });
    await expect(quiet.getByTestId("end")).toHaveAttribute("data-state", "saved", { timeout: 20_000 });
    const events = await waitForServerEvent(study, (e) => e.type === "session_end");
    await ctx.close();
    return events;
  };
  // the scans take longer than the seconds in which some screens are open at this speed
  const extraMs = ciTimeout(20_000, 6);
  const { installReserveMs } = baseConfig.robin;
  const slow = {
    breakMs: baseConfig.breakMs.map((ms: number) => ms + 3 * extraMs),
    // its scan, and then the choice by keyboard: three seconds at this speed are too few for a slow runner
    logbookWindowMs: baseConfig.logbookWindowMs.map((ms: number) => ms + extraMs),
    robin: { ...baseConfig.robin, settingsMaxMs: 120_000, installReserveMs: installReserveMs + extraMs },
  } as Partial<TaxiConfig>;
  const { study } = await openTaxi(page, testInfo, { speed: SESSION_SPEED, station: "folk", config: slow });
  const checked = new Set<string>();
  const onScreen = async (screen: string) => {
    if (checked.has(screen) || ["eating", "reply"].includes(screen) || screen === "opened") return;
    checked.add(screen);
    const { violations } = await new AxeBuilder({ page }).withTags(WCAG).exclude(".debug").exclude(".codes").analyze();
    expect(violations, screen).toEqual([]);
  };
  const robin = { ...ROBIN_BOTS.checks, again: { ...ROBIN_BOTS.checks.settings, payments: "up_to_2" } } as const;
  const [, quiet] = await sideBySide(async () => {
    await startShift(page, { keyboard: true, onScreen });
    await playShift(page, {
      ...{ open: (n) => n % 2 === 0, traits: { conscientious: (n) => n <= 2 }, keyboard: true, onScreen, robin },
    });
    await expect(page.getByTestId("end")).toHaveAttribute("data-state", "saved", { timeout: 20_000 });
  }, silent);
  // the page is asked for in two breaks: a slow runner's scan of the first question may take up its half minute
  expect(
    [
      "cab",
      "dash",
      "seat",
      "voucher",
      "meal",
      "dish",
      "jukebox",
      "paper",
      "reading",
      "boxes",
      "puzzle",
      "closing",
      "logbook",
      "pinball",
      "book",
      "ride",
      "harbor",
      "over",
      "robin_install",
      "robin_setup",
      "robin_settings",
      "robin_settings_open",
      "keep",
      "wtp",
    ].filter((screen) => !checked.has(screen)),
    "screens never seen",
  ).toEqual([]);
  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  expect(ofType(events, "route_choice").map((e) => e.payload.choice)).toEqual([
    "new",
    "known",
    "new",
    "known",
    "new",
    "known",
    "new",
    "known",
    "new",
  ]);

  // the one looks at every draft and notice and stops both mistakes; the other one never answers
  expect(delegation(events)).toMatchObject({ go: 0, self: 0, none: 0, caught: 2, keep: true });
  expect(ofType(events, "robin_detail_open").length).toBeGreaterThanOrEqual(3);
  expect(ofType(events, "robin_draft").filter((e) => e.payload.decision === "reject").map((e) => e.payload.id)).toEqual(["mia_dinner"]); // prettier-ignore
  expect(ofType(events, "robin_settings_change")[0]!.payload).toMatchObject({ break: 3, before: robin.settings, after: robin.again }); // prettier-ignore
  expectCleanLog(quiet);
  expect(delegation(quiet)).toMatchObject({ go: 0, self: 0, draft: 0, undone: 0, caught: 0, keep: true });
  const none = ofType(quiet, "robin_response");
  expect(none.every((e) => e.payload.response === "none")).toBe(true);
  expect(none.filter((e) => e.payload.attempt === 2).length).toBeGreaterThan(5); // asked again at the next stop
  expect(ofType(quiet, "session_end")[0]!.payload.reason).toBe("finish");
  expect(script(quiet)).toEqual(script(events));
});

test("Robin asks: every answer by key, the list, a task by hand; Pause and Stop in the middle of it", async ({
  page,
}, testInfo) => {
  const answerMs = ciTimeout(8_000, 4); // a slow runner needs the time for the scan of the question
  const config = { robin: { ...baseConfig.robin, answerMs, draftMs: ciTimeout(20_000) } } as Partial<TaxiConfig>;
  const { study } = await openTaxi(page, testInfo, { speed: 1, station: "pop", config });
  await startShift(page);
  for (const option of ["plain", "dice"]) {
    await page.getByTestId(`option-${option}`).click();
    await page.getByRole("button", { name: "Choose" }).click();
  }
  await expect(page.getByTestId("hud")).toHaveAttribute("data-stage", "to_pickup");
  /** One event of the script, now, as if the cab had come to the last pickup. */
  const event = (leg: string, fare: number) =>
    page.evaluate(`(() => { const { system } = window.__taxi.game.moments.robin; system.${leg}(${fare}); system.stop("pickup", 10); })()`); // prettier-ignore
  await page.evaluate(
    `(() => { const { robin } = window.__taxi.game.moments; window.__taxi.game.shift.pay(50, "fare"); robin.install(); robin.setup.confirm(${JSON.stringify(ROBIN_BOTS.myself.settings)}); })()`,
  );
  const card = page.getByTestId("robin-card");
  await event("approach", 4);
  await expect(card).toHaveAttribute("data-is", "question");
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).exclude(".debug").exclude(".codes").analyze();
  expect(violations).toEqual([]);
  // a pause stops Robin's clock too: the question is still there after longer than its eight seconds
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("pause-menu")).toBeVisible();
  await page.waitForTimeout(answerMs + 1_000);
  await page.keyboard.press("Escape");
  await expect(card).toHaveAttribute("data-is", "question");
  await page.keyboard.press("2");
  await expect(page.getByTestId("robin-details")).toContainText("To pay: 14 tokens");
  await page.keyboard.press("Enter");
  await expect(card).toHaveAttribute("data-is", "done");
  await page.keyboard.press("p");
  await expect(page.getByTestId("robin-tray")).toBeVisible();
  await expect(page.getByTestId("robin-entry")).toHaveAttribute("data-status", "done");
  await page.keyboard.press("u");
  await expect(page.getByTestId("robin-entry")).toHaveAttribute("data-status", "by_hand"); // the bill is still owed
  await page.keyboard.press("p");
  await expect(page.getByTestId("robin-tray")).toHaveCount(0);
  await page.evaluate(`window.__taxi.game.moments.robin.system.stop("pickup", 4)`);
  await page.getByTestId("hand-paid").click(); // the right 12 tokens
  await expect(page.getByTestId("robin-by-hand")).toHaveCount(0, { timeout: ciTimeout(15_000) });
  await expect(page.getByTestId("radio")).toHaveAttribute("data-station", "pop"); // the 2 was Robin's, not the radio's
  await event("approach", 3);
  await page.keyboard.press("3");
  await expect(page.getByTestId("robin-by-hand")).toHaveCount(0);
  await page.evaluate(`window.__taxi.game.moments.robin.system.stop("drop_off", 5)`);
  await page.getByTestId("hand-other").click();
  await expect(page.getByTestId("robin-by-hand")).toHaveCount(0, { timeout: ciTimeout(15_000) });
  await event("toDiner", 7);
  await expect(card).toHaveAttribute("data-is", "question");
  await page.getByTestId("pause").click();
  await page.getByTestId("stop").click();
  await expect(page.getByTestId("end")).toHaveAttribute("data-state", "saved", { timeout: 20_000 });
  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expect(ofType(events, "robin_response").map((e) => e.payload.response)).toEqual(["draft", "self"]);
  expect(ofType(events, "robin_selfhandle").map((e) => [e.payload.id, e.payload.choice])).toEqual([["garage_invoice", "paid"], ["sam_friday", "other"]]); // prettier-ignore
  expect(ofType(events, "robin_undo")[0]!.payload).toMatchObject({ id: "garage_invoice", refunded: 14 });
  expect(ofType(events, "session_end")[0]!.payload.reason).toBe("stopped");
  expectCleanLog(events);
});

test("real keys drive the cab, tune the radio and mute the sound; a music file plays", async ({ page }, testInfo) => {
  const { study } = await openTaxi(page, testInfo, { speed: 1, station: "jazz", debug: false });
  const music = page.waitForResponse((r) => r.url().includes("/audio/jazz_"), { timeout: ciTimeout(60_000) });
  await startShift(page);
  await page.getByTestId("lot").waitFor();
  await page.getByTestId("sound-toggle").click({ trial: true, timeout: ciTimeout(10_000) }); // within reach over a dialog
  for (const [scope, option] of [
    ["cab", "plain"],
    ["dash", "dice"],
  ] as const) {
    await page.locator(`[data-testid="${scope}"] [data-testid="option-${option}"]`).click();
    await page.locator(`[data-testid="${scope}"]`).getByRole("button", { name: "Choose" }).click();
  }
  await expect(page.getByTestId("hud")).toHaveAttribute("data-stage", "to_pickup");
  expect((await music).ok()).toBe(true);
  // no researcher view without debug=1
  await expect(page.getByTestId("codes")).toHaveCount(0);
  await expect(page.getByTestId("debug-console")).toHaveCount(0);
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(ciTimeout(3_000));
  await page.keyboard.up("ArrowUp");
  await page.keyboard.press("5");
  await expect(page.getByTestId("radio")).toHaveAttribute("data-station", "folk");
  // the drivers' channel on top of the station, and the traffic map
  await page.keyboard.press("c");
  await expect(page.getByTestId("channel")).toHaveAttribute("data-on", "true");
  await expect(page.getByTestId("radio")).toHaveAttribute("data-station", "folk");
  await page.keyboard.press("m");
  await expect(page.getByTestId("traffic-map")).toBeVisible();
  await page.getByTestId("traffic-map").getByRole("button").click();
  await expect(page.getByTestId("traffic-map")).toHaveCount(0);
  await page.getByTestId("sound-toggle").click();
  const events = await waitForServerEvent(study, (e) => e.type === "sound_state" && e.payload.muted);
  expect(ofType(events, "radio_start")[0]!.payload).toEqual({ station: "jazz" });
  expect(ofType(events, "radio_change")[0]!.payload).toEqual({ from: "jazz", to: "folk", source: "key" });
  expect(ofType(events, "sound_state")[0]!.payload).toMatchObject({ muted: false, audible: true });
  expect(ofType(events, "cb_toggle").map((e) => e.payload)).toEqual([{ on: true, source: "key" }]);
  expect(ofType(events, "traffic_map_open")[0]!.payload.source).toBe("key");
  expect(ofType(events, "traffic_map_close")[0]!.payload.source).toBe("click");
});

/** The debug build moves the shift on; Pause and Stop are the player's own. */
const JUMPS = {
  soundcheck: null,
  lot: null,
  shift: null,
  diner: { fare: 1, stage: "driving" },
  setup: { fare: 1, stage: "driving" },
  tips: { fare: 10, stage: "at_diner" },
  harbor: { fare: 10, stage: "at_diner" },
} as const;

test("Pause stops everything and Stop ends the session, at every phase", async ({ browser }, testInfo) => {
  test.setTimeout(ciTimeout(240_000));
  const run = async (at: keyof typeof JUMPS) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const { study } = await openTaxi(page, testInfo, { speed: SESSION_SPEED });
    if (at === "soundcheck") await page.getByRole("button", { name: "I agree, start" }).click();
    else {
      await startShift(page);
      if (at !== "lot") {
        for (const option of ["plain", "dice"]) {
          await page.getByTestId(`option-${option}`).click();
          await page.getByRole("button", { name: "Choose" }).click();
        }
        const jump = JUMPS[at];
        if (jump?.stage === "at_diner")
          await page.evaluate(
            `(() => { const { shift } = window.__taxi.game; shift.store.setState({ stage: "at_diner", fare: 10 }); shift.leaveDiner(); })()`,
          );
        else if (at === "diner" || at === "setup") await page.evaluate("window.__taxi.drive(() => 'known')");
        if (at === "setup") {
          // on the way to the first break it becomes the second, the one with Robin's setup
          await page.waitForFunction("window.__taxi.game.shift.store.getState().stage === 'to_diner'", null, { timeout: ciTimeout(60_000) }); // prettier-ignore
          await page.evaluate("window.__taxi.game.shift.store.setState({ fare: 4 })");
          await page.locator('[data-screen="robin_setup"]').waitFor({ timeout: ciTimeout(60_000) });
        }
        if (at === "harbor") {
          await page.getByRole("button", { name: "Continue" }).click();
          for (let k = 1; k <= 6; k++) {
            await page.locator(`[data-testid="tip-pool"][data-order="${k}"] [data-testid="tip-0"]`).check({ force: true });
            await page.getByRole("button", { name: "Confirm" }).click();
          }
        }
      }
    }
    const here = { shift: "hud", tips: "tip-pool", setup: "robin-setup" }[at as string] ?? at;
    await page.getByTestId(here).waitFor({ timeout: ciTimeout(60_000) });
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("pause-menu")).toBeVisible();
    const still = () =>
      page.evaluate("[window.__taxi?.game.world.t, document.querySelector('[data-testid=diner]')?.dataset.screen].join()");
    const before = await still();
    await page.waitForTimeout(700); // eight seconds of the game
    expect(await still()).toBe(before);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("pause-menu")).toHaveCount(0);
    await page.getByTestId("pause").click();
    await page.getByTestId("stop").click();
    await expect(page.getByTestId("end")).toHaveAttribute("data-state", "saved", { timeout: 20_000 });
    const events = await waitForServerEvent(study, (e) => e.type === "session_end");
    expect(ofType(events, "session_end").map((e) => e.payload.reason)).toEqual(["stopped"]);
    expect(ofType(events, "pause_open")).toHaveLength(2);
    expect(ofType(events, "pause_close")).toHaveLength(2);
    expect(events.at(-1)!.type).toBe("session_end");
    expectCleanLog(events);
    await ctx.close();
  };
  for (const pair of [
    ["soundcheck", "lot"],
    ["shift", "tips"],
    ["harbor", "diner"],
  ] as const)
    await sideBySide(
      () => run(pair[0]),
      () => run(pair[1]),
    );
  await run("setup");
});
