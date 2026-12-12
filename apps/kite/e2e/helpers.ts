import { expect, type Page, type TestInfo } from "@playwright/test";
import type { AnyGameEvent, KiteConfig } from "@little-worlds/schema";
import baseConfig from "../public/research.config.json" with { type: "json" };
import * as shared from "../../../scripts/e2e/shared.ts";
import { KEY_STEP } from "../src/flight/sky.ts";
import { aimFor, keyboardAim } from "../src/camera/camera.ts";
import { BONUS, WONDERS, wondersOf } from "../src/camera/subjects.ts";

export { expectCleanLog, ofType } from "../../../scripts/e2e/shared.ts";

const env = shared.e2eEnv("kite");
export const DATA_DIR = env.dataDir;
export const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
/** The e2e clock: 20× (a whole trip in about a minute). Research builds always run at 1×. */
export const SPEED = 20;
/** The full-session tests' clock: SPEED locally, faster on CI (`E2E_SPEEDUP` in scripts/e2e/shared.ts). */
export const SESSION_SPEED = shared.sessionSpeed(SPEED);

/** Opens Wind Traveller with research.config.json patched to log on the e2e server. */
export async function openKite(
  page: Page,
  testInfo: TestInfo,
  opts: { config?: Partial<KiteConfig>; debug?: boolean; speed?: number; version?: "A" | "B"; sequence?: "S1" | "S2" } = {},
): Promise<{ study: string; pid: string }> {
  const study = shared.uniqueStudy(testInfo);
  const pid = `pid_${testInfo.workerIndex}_${Date.now().toString(36)}`;
  await page.route("**/research.config.json", (route) =>
    route.fulfill({ json: { ...baseConfig, logEndpoint: env.endpoint, ...opts.config } }),
  );
  const q = new URLSearchParams({ pid, study });
  if (opts.debug) q.set("debug", "1");
  q.set("speed", String(opts.speed ?? SPEED));
  if (opts.version) q.set("version", opts.version);
  if (opts.sequence) q.set("sequence", opts.sequence);
  await page.goto(`/?${q.toString()}`);
  return { study, pid };
}

export const serverEvents = (study: string) => shared.serverEvents(env.dataDir, study);
export const waitForServerEvent = (study: string, predicate: (e: AnyGameEvent) => boolean, timeout?: number) =>
  shared.waitForServerEvent(env.dataDir, study, predicate, timeout);

/** Consent (with or without the cursor checkbox), intro, the kite design (Ready). */
export async function startTrip(page: Page, opts: { cursor?: boolean; shape?: string } = {}) {
  if (opts.cursor) await page.getByTestId("consent-optional").click();
  await page.getByRole("button", { name: "I agree, start" }).click();
  await page.getByRole("button", { name: "Begin" }).click();
  await expect(page.getByTestId("design")).toBeVisible();
  if (opts.shape) await page.getByTestId(`shape-${opts.shape}`).check({ force: true });
  await page.getByTestId("ready").click();
}

export interface Policy {
  /** How to choose sky points: pointer clicks or the keyboard marker. */
  input?: "mouse" | "keyboard";
  /** Open the weather card at every step ("constantly"), never, or now and then. */
  checks?: "constantly" | "never" | "sometimes";
  /** Version B check-ins: answer or skip. */
  checkin?: "answer" | "skip";
  /**
   * The two wonders of each landscape: photographed as soon as the landscape opens ("immediately"),
   * only once its time is up ("late", the default), or never (the bot then cannot travel on).
   */
  photos?: "immediately" | "late" | "never";
  /** Now and then open the album and close it again. */
  album?: boolean;
  /** Wait between steps (ms; default 200). Slower bots look more like people at research speed. */
  pace?: number;
  /** Pointer moves to a sky point in this many steps before the click (default 1: a jump). */
  moveSteps?: number;
  /** At this step, open the pause menu for `ms` and resume. */
  pauseOnce?: { atStep: number; ms: number };
  /** At this step, give no input for `ms` (an idle period). */
  idleOnce?: { atStep: number; ms: number };
  /** At this step, stop in the pause menu (a normal end, "stopped"). */
  stopAtStep?: number;
  /** Give up after this long (default 40 min). */
  timeoutMs?: number;
}

// 3 s: a runner rendering at a few frames per second needs more than a second to see a button stable
const tryClick = (page: Page, testId: string) =>
  page
    .getByTestId(testId)
    .click({ timeout: 3_000 })
    .then(
      () => true,
      () => false,
    );

