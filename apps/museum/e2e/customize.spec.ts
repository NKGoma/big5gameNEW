import { expect, test } from "@playwright/test";
import { acceptConsent, expectCleanLog, ofType, openGame, waitForServerEvent } from "./helpers.ts";

test("Customize: wall, lighting, frames (all and per slot) and furniture are logged and kept in museum_open", async ({
  page,
}, testInfo) => {
  const { study } = await openGame(page, testInfo, { mode: "C" });
  await acceptConsent(page);
  await page.getByRole("button", { name: "Step inside" }).click();
  await page.getByTestId("fill").click();
  await page.getByTestId("customize").click();
  const panel = page.getByTestId("customize-panel");
  await panel.getByRole("button", { name: "Deep blue" }).click();
  await panel.getByRole("button", { name: "Spotlights" }).click();
  await panel.getByRole("button", { name: "Gilded" }).click();
  await panel.getByRole("button", { name: "Plant" }).click();
  await expect(page.getByTestId("museum-room")).toHaveAttribute("data-wall", "deep-blue");
  await expect(page.getByTestId("museum-room")).toHaveAttribute("data-lighting", "spotlights");
  await panel.getByRole("button", { name: "Close customize" }).click();

  // per-slot frame from the inspect view of a displayed artwork
  await page.locator('[data-testid=slot][data-slot="3"] .slot-painting').click();
  await page.getByRole("group", { name: "Frame for this place" }).getByRole("button", { name: "Natural wood" }).click();
  await page.getByTestId("inspect-close").click();

  await page.getByTestId("open-museum").click();
  await page.getByTestId("confirm-open").click();
  await page.getByTestId("skip-opening").click();
  await page.getByTestId("finish").click();

  const events = await waitForServerEvent(study, (e) => e.type === "session_end");
  expectCleanLog(events);
  expect(ofType(events, "customize").map((e) => e.payload)).toEqual([
    { target: "wall", value: "deep-blue" },
    { target: "lighting", value: "spotlights" },
    { target: "frame", value: "gilded" },
    { target: "furniture", value: "plant:on" },
    { target: "frame", value: "natural-wood", slot: 3 },
  ]);
  expect(ofType(events, "artwork_open")[0]?.payload.source).toBe("slot");
  expect(ofType(events, "museum_open")[0]?.payload.settings).toEqual({
    wall: "deep-blue",
    lighting: "spotlights",
    frames: ["gilded", "gilded", "gilded", "natural-wood", "gilded", "gilded"],
    furniture: ["plant"],
  });
});
