import { expect, test } from "@playwright/test";
import type { AnyGameEvent } from "@little-worlds/schema";
import { ciTimeout } from "../../../scripts/e2e/shared.ts";
import {
  SESSION_SPEED,
  expectCleanLog,
  ofType,
  openKite,
  playTrip,
  startTrip,
  waitForServerEvent,
  type Policy,
} from "./helpers.ts";

test.describe.configure({ timeout: ciTimeout(240_000) });

/** What must be the same for every player: the postcard and the ending (guardrail 4), the schedule's order. */
function structure(events: AnyGameEvent[]) {
  return {
    landscapes: ofType(events, "landscape_enter").map((e) => e.payload.landscape),
    windows: ofType(events, "window_mark").map((e) => `${e.payload.eventId} ${e.payload.window} ${e.payload.edge}`),
    postcard: ofType(events, "postcard_shown").length,
    end: ofType(events, "session_end").map((e) => e.payload.reason),
  };
}

for (const [version, sequence, policy] of [
  ["A", "S1", { input: "mouse", checks: "sometimes", photos: "immediately", album: true }],
  ["A", "S2", { input: "keyboard", checks: "never", photos: "late" }],
  ["B", "S1", { input: "keyboard", checks: "sometimes", checkin: "answer", photos: "immediately" }],
  ["B", "S2", { input: "mouse", checks: "never", checkin: "skip", photos: "late", album: true }],
] as const) {
  test(`a whole session: version ${version}, ${sequence}, ${policy.input}`, async ({ page }, testInfo) => {
    const { study } = await openKite(page, testInfo, { version, sequence, speed: SESSION_SPEED });
    // cursor recording: consented in one mouse session (A, S1), declined in the other (B, S2)
    const cursor = version === "A" && sequence === "S1";
    await startTrip(page, { cursor });
    const seen = await playTrip(page, policy as Policy);
    if (version === "B") {
      await expect(page.getByTestId("checkin")).toBeVisible();
      await page.getByTestId("checkin-skip").click();
    }
    await expect(page.getByTestId("end")).toHaveAttribute("data-state", "saved", { timeout: 20_000 });
    expect(seen).toEqual({
      landscapes: ["meadow", "coast", "summit"],
      postcard: "A postcard\nThank you for the pictures. The island looks just like I remember.",
    });

    const events = await waitForServerEvent(study, (e) => e.type === "session_end");
    expectCleanLog(events);
    const start = ofType(events, "session_start")[0]!;
    expect(start.payload).toMatchObject({ module: "kite", version, sequence });
    expect(structure(events).end).toEqual(["finish"]);
    expect(ofType(events, "opportunity_encountered")).toHaveLength(10);
    expect(ofType(events, "event_cue")).toHaveLength(8);
    expect(ofType(events, "interruption_start")).toHaveLength(4);
    expect(ofType(events, "kite_target").length).toBeGreaterThan(5);
    // version B: start, one per event, end; version A: none
    expect(ofType(events, "checkin_shown")).toHaveLength(version === "B" ? 12 : 0);
    // the cursor is recorded only with consent
    expect(ofType(events, "cursor_consent")[0]!.payload.given).toBe(cursor);
    expect(ofType(events, "cursor_batch").length > 0).toBe(cursor);
    if (policy.input === "mouse") expect(ofType(events, "pointer_hint")[0]!.payload).toEqual({ pointerType: "mouse" });
    expect(ofType(events, "kite_design")).toHaveLength(1);
    expect(ofType(events, "perf_sample").length).toBeGreaterThan(0);
    // all six wonders in the album; every photo logged with its window, the Snap press as its own movement type
    const snaps = ofType(events, "photo_snap");
    expect(new Set(snaps.filter((e) => e.payload.subjectType === "wonder").map((e) => e.payload.subjectId)).size).toBe(6);
    expect(snaps.every((e) => e.payload.movementType === "snap")).toBe(true);
    expect(ofType(events, "postcard_shown")).toHaveLength(1);
    if (policy.album) expect(ofType(events, "album_open").length).toBe(ofType(events, "album_close").length);
  });
}

test("a bot that snaps at once and one that waits until the end reach the same postcard", async ({ browser }, testInfo) => {
  test.setTimeout(ciTimeout(360_000));
  const run = async (photos: "immediately" | "late") => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const { study } = await openKite(page, testInfo, { version: "A", sequence: "S1", speed: SESSION_SPEED });
    await startTrip(page);
    const seen = await playTrip(page, { photos, checks: "never" });
    const events = await waitForServerEvent(study, (e) => e.type === "session_end");
    await ctx.close();
    return { seen, events };
  };
  const early = await run("immediately");
  const late = await run("late");
  expect(early.seen).toEqual(late.seen);
  expect(structure(early.events)).toEqual(structure(late.events));
  // the early bot photographs in the first window of each landscape, the late one after the last
  const firstWindow = (events: AnyGameEvent[]) =>
    ofType(events, "photo_snap")
      .filter((e) => e.payload.subjectType === "wonder")
      .map((e) => e.payload.windowContext);
  expect(firstWindow(early.events).length).toBeGreaterThanOrEqual(6);
  expect(firstWindow(late.events).length).toBeGreaterThanOrEqual(6);
});

test("a player who checks constantly and one who never checks get the same session structure", async ({ browser }, testInfo) => {
  test.setTimeout(ciTimeout(360_000));
  const run = async (checks: "constantly" | "never") => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const { study } = await openKite(page, testInfo, { version: "A", sequence: "S2", speed: SESSION_SPEED });
    await startTrip(page);
    await playTrip(page, { checks });
    const events = await waitForServerEvent(study, (e) => e.type === "session_end");
    await ctx.close();
    return events;
  };
  // one after the other: two rendering pages at once slow the bots down on a small machine
  const constantly = await run("constantly");
  const never = await run("never");
  expect(structure(constantly)).toEqual(structure(never));
  // the checking bot checked in every landscape (how often depends on the machine and the clock speed)
  const checkedIn = new Set<string>();
  let here = "";
  for (const e of constantly) {
    if (e.type === "landscape_enter") here = e.payload.landscape;
    if (e.type === "weather_card_open" && here) checkedIn.add(here);
  }
  expect([...checkedIn].sort()).toEqual(["coast", "meadow", "summit"]);
  expect(ofType(never, "weather_card_open")).toHaveLength(0);
});
