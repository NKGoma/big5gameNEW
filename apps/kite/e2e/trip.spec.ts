import { expect, test } from "@playwright/test";
import type { AnyGameEvent } from "@little-worlds/schema";
import { expectCleanLog, ofType, openKite, playTrip, startTrip, waitForServerEvent, type Policy } from "./helpers.ts";

test.describe.configure({ timeout: 240_000 });

/** What must be the same for every player: the journal and the ending (guardrail 4), the schedule's order. */
function structure(events: AnyGameEvent[]) {
  return {
    landscapes: ofType(events, "landscape_enter").map((e) => e.payload.landscape),
    windows: ofType(events, "window_mark").map((e) => `${e.payload.eventId} ${e.payload.window} ${e.payload.edge}`),
    journal: ofType(events, "journal_view")
      .filter((e) => e.payload.where === "end")
      .map((e) => e.payload.pages),
    end: ofType(events, "session_end").map((e) => e.payload.reason),
  };
}

for (const [version, sequence, policy] of [
  ["A", "S1", { input: "mouse", checks: "sometimes", pictures: true }],
  ["A", "S2", { input: "keyboard", checks: "never" }],
  ["B", "S1", { input: "keyboard", checks: "sometimes", checkin: "answer" }],
  ["B", "S2", { input: "mouse", checks: "never", checkin: "skip", pictures: true }],
] as const) {
  test(`a whole session: version ${version}, ${sequence}, ${policy.input}`, async ({ page }, testInfo) => {
    const { study } = await openKite(page, testInfo, { version, sequence });
    // cursor recording: consented in one mouse session (A, S1), declined in the other (B, S2)
    const cursor = version === "A" && sequence === "S1";
    await startTrip(page, { cursor });
    const seen = await playTrip(page, policy as Policy);
    if (version === "B") {
      await expect(page.getByTestId("checkin")).toBeVisible();
      await page.getByTestId("checkin-skip").click();
    }
    await expect(page.getByTestId("end")).toHaveAttribute("data-state", "saved", { timeout: 20_000 });
    expect(seen).toEqual({ landscapes: ["meadow", "coast", "summit"], journalPages: "3" });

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
  });
}

test("a player who checks constantly and one who never checks get the same session structure", async ({ browser }, testInfo) => {
  test.setTimeout(360_000);
  const run = async (checks: "constantly" | "never") => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const { study } = await openKite(page, testInfo, { version: "A", sequence: "S2" });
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
  expect(ofType(constantly, "weather_card_open").length).toBeGreaterThan(10);
  expect(ofType(never, "weather_card_open")).toHaveLength(0);
});
