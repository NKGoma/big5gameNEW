import { expect, test, type Page } from "@playwright/test";
import { acceptConsent, expectCleanLog, ofType, openGame, serverEvents, uniqueStudy, waitForServerEvent } from "./helpers.ts";

async function enterMuseum(page: Page) {
  await acceptConsent(page);
  await page.getByRole("button", { name: "Step inside" }).click();
  await expect(page.getByTestId("museum-builder")).toBeVisible();
}

async function openArchive(page: Page) {
  await page.getByTestId("archive-handle").click();
  await expect(page.getByTestId("archive")).toHaveClass(/is-open/);
}

async function dragTo(page: Page, from: string, to: string) {
  const a = await page.locator(from).boundingBox();
  const b = await page.locator(to).boundingBox();
  if (!a || !b) throw new Error("no box");
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
  // dnd-kit swallows clicks for 50 ms after a drag ends; no human clicks that fast
  await page.waitForTimeout(120);
}

test("Mode C: Fill for me then Open takes 3 interactions, and the session completes", async ({ page }, testInfo) => {
  const { study } = await openGame(page, testInfo, { mode: "C" });
  await enterMuseum(page);
  // the sound toggles are not interactions with the museum: logged as covariates only
  await page.getByRole("button", { name: "Sound effects" }).click();
  await page.getByRole("button", { name: "Room ambience" }).click();
  await page.getByTestId("fill").click(); // 1
  await page.getByTestId("open-museum").click(); // 2
  await page.getByTestId("confirm-open").click(); // 3
  await expect(page.getByTestId("opening")).toBeVisible();
  await page.getByTestId("skip-opening").click();
  await expect(page.getByTestId("walkthrough")).toBeVisible();
  await expect(page.getByTestId("plaque")).toHaveCount(6);
  await page.getByTestId("finish").click();
  await expect(page.getByTestId("end")).toBeVisible();

  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  const fill = ofType(events, "autofill");
  expect(fill.map((e) => e.payload.trigger)).toEqual(["button"]);
  const order = ofType(events, "archive_order")[0]!.payload.order;
  expect(fill[0]!.payload.filled.map((f) => f.artworkId)).toEqual(order.slice(0, 6));
  const open = ofType(events, "museum_open")[0]!;
  expect(open.payload.wall).toEqual(order.slice(0, 6));
  expect(ofType(events, "open_confirm").map((e) => e.payload.confirmed)).toEqual([true]);
  expect(ofType(events, "walkthrough_skip")).toHaveLength(1);
  expect(ofType(events, "phase_enter").map((e) => e.payload.phase)).toEqual(["intro", "museum", "opening", "walkthrough", "end"]);
  expect(ofType(events, "rating_shown")).toHaveLength(0);
  expect(ofType(events, "session_start")[0]!.payload.sound).toEqual({ effects: true, ambience: false });
  expect(ofType(events, "sound_toggle").map((e) => e.payload)).toEqual([
    { channel: "effects", on: false },
    { channel: "ambience", on: true },
  ]);
});

test("Mode C: drag, tap and keyboard placement each log slot_place with the right source", async ({ page }, testInfo) => {
  const { study } = await openGame(page, testInfo, { mode: "C" });
  await enterMuseum(page);
  await openArchive(page);
  const thumbs = page.getByTestId("thumb");

  // tap: thumbnail → inspect → Place on wall → tap a slot
  await thumbs.nth(0).click();
  await expect(page.getByTestId("inspect")).toBeVisible();
  await page.getByTestId("favorite").click();
  await page.getByTestId("place").click();
  await page.locator('.picker-slot[data-slot="2"]').click();
  await expect(page.getByTestId("inspect")).toHaveCount(0);
  await expect(page.locator('[data-testid=slot][data-slot="2"]')).not.toHaveAttribute("data-artwork", "");

  // keyboard: focus a thumbnail → Enter → Place on wall → arrows + Enter
  await thumbs.nth(1).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("inspect")).toBeVisible();
  await page.getByTestId("place").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("slot-picker")).toBeVisible();
  await page.keyboard.press("ArrowRight"); // first empty is 0 -> 1
  await page.keyboard.press("Enter");
  await expect(page.locator('[data-testid=slot][data-slot="1"]')).not.toHaveAttribute("data-artwork", "");

  // drag (desktop pointer): thumbnail → slot 4
  if (testInfo.project.name === "desktop") {
    await dragTo(page, "[data-testid=thumb] >> nth=2", '[data-testid=slot][data-slot="4"]');
    await expect(page.locator('[data-testid=slot][data-slot="4"]')).not.toHaveAttribute("data-artwork", "");
    // wall → wall moves (slot_swap), wall → archive removes
    await dragTo(page, '[data-testid=slot][data-slot="4"]', '[data-testid=slot][data-slot="5"]');
    await expect(page.locator('[data-testid=slot][data-slot="5"]')).not.toHaveAttribute("data-artwork", "");
    await dragTo(page, '[data-testid=slot][data-slot="5"]', "[data-testid=archive] .thumb-grid");
    await expect(page.locator('[data-testid=slot][data-slot="5"]')).toHaveAttribute("data-artwork", "");
  }

  // open with empty slots: auto-filled on open
  await page.getByTestId("open-museum").click();
  await page.getByTestId("confirm-not-yet").click();
  await page.getByTestId("open-museum").click();
  await page.getByTestId("confirm-open").click();
  await page.getByTestId("skip-opening").click();
  await page.getByTestId("keep-decorating").click();
  await expect(page.getByTestId("museum-builder")).toBeVisible();
  await page.getByTestId("open-museum").click();
  await page.getByTestId("confirm-open").click();
  await page.getByTestId("skip-opening").click();
  await page.getByTestId("finish").click();

  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  const sources = ofType(events, "slot_place").map((e) => e.payload.source);
  expect(sources).toContain("tap");
  expect(sources).toContain("keyboard");
  if (testInfo.project.name === "desktop") {
    expect(sources).toContain("drag");
    expect(ofType(events, "slot_swap")[0]?.payload).toEqual({ slotA: 4, slotB: 5 });
    expect(ofType(events, "slot_remove")).toHaveLength(1);
  }
  expect(ofType(events, "slot_place").find((e) => e.payload.source === "keyboard")?.payload.slot).toBe(1);
  expect(ofType(events, "autofill").map((e) => e.payload.trigger)).toEqual(["on_open"]);
  expect(ofType(events, "favorite_toggle")[0]?.payload).toMatchObject({ on: true, from: "inspect" });
  expect(ofType(events, "open_confirm").map((e) => e.payload.confirmed)).toEqual([false, true, true]);
  expect(ofType(events, "museum_open")).toHaveLength(2);
  expect(ofType(events, "revisit_customize")).toHaveLength(1);
  const opens = ofType(events, "artwork_open").map((e) => e.payload.source);
  expect(opens.slice(0, 2)).toEqual(["thumb", "thumb"]);
  expect(ofType(events, "artwork_close").length).toBe(ofType(events, "artwork_open").length);
});

