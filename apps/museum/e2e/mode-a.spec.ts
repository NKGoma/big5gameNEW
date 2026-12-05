import { expect, test } from "@playwright/test";
import { acceptConsent, expectCleanLog, ofType, openGame, rateAll, serverEvents, waitForServerEvent } from "./helpers.ts";

test("Mode A: consent → intro → 24 ratings → thank you; session_end reaches the server", async ({ page }, testInfo) => {
  const { study, pid } = await openGame(page, testInfo, { mode: "A" });
  await acceptConsent(page);
  await expect(page.getByTestId("intro")).toBeVisible();
  // no museum anywhere in Mode A
  await expect(page.getByTestId("museum-room")).toHaveCount(0);
  await page.getByRole("button", { name: "Begin" }).click();

  // zoom with the buttons on the first screen
  await expect(page.getByRole("button", { name: "Zoom in" })).toBeVisible();
  await page.locator(".rating-btn").first().waitFor();
  await expect(page.locator('.rating-btn[data-value="1"]')).toBeEnabled();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(page.getByTestId("zoombox")).toHaveAttribute("data-scale", "2.25");

  await rateAll(page);
  await expect(page.getByTestId("end")).toBeVisible();
  await expect(page.getByText("Thank you!")).toBeVisible();

  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  expect(new Set(events.map((e) => e.participantId))).toEqual(new Set([pid]));
  expect(ofType(events, "session_end")[0]?.payload.reason).toBe("finish");

  const order = ofType(events, "archive_order")[0]!.payload.order;
  const given = ofType(events, "rating_given");
  expect(given).toHaveLength(24);
  expect(given.map((e) => e.payload.artworkId)).toEqual(order);
  expect(given.map((e) => e.payload.value)).toEqual(order.map((_, i) => (i % 7) + 1));
  for (const g of given) expect(g.payload.latencyMs).toBeGreaterThanOrEqual(0);

  expect(ofType(events, "artwork_open")).toHaveLength(24);
  expect(ofType(events, "artwork_close")).toHaveLength(24);
  expect(ofType(events, "zoom").length).toBeGreaterThanOrEqual(1);
  expect(ofType(events, "zoom")[0]?.payload).toMatchObject({ input: "button", fromScale: 1 });
  expect(ofType(events, "artwork_close")[0]?.payload.maxZoom).toBe(2.25);

  // phases: intro → rating → end; no museum events in Mode A
  const phases = ofType(events, "phase_enter").map((e) => e.payload.phase);
  expect(phases).toEqual(["intro", "rating", "end"]);
  for (const t of ["slot_place", "museum_open", "archive_toggle", "favorite_toggle"] as const)
    expect(ofType(events, t)).toHaveLength(0);
});

test("Mode A: a reload reproduces the same order for the same participant", async ({ page }, testInfo) => {
  const { study, pid } = await openGame(page, testInfo, { mode: "A" });
  await acceptConsent(page);
  await page.reload();
  await acceptConsent(page);
  let all: Awaited<ReturnType<typeof serverEvents>> = [];
  await expect
    .poll(
      async () => {
        all = await serverEvents(study);
        return ofType(all, "archive_order").length;
      },
      { timeout: 15_000 },
    )
    .toBe(2);
  const orders = ofType(all, "archive_order").map((e) => e.payload.order.join(","));
  expect(new Set(orders).size).toBe(1);
  expect(new Set(all.map((e) => e.sessionId)).size).toBe(2);
  expect(all.every((e) => e.participantId === pid)).toBe(true);
});

test("Declining consent sends nothing", async ({ page }, testInfo) => {
  const { study } = await openGame(page, testInfo, { mode: "A" });
  await page.getByRole("button", { name: "No, thanks" }).click();
  await expect(page.getByTestId("declined")).toBeVisible();
  await page.waitForTimeout(6000);
  expect(await serverEvents(study)).toEqual([]);
});

test("Device policy: a blocked device sees a friendly screen and only device_info is logged", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "mobile emulation only");
  const { study } = await openGame(page, testInfo, { mode: "C", config: { allowedDevices: ["desktop"] } });
  await expect(page.getByTestId("device-blocked")).toBeVisible();
  await expect(page.getByText("Please play on a computer")).toBeVisible();
  const events = await waitForServerEvent(study, (e) => e.type === "device_info");
  expect(events.map((e) => e.type).sort()).toEqual(["device_info", "session_start"]);
});