/** What the trip bot looks at on each pass. */
interface Seen {
  checkin: boolean;
  albumOpen: boolean;
  cardOpen: boolean;
  postcard: boolean;
  sky: boolean;
  overtime: boolean;
  travel: boolean;
  travelOn: boolean;
  landscape: "meadow" | "coast" | "summit" | null;
  wonders: string[];
}

/**
 * Everything the bot needs on a pass, read in one round trip: on a runner that renders the scene
 * in software at a few frames per second, every separate query waits for the busy renderer.
 * "Shown" is Playwright's notion of visible: a non-empty box, not `visibility: hidden`.
 */
const look = (page: Page): Promise<Seen> =>
  page.locator("body").evaluate((body) => {
    // the document through the element: this folder compiles without the DOM library
    const doc = body.ownerDocument;
    const el = (id: string) => doc.querySelector(`[data-testid="${id}"]`);
    const shown = (id: string) => {
      const e = el(id);
      if (!e) return false;
      const box = e.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && doc.defaultView?.getComputedStyle(e).visibility !== "hidden";
    };
    return {
      checkin: shown("checkin"),
      albumOpen: shown("album-dialog"),
      cardOpen: shown("weather-close"),
      postcard: shown("postcard-screen"),
      sky: shown("sky"),
      overtime: shown("overtime"),
      travel: shown("travel"),
      travelOn: shown("travel-on"),
      landscape: (el("landscape")?.getAttribute("data-landscape") ?? null) as Seen["landscape"],
      wonders: (el("album")?.getAttribute("data-wonders") ?? "").split(" ").filter(Boolean),
    };
  });

/** The wonders of the landscape shown now that are not in the album yet. */
const missingWonders = (s: Seen): string[] =>
  s.landscape
    ? wondersOf(s.landscape)
        .map((w) => w.id)
        .filter((id) => !s.wonders.includes(id))
    : [];

/**
 * Frames a subject and presses Snap (mouse: the viewpoint button, a click in the sky, the Snap
 * button; keyboard: Tab to the viewpoint, the arrow keys, Enter, then S). Returns whether a photo
 * was taken (the Snap button glowed and the shot counter went up).
 */
export async function photograph(page: Page, subjectId: string, input: "mouse" | "keyboard" = "mouse"): Promise<boolean> {
  const shots = Number(await page.getByTestId("album").getAttribute("data-shots"));
  if (!(await frame(page, subjectId, input))) return false;
  if (input === "keyboard") await page.keyboard.press("s");
  else if (
    !(await page
      .getByTestId("snap")
      .click({ timeout: 5_000 })
      .then(
        () => true,
        () => false,
      ))
  )
    return false;
  return Number(await page.getByTestId("album").getAttribute("data-shots")) > shots;
}

/** Brings a wonder into the viewfinder (its viewpoint, then the kite); true once Snap would take it. */
export async function frame(page: Page, subjectId: string, input: "mouse" | "keyboard" = "mouse"): Promise<boolean> {
  const subject = [...WONDERS, ...BONUS].find((w) => w.id === subjectId);
  if (!subject) throw new Error(`unknown subject ${subjectId}`);
  const aim = aimFor(subject)!;
  const sky = page.getByTestId("sky");
  // between landscapes the sky ignores clicks: wait until the next landscape is there
  await expect(page.getByTestId("traveling")).toHaveCount(0, { timeout: 20_000 });
  // a version B check-in can open at any moment: give up this attempt, the caller answers it
  if (await page.getByTestId("checkin").isVisible()) return false;
  const vp = page.getByTestId(`viewpoint-${aim.viewpoint}`);
  if ((await vp.getAttribute("aria-pressed")) !== "true") {
    if (input === "keyboard") {
      await vp.focus();
      await page.keyboard.press("Enter");
    } else if (
      !(await vp.click({ timeout: 5_000 }).then(
        () => true,
        () => false,
      ))
    )
      return false;
  }
  if (input === "keyboard") {
    const k = keyboardAim(subject)!;
    await sky.focus();
    // the marker shows once an arrow is pressed; read where it is, then walk it to the aim
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowDown");
    const [mx, my] = ((await sky.getAttribute("data-marker")) ?? "0.5,0.45").split(",").map(Number) as [number, number];
    const right = Math.round((k.kite.x - mx) / KEY_STEP);
    const down = Math.round((k.kite.y - my) / KEY_STEP);
    for (let i = 0; i < Math.abs(right); i++) await page.keyboard.press(right > 0 ? "ArrowRight" : "ArrowLeft");
    for (let i = 0; i < Math.abs(down); i++) await page.keyboard.press(down > 0 ? "ArrowDown" : "ArrowUp");
    await page.keyboard.press("Enter");
  } else {
    const box = (await sky.boundingBox())!;
    await page.mouse.click(box.x + box.width * aim.kite.x, box.y + box.height * aim.kite.y);
  }
  // wait for the glide and the pan to end: Snap glows when this subject is in the frame (the last
  // one photographed can still be in it as the kite sets off)
  return page
    .getByTestId("snap")
    .and(page.locator(`[data-subject="${subjectId}"]`))
    .waitFor({ timeout: 8_000 })
    .then(
      () => true,
      () => false,
    );
}