test("Mode C: inspect view arrows, zoom and Escape", async ({ page }, testInfo) => {
  const { study } = await openGame(page, testInfo, { mode: "C" });
  await enterMuseum(page);
  await openArchive(page);
  await page.getByTestId("thumb").nth(3).click();
  await page.getByRole("button", { name: "Next artwork" }).click();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Previous artwork" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("inspect")).toHaveCount(0);
  let evs: Awaited<ReturnType<typeof serverEvents>> = [];
  await expect
    .poll(
      async () => {
        evs = await serverEvents(study);
        return ofType(evs, "artwork_close").length;
      },
      { timeout: 15_000 },
    )
    .toBe(3);
  const order = ofType(evs, "archive_order")[0]!.payload.order;
  const opens = ofType(evs, "artwork_open");
  expect(opens.map((e) => [e.payload.artworkId, e.payload.source])).toEqual([
    [order[3], "thumb"],
    [order[4], "arrow"],
    [order[3], "arrow"],
  ]);
  expect(ofType(evs, "artwork_close").map((e) => e.payload.maxZoom)).toEqual([1, 1.5, 1]);
});

test("Reloading mid-session does not duplicate events on the server", async ({ page }, testInfo) => {
  const { study } = await openGame(page, testInfo, { mode: "C" });
  await enterMuseum(page);
  await openArchive(page);
  await page.getByTestId("fill").click();
  await waitForServerEvent(study, (e) => e.type === "autofill");
  await page.reload();
  await enterMuseum(page);
  await page.getByTestId("fill").click();
  await page.getByTestId("open-museum").click();
  await page.getByTestId("confirm-open").click();
  await page.getByTestId("skip-opening").click();
  await page.getByTestId("finish").click();
  await waitForServerEvent(study, (e) => e.type === "session_end" && e.payload.reason === "finish");
  const events = await serverEvents(study);
  expectCleanLog(events); // seq 0..n-1 per session with no repeats
  expect(new Set(events.map((e) => e.sessionId)).size).toBe(2);
  const ends = ofType(events, "session_end").map((e) => e.payload.reason);
  expect(ends).toContain("pagehide");
  expect(ends).toContain("finish");
});

test("Desktop archive: all 24 thumbnails fit without scrolling and each logs thumb_visible once", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "desktop layout");
  for (const size of [
    { width: 1280, height: 720 },
    { width: 1280, height: 800 },
    { width: 1024, height: 700 },
  ]) {
    await page.setViewportSize(size);
    const study = `${uniqueStudy(testInfo)}_${size.width}x${size.height}`;
    await openGame(page, testInfo, { mode: "C", study });
    await enterMuseum(page);
    await openArchive(page);
    const thumbs = page.getByTestId("thumb");
    await expect(thumbs).toHaveCount(24);
    // let the drawer finish sliding in
    await page.waitForTimeout(500);
    const grid = page.locator(".thumb-grid");
    const scroll = await grid.evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight }));
    expect(scroll.sh, `${size.width}x${size.height}: the grid must not scroll`).toBeLessThanOrEqual(scroll.ch);
    for (const box of await thumbs.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))) {
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.bottom).toBeLessThanOrEqual(size.height);
      expect(box.width).toBeGreaterThanOrEqual(60);
    }
    // the wall slots stay fully on screen beside the open archive (drag targets)
    const drawer = (await page.getByTestId("archive").boundingBox())!;
    for (const box of await page.getByTestId("slot").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))) {
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(drawer.x);
    }
    await page.screenshot({ path: testInfo.outputPath(`archive-${size.width}x${size.height}.png`) });
    // closing and reopening does not log again
    await page.getByRole("button", { name: "Close archive" }).click();
    await openArchive(page);
    await page.getByRole("button", { name: "Close archive" }).click();
    await page.getByTestId("fill").click();
    await page.getByTestId("open-museum").click();
    await page.getByTestId("confirm-open").click();
    await page.getByTestId("skip-opening").click();
    await page.getByTestId("finish").click();
    const events = await waitForServerEvent(study, (e) => e.type === "session_end");
    expectCleanLog(events);
    const order = ofType(events, "archive_order")[0]!.payload.order;
    const seen = ofType(events, "thumb_visible").map((e) => e.payload.artworkId);
    expect([...seen].sort()).toEqual([...order].sort());
    expect(new Set(seen).size).toBe(24);
  }
});
