import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type { AnyGameEvent } from "@little-worlds/schema";
import { ciTimeout, sideBySide } from "../../../scripts/e2e/shared.ts";
import {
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

test.describe.configure({ timeout: ciTimeout(240_000) });

const mean = (page: Page, facet: string) => page.getByTestId(`facet-${facet}`).getAttribute("data-mean");

test("the conventional and the open bot get the same tokens, the same end screen and the expected codes", async ({
  browser,
}, testInfo) => {
  test.setTimeout(ciTimeout(360_000));
  const run = async (policy: Policy, station: string) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const { study } = await openTaxi(page, testInfo, { speed: SESSION_SPEED, station });
    await startShift(page);
    const over = await playShift(page, policy);
    await expect(page.getByTestId("end")).toHaveAttribute("data-state", "saved", { timeout: 20_000 });
    const debrief = await page.getByTestId("end").innerText();
    const facets = {
      artistic: await mean(page, "Artistic"),
      adventurousness: await mean(page, "Adv"),
      intellect: await mean(page, "Intellect"),
      coded: await page.getByTestId("coded-choice").count(),
      complex: Number(await page.getByTestId("radio-complex").getAttribute("data-share")),
    };
    const events = await waitForServerEvent(study, (e) => e.type === "session_end");
    await ctx.close();
    return { over, debrief, facets, events };
  };
  // Pop to start with: only the bot that turns the radio hears jazz
  const [plain, open] = await sideBySide(
    () => run({ open: false, boxes: "put_down" }, "pop"),
    () => run({ open: true, traits: { conscientious: true, social: true, kind: true }, radio: [[1, "3"]] }, "pop"),
  );
  expect(plain.over).toBe("Shift done. Tokens: 200.\n\nHead home");
  expect(open.over).toBe(plain.over);
  expect(open.debrief).toBe(plain.debrief);

  // 2 car lot + 9 routes + 3 dishes + 4 songs + 4 pages + 3 boxes
  const codes = (n: string) => ({ artistic: n, adventurousness: n, intellect: n, coded: 25 });
  expect(plain.facets).toMatchObject({ ...codes("0"), complex: 0 });
  expect(open.facets).toMatchObject(codes("1"));
  expect(open.facets.complex).toBeGreaterThan(0.5);

  const totals = (events: AnyGameEvent[]) => ofType(events, "tokens_update").map((e) => e.payload);
  expect(totals(open.events)).toEqual(totals(plain.events));
  expect(totals(plain.events).at(-1)).toEqual({ fare: 10, change: 20, reason: "fare", total: 200 });
  for (const { events } of [plain, open]) {
    expectCleanLog(events);
    expect(ofType(events, "session_start")[0]!.payload).toMatchObject({ module: "taxi", startStation: "pop" });
    const met = (kinds: string[]) =>
      ofType(events, "opportunity_encountered").filter((e) => kinds.includes(e.payload.kind)).length;
    expect(met(["cab", "dash", "route", "dish", "jukebox", "newspaper", "puzzle"])).toBe(25);
    expect(met(["logbook", "litter", "forgotten_item", "fuel"])).toBe(4 + 5 + 3 + 2);
    const breaks = ofType(events, "break_end").map((e) => (e.payload.durationMs * SESSION_SPEED) / 1000);
    expect(breaks).toHaveLength(4);
    for (const s of breaks) expect(Math.abs(s - 120)).toBeLessThan(4); // a late timer counts double here
    expect(ofType(events, "route_choice").map((e) => e.payload.fare)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(ofType(events, "route_offer").every((e) => e.payload.newUntouched && e.payload.knownDriven)).toBe(true);
    expect(ofType(events, "phase_start").map((e) => `${e.payload.phase} ${"index" in e.payload ? e.payload.index : ""}`)).toEqual(
      "car_lot 1,fare 1,break 1,fare 2,fare 3,fare 4,break 2,fare 5,fare 6,fare 7,break 3,fare 8,fare 9,fare 10,break 4,harbor 1,end 1".split(
        ",",
      ),
    );
    expect(ofType(events, "session_end")[0]!.payload.reason).toBe("finish");
    expect(ofType(events, "perf_sample").length).toBeGreaterThan(0);
  }
  const done = (events: AnyGameEvent[]) => [
    ofType(events, "logbook_window").filter((e) => e.payload.logbookDone).length,
    ofType(events, "litter_cleaned").length,
    ofType(events, "item_returned").length,
    ofType(events, "fuel_refuel").filter((e) => e.payload.beforeWarning).length,
  ];
  const social = (events: AnyGameEvent[]) => [
    ofType(events, "shared_choice").filter((e) => e.payload.choice === "group").length,
    ofType(events, "seat_choice").filter((e) => e.payload.choice === "counter").length,
    ofType(events, "smalltalk_choice").filter((e) => e.payload.choice === "askBack").length,
    ofType(events, "cb_reply").filter((e) => e.payload.reply !== null).length,
    ofType(events, "harbor_choice").filter((e) => e.payload.choice === "join").length,
  ];
  expect(social(plain.events)).toEqual([0, 0, 0, 0, 0]);
  expect(social(open.events)).toEqual([3, 4, 4, 3, 1]);
  expect(done(plain.events)).toEqual([0, 0, 0, 0]);
  expect(done(open.events)).toEqual([4, 5, 3, 2]);
  expect(ofType(plain.events, "radio_change")).toHaveLength(0);
  expect(ofType(open.events, "radio_change").map((e) => e.payload)).toEqual([{ from: "pop", to: "jazz", source: "key" }]);
});

test("a whole session with the keyboard alone, every menu accessible", async ({ page }, testInfo) => {
  const { study } = await openTaxi(page, testInfo, { speed: SESSION_SPEED, station: "folk" });
  const checked = new Set<string>();
  const onScreen = async (screen: string) => {
    if (checked.has(screen) || ["eating", "coffee", "reply"].includes(screen) || screen === "opened") return;
    checked.add(screen);
    const { violations } = await new AxeBuilder({ page }).withTags(WCAG).exclude(".debug").exclude(".codes").analyze();
    expect(violations, screen).toEqual([]);
  };
  await startShift(page, { keyboard: true, onScreen });
  await playShift(page, { open: (n) => n % 2 === 0, keyboard: true, onScreen });
  await expect(page.getByTestId("end")).toHaveAttribute("data-state", "saved", { timeout: 20_000 });
  expect([...checked]).toEqual(
    expect.arrayContaining([
      "cab",
      "dash",
      "seat",
      "voucher",
      "meal",
      "dish",
      "jukebox",
      "paper",
      "boxes",
      "puzzle",
      "closing",
      "ride",
      "harbor",
      "over",
    ]),
  );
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
});

test("real keys drive the cab, tune the radio and mute the sound; a music file plays", async ({ page }, testInfo) => {
  const { study } = await openTaxi(page, testInfo, { speed: 1, station: "jazz", debug: false });
  const music = page.waitForResponse((r) => r.url().includes("/audio/jazz_"), { timeout: ciTimeout(60_000) });
  await startShift(page);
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
  await page.getByTestId("sound-toggle").click();
  const events = await waitForServerEvent(study, (e) => e.type === "sound_state" && e.payload.muted);
  expect(ofType(events, "radio_start")[0]!.payload).toEqual({ station: "jazz" });
  expect(ofType(events, "radio_change")[0]!.payload).toEqual({ from: "jazz", to: "folk", source: "key" });
  expect(ofType(events, "sound_state")[0]!.payload).toMatchObject({ muted: false, audible: true });
});