/** Plays from the meadow to grandma's postcard (Finish), or until Stop; returns what was seen. */
export async function playTrip(
  page: Page,
  p: Policy = {},
): Promise<{ landscapes: string[]; postcard: string | null; stopped?: boolean }> {
  const photos = p.photos ?? "late";
  const landscapes: string[] = [];
  let paused = false;
  let idled = false;
  const sky = page.getByTestId("sky");
  const until = Date.now() + (p.timeoutMs ?? 40 * 60_000);
  for (let step = 0; Date.now() < until; step++) {
    const seen = await look(page);
    if (seen.checkin) {
      if (p.checkin === "answer") {
        await page.getByTestId("worry-2").check({ force: true });
        await page.getByTestId("irritation-1").check({ force: true });
        await tryClick(page, "checkin-continue");
      } else await tryClick(page, "checkin-skip");
      continue;
    }
    // an album or weather card left open (a close that failed on a slow machine) is closed first:
    // the bot never plays behind a dialog, and an idle bot would stop the landscape clock
    if (seen.albumOpen) {
      await tryClick(page, "album-close");
      continue;
    }
    if (seen.cardOpen) {
      await tryClick(page, "weather-close");
      continue;
    }
    if (seen.postcard) {
      const text = await page.getByTestId("postcard").innerText();
      // one line per paragraph, however the browser spaces them
      const lines = text
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
        .join("\n");
      await page.getByTestId("finish").click();
      return { landscapes, postcard: lines };
    }
    // note the landscape first: a bot can spend a whole (sped-up) landscape photographing
    if (seen.sky && seen.landscape && landscapes.at(-1) !== seen.landscape) landscapes.push(seen.landscape);
    // "constantly": a look at the weather on every pass, also the passes that photograph (a fast
    // clock can end a landscape while the bot is still taking its photos)
    if (p.checks === "constantly" && seen.sky && (await tryClick(page, "weather-vane"))) await tryClick(page, "weather-close");
    const timeUp = seen.overtime || seen.travel;
    if (seen.sky && (photos === "immediately" || (photos === "late" && timeUp))) {
      const missing = missingWonders(seen);
      if (missing.length > 0) {
        await photograph(page, missing[0]!, p.input === "keyboard" ? "keyboard" : "mouse");
        continue;
      }
    }
    if (seen.travelOn) {
      await tryClick(page, "travel-on");
      continue;
    }
    if (!seen.sky) {
      await page.waitForTimeout(150);
      continue;
    }
    // one-shot actions fire at the first flying step at or after their step (photographing,
    // travelling and check-ins skip steps)
    if (p.stopAtStep !== undefined && step >= p.stopAtStep) {
      await page.getByTestId("pause").click();
      await page.getByTestId("stop").click();
      return { landscapes, postcard: null, stopped: true };
    }
    if (p.pauseOnce && !paused && step >= p.pauseOnce.atStep) {
      paused = true;
      await page.getByTestId("pause").click();
      await page.waitForTimeout(p.pauseOnce.ms);
      await page.getByTestId("resume").click();
    }
    if (p.idleOnce && !idled && step >= p.idleOnce.atStep) {
      idled = true;
      await page.waitForTimeout(p.idleOnce.ms);
    }
    if (p.input === "keyboard") {
      await sky.focus();
      await page.keyboard.press(["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"][step % 4]!);
      await page.keyboard.press("Enter");
    } else {
      const box = (await sky.boundingBox())!;
      const x = box.x + box.width * (0.15 + ((step * 37) % 70) / 100);
      const y = box.y + box.height * (0.15 + ((step * 23) % 60) / 100);
      if ((p.moveSteps ?? 1) > 1) await page.mouse.move(x, y, { steps: p.moveSteps });
      await page.mouse.click(x, y);
    }
    const check = p.checks === "sometimes" && step % 7 === 0; // "constantly" checked above
    if (check && (await tryClick(page, "weather-vane"))) await tryClick(page, "weather-close");
    if (p.album && step % 11 === 3 && (await tryClick(page, "album"))) await tryClick(page, "album-close");
    if (step % 13 === 5) await tryClick(page, `viewpoint-${step % 3}`);
    await page.waitForTimeout(p.pace ?? 200);
  }
  throw new Error("the trip did not end");
}
