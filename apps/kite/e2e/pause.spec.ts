import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { WCAG, expectCleanLog, frame, ofType, openKite, photograph, startTrip, waitForServerEvent } from "./helpers.ts";

const axe = async (page: Page) => expect((await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations).toEqual([]);

async function stopHere(page: Page) {
  await page.getByTestId("pause").click();
  await expect(page.getByTestId("pause-menu")).toBeVisible();
  await page.getByTestId("stop").click();
  await expect(page.getByTestId("end")).toHaveAttribute("data-state", "saved", { timeout: 20_000 });
}

const phases: [string, (page: Page) => Promise<void>][] = [
  ["intro", async (page) => page.getByRole("button", { name: "I agree, start" }).click()],
  [
    "customize",
    async (page) => {
      await page.getByRole("button", { name: "I agree, start" }).click();
      await page.getByRole("button", { name: "Begin" }).click();
    },
  ],
  [
    "checkin",
    async (page) => {
      await page.getByRole("button", { name: "I agree, start" }).click();
      await page.getByRole("button", { name: "Begin" }).click();
      await page.getByTestId("ready").click();
      await expect(page.getByTestId("checkin")).toBeVisible();
    },
  ],
  [
    "checkin during the trip",
    async (page) => {
      await startTrip(page);
      await page.getByTestId("checkin-skip").click();
      // the first check-in in the meadow comes after the first event's recovery window
      await expect(page.getByTestId("checkin")).toBeVisible({ timeout: 60_000 });
    },
  ],
  [
    "meadow",
    async (page) => {
      await startTrip(page);
      await expect(page.getByTestId("sky")).toBeVisible();
    },
  ],
  [
    "postcard",
    async (page) => {
      await startTrip(page);
      for (const pair of [
        ["windmill", "ponies"],
        ["lighthouse", "seal_rocks"],
        ["stone_arch", "mountain_lake"],
      ]) {
        await expect(page.getByTestId("sky")).toBeVisible();
        // an interruption can hide the wonder (or hold the kite) for a moment: try again, as a player would
        for (const id of pair) await expect.poll(() => photograph(page, id), { timeout: 60_000 }).toBe(true);
        // the landscape's time may already be up (then "Travel on" is there and the skip is gone)
        await page
          .getByTestId("debug-skip")
          .click({ timeout: 2_000 })
          .catch(() => {});
        await page.getByTestId("travel-on").click();
      }
      await expect(page.getByTestId("postcard-screen")).toBeVisible();
    },
  ],
];

for (const [phase, reach] of phases) {
  test(`Stop in the pause menu ends the session normally (${phase})`, async ({ page }, testInfo) => {
    const { study } = await openKite(page, testInfo, { version: phase.startsWith("checkin") ? "B" : "A", debug: true });
    await reach(page);
    await stopHere(page);
    const events = await waitForServerEvent(study, (e) => e.type === "session_end");
    expectCleanLog(events);
    expect(ofType(events, "session_end").map((e) => e.payload.reason)).toEqual(["stopped"]);
    expect(ofType(events, "pause_open")).toHaveLength(1);
    const phasesSeen = ofType(events, "phase_enter").map((e) => e.payload.phase);
    // a check-in during the trip is shown over the landscape (its phase is the landscape's)
    expect(phasesSeen).toContain(phase === "checkin during the trip" ? "meadow" : phase);
    if (phase === "checkin during the trip")
      expect(ofType(events, "checkin_shown").map((e) => e.payload.at)).toEqual(["start", "e01"]);
  });
}

test("Pause holds the weather; Resume continues", async ({ page }, testInfo) => {
  // S2 starts with an unannounced interruption 35 s into the meadow: 8.75 s at 4×
  const { study } = await openKite(page, testInfo, { version: "A", sequence: "S2", speed: 4 });
  await startTrip(page);
  await expect(page.getByTestId("sky")).toBeVisible();
  await page.getByTestId("pause").click();
  await expect(page.getByTestId("pause-menu")).toBeVisible();
  await page.waitForTimeout(12_000);
  await expect(page.getByTestId("wind-back")).toHaveCount(0);
  await page.getByTestId("resume").click();
  await expect(page.getByTestId("wind-back")).toBeVisible({ timeout: 15_000 });
  const events = await waitForServerEvent(study, (e) => e.type === "interruption_start");
  const close = ofType(events, "pause_close")[0]!;
  expect(close.payload.pausedMs).toBeGreaterThanOrEqual(12_000);
  expect(ofType(events, "interruption_start")[0]!.t).toBeGreaterThan(close.t);
});

test("the sky, the weather card and the pause menu pass axe", async ({ page }, testInfo) => {
  await openKite(page, testInfo, { version: "A", speed: 1 });
  await startTrip(page);
  await expect(page.getByTestId("sky")).toBeVisible();
  await axe(page);
  await page.getByTestId("weather-vane").click();
  await expect(page.getByTestId("weather-card")).toBeVisible();
  await axe(page);
  await page.getByTestId("weather-close").click();
  await expect(page.getByTestId("weather-vane")).toBeFocused();
  await page.getByTestId("pause").click();
  await expect(page.getByTestId("pause-menu")).toBeVisible();
  await axe(page);
});

test("the viewfinder, Snap, the polaroid and the album pass axe; S snaps; the album logs open and close", async ({
  page,
}, testInfo) => {
  const { study } = await openKite(page, testInfo, { version: "A", speed: 1 });
  await startTrip(page);
  await expect(page.getByTestId("sky")).toBeVisible();
  // nothing in the frame at the start: Snap is there and does nothing (the press is still logged)
  await expect(page.getByTestId("snap")).toHaveAttribute("data-ready", "false");
  await page.getByTestId("snap").click();
  await expect(page.getByTestId("polaroid")).toHaveCount(0);
  expect(await photograph(page, "windmill", "keyboard")).toBe(true);
  await expect(page.getByTestId("polaroid")).toBeVisible();
  await expect(page.getByTestId("snap-status")).toHaveText("A photo of the old windmill is in the album.");
  await expect(page.getByTestId("album")).toHaveText(/Wonders 1\/6/);
  // the polaroid is decorative (aria-hidden; the line above is announced) and fades as it develops
  // and flies into the album: check the page once it has landed
  await expect(page.getByTestId("polaroid")).toHaveCount(0, { timeout: 5_000 });
  await axe(page);
  await page.getByTestId("album").click();
  await expect(page.getByTestId("album-dialog")).toBeVisible();
  await expect(page.getByTestId("slot-windmill")).toHaveAttribute("data-filled", "true");
  await expect(page.getByTestId("slot-ponies")).toHaveAttribute("data-filled", "false");
  await axe(page);
  await page.keyboard.press("s"); // S does nothing while the album is open
  await page.getByTestId("album-close").click();
  // a bonus subject (spec §4) fills a bonus slot and is not a wonder
  await expect.poll(() => photograph(page, "fish_kite"), { timeout: 30_000 }).toBe(true);
  await expect(page.getByTestId("album")).toHaveText(/Wonders 1\/6/);
  const events = await waitForServerEvent(study, (e) => e.type === "album_close");
  const snaps = ofType(events, "photo_snap")
    .filter((e) => e.payload.subjectType !== "bonus")
    .map((e) => [e.payload.subjectType, e.payload.subjectId, e.payload.isRetake]);
  expect(snaps).toEqual([
    ["none", "none", false],
    ["wonder", "windmill", false],
  ]);
  await page.getByTestId("album").click();
  await expect(page.locator('.album-slot--bonus[data-filled="true"]')).toHaveCount(1);
  await page.getByTestId("album-close").click();
  const all = await waitForServerEvent(study, (e) => e.type === "photo_snap" && e.payload.subjectId === "fish_kite");
  expect(ofType(all, "photo_snap").at(-1)!.payload).toMatchObject({ subjectType: "bonus", landscape: "meadow" });
  expect(ofType(events, "album_open").map((e) => e.payload.wondersDone)).toEqual([1]);
  expect(ofType(events, "album_close")[0]!.payload.wondersDone).toBe(1);
});

test("design and check-in screens pass axe; the kite design is logged once", async ({ page }, testInfo) => {
  const { study } = await openKite(page, testInfo, { version: "B" });
  await page.getByRole("button", { name: "I agree, start" }).click();
  await page.getByRole("button", { name: "Begin" }).click();
  await expect(page.getByTestId("design")).toBeVisible();
  await axe(page);
  await page.getByTestId("shape-bird").check({ force: true });
  await page.getByTestId("ready").click();
  await expect(page.getByTestId("checkin")).toBeVisible();
  await expect(page.getByTestId("checkin-continue")).toBeDisabled(); // nothing preselected
  await axe(page);
  await page.getByTestId("worry-1").check({ force: true });
  await page.getByTestId("irritation-3").check({ force: true });
  await page.getByTestId("checkin-continue").click();
  const events = await waitForServerEvent(study, (e) => e.type === "checkin_response");
  expect(ofType(events, "kite_design")[0]!.payload.shape).toBe("bird");
  expect(ofType(events, "checkin_response")[0]!.payload).toMatchObject({ at: "start", worry: 1, irritation: 3, skipped: false });
});

test("R-K2: the mist covers the event's target and Snap does nothing on it; no travel until both wonders are in", async ({
  page,
}, testInfo) => {
  test.setTimeout(240_000);
  // S2 starts with an unannounced interruption 35 s into the meadow (8.75 s at 4x); the meadow's
  // time is up after its last window (361 s: about 90 s at 4x)
  const { study } = await openKite(page, testInfo, { version: "A", sequence: "S2", speed: 4 });
  await startTrip(page);
  await expect(page.getByTestId("sky")).toBeVisible();
  // the windmill in the frame, not photographed: the interruption's target is the nearest missing wonder
  expect(await frame(page, "windmill")).toBe(true);
  await expect(page.getByTestId("wind-back")).toBeVisible({ timeout: 15_000 });
  const snap = page.getByTestId("snap");
  await expect(snap).toHaveAttribute("data-ready", "false");
  await page.keyboard.press("s");
  await expect(page.getByTestId("wind-back")).toHaveCount(0, { timeout: 15_000 });
  // the mist lifts with the wind: the windmill can be taken again
  await expect(snap).toHaveAttribute("data-subject", "windmill");
  let events = await waitForServerEvent(study, (e) => e.type === "interruption_end");
  const start = ofType(events, "interruption_start")[0]!;
  expect(start.payload).toMatchObject({ announced: false, target: "windmill", targetPhotographed: false });
  const covered = ofType(events, "photo_snap");
  expect(covered.map((e) => [e.payload.subjectId, e.payload.subjectType, e.payload.covered])).toEqual([
    ["windmill", "none", true],
  ]);
  expect(covered[0]!.payload.windowContext).toBe("interruption");

  // overtime: a gentle line, no Travel on, until both wonders are in the album
  // the landscape clock counts active time only: stay active (pointer moves) until the time is up
  const box = (await page.getByTestId("sky").boundingBox())!;
  for (let k = 0; k < 60 && !(await page.getByTestId("overtime").isVisible()); k++) {
    await page.mouse.move(box.x + box.width * (0.3 + 0.02 * (k % 5)), box.y + box.height * 0.9);
    await page.waitForTimeout(2_500);
  }
  await expect(page.getByTestId("overtime")).toHaveText("Two more wonders to photograph here.");
  await expect(page.getByTestId("travel")).toHaveCount(0);
  await new AxeBuilder({ page })
    .withTags(WCAG)
    .analyze()
    .then((r) => expect(r.violations).toEqual([]));
  expect(await photograph(page, "windmill")).toBe(true);
  await expect(page.getByTestId("overtime")).toHaveText("One more wonder to photograph here.");
  await expect(page.getByTestId("travel")).toHaveCount(0);
  expect(await photograph(page, "ponies")).toBe(true);
  await expect(page.getByTestId("travel")).toBeVisible();
  await expect(page.getByTestId("overtime")).toHaveCount(0);
  events = await waitForServerEvent(study, (e) => e.type === "landscape_overtime");
  const over = ofType(events, "landscape_overtime");
  expect(over).toHaveLength(1);
  expect(over[0]!.payload).toMatchObject({ landscape: "meadow", missing: 2 });
  expect(over[0]!.payload.overtimeMs).toBeGreaterThan(0);
  // no event came after the meadow's time was up
  const last = Math.max(...ofType(events, "window_mark").map((e) => e.t));
  expect(last).toBeLessThanOrEqual(over[0]!.t);
});
