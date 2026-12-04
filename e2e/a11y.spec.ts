import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { acceptConsent, openGame, waitForServerEvent } from "./helpers.ts";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function expectNoViolations(page: Page, label: string) {
  // let entry animations settle so colors are measured at their final values
  await page.waitForTimeout(700);
  const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const summary = result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
  expect(summary, `${label} has accessibility violations`).toEqual([]);
}

test("Mode A screens have no WCAG A/AA violations", async ({ page }, testInfo) => {
  await openGame(page, testInfo, { mode: "A" });
  await expectNoViolations(page, "consent");
  await acceptConsent(page);
  await expectNoViolations(page, "intro A");
  await page.getByRole("button", { name: "Begin" }).click();
  await expect(page.locator('.rating-btn[data-value="4"]')).toBeEnabled();
  await expectNoViolations(page, "rating A");
});

test("Mode B archive rating screen has no WCAG A/AA violations", async ({ page }, testInfo) => {
  await openGame(page, testInfo, { mode: "B" });
  await acceptConsent(page);
  await page.getByRole("button", { name: "Step inside" }).click();
  await expect(page.locator('.rating-btn[data-value="4"]')).toBeEnabled();
  await expectNoViolations(page, "rating B");
});

test("Museum screens have no WCAG A/AA violations, and Save image downloads a PNG", async ({ page }, testInfo) => {
  const { study } = await openGame(page, testInfo, { mode: "C" });
  await acceptConsent(page);
  await page.getByRole("button", { name: "Step inside" }).click();
  await expect(page.getByTestId("museum-builder")).toBeVisible();
  await expectNoViolations(page, "museum");

  await page.getByTestId("archive-handle").click();
  await expect(page.getByTestId("archive")).toHaveClass(/is-open/);
  await expectNoViolations(page, "archive");

  await page.getByTestId("thumb").first().click();
  await expect(page.getByTestId("inspect")).toBeVisible();
  await expectNoViolations(page, "inspect");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("inspect")).toHaveCount(0);

  if (await page.getByTestId("archive").evaluate((el) => el.classList.contains("is-open"))) {
    await page.getByRole("button", { name: "Close archive" }).click();
  }
  await page.getByTestId("customize").click();
  await expect(page.getByTestId("customize-panel")).toBeVisible();
  await expectNoViolations(page, "customize");
  await page.getByRole("button", { name: "Close customize" }).click();

  await page.getByTestId("fill").click();
  await page.getByTestId("open-museum").click();
  await expect(page.getByTestId("confirm-open")).toBeVisible();
  await expectNoViolations(page, "open dialog");
  await page.getByTestId("confirm-open").click();
  await page.getByTestId("skip-opening").click();
  await expect(page.getByTestId("walkthrough")).toBeVisible();
  await expectNoViolations(page, "walkthrough");

  const download = page.waitForEvent("download");
  await page.getByTestId("save-image").click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("my-tiny-museum.png");
  const path = await file.path();
  const { readFile } = await import("node:fs/promises");
  const bytes = await readFile(path);
  expect([...bytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  expect(bytes.length).toBeGreaterThan(5_000);
  await waitForServerEvent(study, (e) => e.type === "save_image");
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("with reduced motion the opening and walkthrough do not pan, and the wall can be scrolled instead", async ({
    page,
  }, testInfo) => {
    await openGame(page, testInfo, { mode: "C" });
    await acceptConsent(page);
    await page.getByRole("button", { name: "Step inside" }).click();
    await page.getByTestId("fill").click();
    await page.getByTestId("open-museum").click();
    await page.getByTestId("confirm-open").click();
    await expect(page.getByTestId("opening")).toBeVisible();
    await page.getByTestId("skip-opening").click();
    await expect(page.getByTestId("walkthrough")).toBeVisible();
    await page.waitForTimeout(1500);
    const transforms = await Promise.all(
      [".walkthrough-pan", ".walkthrough .wall-slots"].map((sel) =>
        page.locator(sel).evaluate((el) => el.ownerDocument.defaultView!.getComputedStyle(el).transform),
      ),
    );
    for (const t of transforms) expect(["none", "matrix(1, 0, 0, 1, 0, 0)"]).toContain(t);
    await expect(page.getByTestId("plaque")).toHaveCount(6);
  });
});
