import { type Page, type TestInfo } from "@playwright/test";
import type { AnyGameEvent, KnownNew, RobinSettings, TaxiConfig } from "@little-worlds/schema";
import baseConfig from "../public/research.config.json" with { type: "json" };
import * as shared from "../../../scripts/e2e/shared.ts";
import { COPY } from "../src/copy.ts";
import dinerData from "../data/diner.json" with { type: "json" };
import { solution, type BoxSpec, type PuzzleType } from "../src/diner/puzzles.ts";

export { expectCleanLog, ofType } from "../../../scripts/e2e/shared.ts";

const env = shared.e2eEnv("taxi");
export const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
/** The e2e clock: a whole shift in about a minute. Research builds always run at 1×. */
export const SPEED = 12;
/**
 * Whole shifts run slower: a window of 25 s must leave the bot the time to write three lines, also on a
 * busy machine that needs half a second per click.
 */
export const SESSION_SPEED = 8;

/** Opens First Shift with research.config.json patched to log on the e2e server. `debug` gives the robot driver. */
export async function openTaxi(
  page: Page,
  testInfo: TestInfo,
  opts: { config?: Partial<TaxiConfig>; debug?: boolean; speed?: number; station?: string } = {},
): Promise<{ study: string; pid: string }> {
  const study = shared.uniqueStudy(testInfo);
  const pid = `pid_${testInfo.workerIndex}_${Date.now().toString(36)}`;
  await page.route("**/research.config.json", (route) =>
    route.fulfill({ json: { ...baseConfig, logEndpoint: env.endpoint, ...opts.config } }),
  );
  const q = new URLSearchParams({ pid, study, speed: String(opts.speed ?? SPEED) });
  if (opts.debug ?? true) q.set("debug", "1");
  if (opts.station) q.set("station", opts.station);
  await page.goto(`/?${q.toString()}`);
  return { study, pid };
}

export const waitForServerEvent = (study: string, predicate: (e: AnyGameEvent) => boolean, timeout?: number) =>
  shared.waitForServerEvent(env.dataDir, study, predicate, timeout);

export type Trait = "conscientious" | "social" | "kind" | "worried";
/** v3 PRD §11: what a bot does about Robin. `answer`: nothing here means that it never answers. */
export interface RobinPolicy {
  settings: RobinSettings;
  /** Break 3: other settings. */
  again?: RobinSettings;
  answer?: "go" | "draft" | "self";
  /** Opens the details of every notice, and takes back the two mistakes. */
  checks?: boolean;
  keep: boolean;
  at20: boolean;
}
export const ROBIN_BOTS = {
  delegates: {
    settings: { payments: "any", messages: "anyone", reports: "wrong", undo: "10s", noAnswer: "decide" },
    answer: "go",
    keep: true,
    at20: true,
  },
  myself: {
    settings: { payments: "never", messages: "never", reports: "every", undo: "30s", noAnswer: "wait" },
    answer: "self",
    keep: false,
    at20: false,
  },
  checks: {
    settings: { payments: "never", messages: "never", reports: "every", undo: "next_stop", noAnswer: "wait" },
    answer: "draft",
    checks: true,
    keep: true,
    at20: false,
  },
  silent: {
    settings: { payments: "up_to_2", messages: "work", reports: "breaks", undo: "30s", noAnswer: "wait" },
    keep: true,
    at20: false,
  },
} as const satisfies Record<string, RobinPolicy>;

export interface Policy {
  /** Default: never answers. */
  robin?: RobinPolicy;
  /** The option coded 1 in every choice, the other one, or a mix by the number of the fare or break. */
  open: boolean | ((n: number) => boolean);
  /** The option coded 1 for the other traits (default: the other one everywhere). */
  traits?: Partial<Record<Trait, boolean | ((n: number) => boolean)>>;
  /** Every menu with Tab, arrows, Space and Enter instead of the mouse. */
  keyboard?: boolean;
  /** Keys 1–7 pressed once the shift runs: [fare, key]. */
  radio?: readonly (readonly [number, string])[];
  /** Milliseconds before every choice (a real-time run). */
  think?: number;
  /** Milliseconds over the page picked at the diner, before the paper is put down (none: like every choice). */
  read?: number;
  /** Puzzle boxes: solve them (default), put them down, or wait until they open by themselves. */
  boxes?: "solve" | "put_down" | "wait";
  /** Called on every screen, before the bot acts. */
  onScreen?: (screen: string) => Promise<void>;
}

/** Tabs to a control and presses a key on it: nothing here uses the mouse. */
async function press(page: Page, selector: string, key: "Enter" | "Space"): Promise<void> {
  const target = page.locator(selector).first();
  await target.waitFor();
  for (let i = 0; i < 25; i++) {
    if (await target.evaluate((e) => e === e.ownerDocument.activeElement)) return page.keyboard.press(key);
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${selector}`);
}

const button = (scope: string, name: string) => `${scope} button:text-is("${name}")`;

async function choose(page: Page, p: Policy, scope: string, option: string): Promise<void> {
  if (p.keyboard) {
    // Tab enters the group at its first option; an arrow key moves to the other one
    await press(page, `${scope} input[type=radio]`, "Space");
    const input = page.locator(`${scope} [data-testid="option-${option}"] input`);
    for (let i = 0; i < 2 && !(await input.isChecked()); i++) await page.keyboard.press("ArrowRight");
    await press(page, button(scope, COPY.choose), "Enter");
  } else {
    await page.locator(`${scope} [data-testid="option-${option}"]`).click();
    await page.locator(button(scope, COPY.choose)).click();
  }
}
const push = (page: Page, p: Policy, selector: string) =>
  p.keyboard ? press(page, selector, "Enter") : page.locator(selector).first().click();

/** Consent, sound check, intro. */
export async function startShift(page: Page, p: Pick<Policy, "keyboard" | "onScreen"> = {}): Promise<void> {
  const as = { open: false, ...p };
  await push(page, as, 'button:text-is("I agree, start")');
  await page.getByTestId("soundcheck").waitFor();
  await p.onScreen?.("soundcheck");
  await push(page, as, button(shared.testId("soundcheck"), COPY.soundcheckOk));
  await page.locator("[data-ready=true]").waitFor();
  await p.onScreen?.("intro");
  await push(page, as, button(shared.testId("intro"), COPY.begin));
}

/** The car lot, ten fares driven by the robot driver, four breaks, "Shift done". Returns the end card's words. */
export async function playShift(page: Page, p: Policy): Promise<string> {
  const open = (n: number) => (typeof p.open === "function" ? p.open(n) : p.open);
  const think = () => (p.think ? page.waitForTimeout(p.think) : Promise.resolve());
  await page.getByTestId("lot").waitFor();
  await p.onScreen?.("cab");
  await think();
  await choose(page, p, shared.testId("cab"), open(1) ? "mural" : "plain");
  await page.getByTestId("dash").waitFor();
  await p.onScreen?.("dash");
  await think();
  await choose(page, p, shared.testId("dash"), open(1) ? "dragon" : "dice");
  const routes: KnownNew[] = Array.from({ length: 11 }, (_, fare) => (open(fare) ? "new" : "known"));
  // evaluated as text: tsx wraps functions in a helper the page does not have
  const is = (t: Trait, n: number) => {
    const x = p.traits?.[t] ?? false;
    return typeof x === "function" ? x(n) : x;
  };
  const habits = routes.map((_, fare) => {
    const c = is("conscientious", fare);
    const e = is("social", fare);
    const robin = { ...(p.robin?.answer ? { robin: p.robin.answer } : {}), checks: p.robin?.checks ?? false };
    return {
      ...robin,
      rules: c,
      fuel: c,
      tidy: c,
      returns: c,
      chats: e,
      channel: e,
      kind: is("kind", fare),
      worries: is("worried", fare),
    };
  });
  await page.evaluate(
    `window.__taxi.drive((fare) => ${JSON.stringify(routes)}[fare], (fare) => ${JSON.stringify(habits)}[fare] ?? {})`,
  );
  const radio = [...(p.radio ?? [])];
  const robin: RobinPolicy = p.robin ?? ROBIN_BOTS.silent;
  /** Robin's five settings, on the screen of break 2 or the open one of break 3. */
  async function set(to: RobinSettings, was?: RobinSettings) {
    for (const [k, v] of Object.entries(to)) {
      if (was?.[k as keyof RobinSettings] === v) continue;
      const input = page.locator(`[data-testid="setting-${k}-${v}"] input`);
      if (p.keyboard) {
        await press(page, `[data-testid="setting-${k}"] input${was ? ":checked" : ""}`, "Space");
        for (let i = 0; i < 4 && !(await input.isChecked()); i++) await page.keyboard.press("ArrowDown");
      } else await input.check();
    }
    await push(page, p, button(shared.testId("diner"), COPY.robin.confirm));
  }

  let before = "";
  for (;;) {
    const seen = await shared.readPage(page, {
      shown: {
        over: shared.testId("shift-done"),
        ride: shared.testId("ride"),
        book: shared.testId("logbook-end"),
        tips: shared.testId("tip-pool"),
        harbor: shared.testId("harbor"),
        scene: shared.testId("harbor-scene"),
        keep: shared.testId("robin-keep"),
        wtp: shared.testId("robin-wtp"),
      },
      attr: {
        screen: [shared.testId("diner"), "data-screen"],
        n: [shared.testId("diner"), "data-break"],
        fare: [shared.testId("hud"), "data-fare"],
        stage: [shared.testId("hud"), "data-stage"],
        cells: [shared.testId("puzzle-box"), "data-cells"],
      },
    });
    if (seen.shown.over) break;
    const other = seen.shown.ride
      ? "ride"
      : seen.shown.book
        ? "book"
        : seen.shown.tips
          ? "tips"
          : seen.shown.harbor
            ? "harbor"
            : seen.shown.scene
              ? "scene"
              : seen.shown.keep
                ? "keep"
                : seen.shown.wtp
                  ? "wtp"
                  : null;
    if (other) {
      await p.onScreen?.(other);
      await think();
      const social = is("social", Number(seen.attr.fare));
      if (other === "ride") await choose(page, p, shared.testId("ride"), social ? "group" : "solo");
      else if (other === "book") await openPages();
      else if (other === "keep") await push(page, p, `[data-testid="robin-answer-${robin.keep ? "keep" : "remove"}"]`);
      else if (other === "wtp") await push(page, p, `[data-testid="robin-answer-${robin.at20 ? "yes" : "no"}"]`);
      else if (other === "tips") await tipPool(is("kind", 10));
      else if (other === "harbor") await choose(page, p, shared.testId("harbor"), social ? "join" : "home");
      else await push(page, p, button(shared.testId("harbor-scene"), COPY.headHome));
      await page.waitForTimeout(60);
      continue;
    }
    const n = Number(seen.attr.n);
    const screen = seen.attr.screen ?? null;
    if (!screen) {
      const next = radio[0];
      if (next && Number(seen.attr.fare) >= next[0] && seen.attr.stage === "driving") {
        await page.keyboard.press(next[1]);
        radio.shift();
      }
      before = "";
      await page.waitForTimeout(150);
      continue;
    }
    const key = `${n} ${screen}`;
    if (key === before) {
      await page.waitForTimeout(100);
      continue;
    }
    before = key;
    await p.onScreen?.(screen);
    // the last half minute may begin in the middle of a choice, which is then left open
    await sit(screen, n, seen.attr.cells ?? "").catch(async (err: unknown) => {
      const now = await page
        .getByTestId("diner")
        .getAttribute("data-screen", { timeout: 1_000 })
        .catch(() => null);
      if (now === screen) throw err;
    });
  }
  /** The six splits: the most even one, or the most for oneself. */
  async function tipPool(kind: boolean) {
    const at = shared.testId("tip-pool");
    await push(page, p, button(at, COPY.tipPool.begin));
    for (let k = 1; k <= 6; k++) {
      await page.locator(`${at}[data-order="${k}"]`).waitFor();
      await p.onScreen?.(`tips ${k}`);
      await think();
      const splits = (await page.locator(`${at} input`).evaluateAll((es) => es.map((e) => e.getAttribute("aria-label")!))).map(
        (x) => x.match(/\d+/g)!.map(Number) as [number, number],
      );
      const value = ([self, other]: [number, number]) => (kind ? -Math.abs(self - other) : self);
      const best = splits.indexOf([...splits].sort((a, b) => value(b) - value(a))[0]!);
      if (p.keyboard) {
        await press(page, `${at} input`, "Space");
        for (let i = 0; i < best; i++) await page.keyboard.press("ArrowRight");
        await press(page, button(at, COPY.tipPool.confirm), "Enter");
      } else {
        await page.locator(`${at} [data-testid="tip-${best}"]`).check({ force: true });
        await page.locator(button(at, COPY.tipPool.confirm)).click();
      }
    }
    await page.getByTestId("harbor").waitFor();
  }
  /** Confirms the open lines of a logbook page. */
  async function fill(at: string, wait = 3, from = 0) {
    for (let i = from; i < 3; i++) {
      await push(page, p, button(`${at} li:nth-child(${i + 1})`, COPY.confirm));
      if (i < wait) await page.locator(`${at} li:nth-child(${i + 1})[data-done="true"]`).waitFor({ timeout: 20_000 });
    }
  }
  /** The open pages at the end of the shift, some perhaps begun in a break: the last line of a page turns it. */
  async function openPages() {
    const at = shared.testId("logbook-end");
    const pages = Number((await page.locator(`${at} p`).first().innerText()).match(/\d+$/)![0]);
    for (let k = 1; k <= pages; k++) {
      const open = page.locator(`${at}[data-page="${k}"]`);
      await open.waitFor({ timeout: 20_000 });
      const begun = Number(await open.getAttribute("data-fields"));
      await think();
      await fill(at, 2, begun);
    }
    await page.locator(at).waitFor({ state: "detached", timeout: 20_000 });
  }
  async function sit(screen: string, n: number, cells0: string) {
    const at = shared.testId("diner");
    if (["seat", "voucher", "meal", "dish", "jukebox", "paper", "boxes"].includes(screen)) await think();
    if (screen.startsWith("robin")) await think();
    if (screen === "robin_install") await push(page, p, button(at, COPY.robin.ok));
    else if (screen === "robin_setup") await set(robin.settings);
    else if (screen === "robin_settings") {
      await push(page, p, button(at, robin.again ? COPY.robin.openSettings : COPY.robin.leaveSettings));
      if (!robin.again) return;
      await p.onScreen?.("robin_settings_open");
      await think();
      await set(robin.again, robin.settings);
    } else if (screen === "seat") await choose(page, p, at, is("social", n) ? "counter" : "booth");
    else if (screen === "voucher") await push(page, p, `[data-testid="voucher-${is("kind", n) ? "give" : "keep"}"]`);
    else if (screen === "closing") {
      const now = is("conscientious", n);
      await think();
      await choose(page, p, shared.testId("logbook-when"), now ? "now" : "later");
      await p.onScreen?.(now ? "logbook" : "pinball");
      if (now) await fill(at);
    } else if (screen === "meal") await push(page, p, button(at, COPY.eat));
    else if (screen === "dish") {
      const dish = (await page
        .locator('[data-testid="diner"] label.option')
        .evaluateAll((es) => es.map((e) => e.getAttribute("data-testid")!.replace("option-", "")))) as string[];
      const known = "eggs_on_toast";
      await choose(page, p, at, open(n) ? dish.find((d) => d !== known)! : known);
    } else if (screen === "jukebox") await push(page, p, `[data-testid="song-${open(n) ? "complex" : "conventional"}"] button`);
    else if (screen === "paper") {
      const page_ = `[data-testid="page-${open(n) ? "ideas" : "light"}"]`;
      if ((await page.locator(page_).getAttribute("data-open")) === "false") await push(page, p, `${page_} button.paper-turn`);
      await think();
      await push(page, p, button(page_, COPY.paperRead));
    } else if (screen === "reading") {
      await page.waitForTimeout(p.read ?? p.think ?? 0);
      await push(page, p, button(at, COPY.paperDown));
    } else if (screen === "boxes") await choose(page, p, at, open(n) ? "intricate" : "simple");
    else if (screen === "puzzle") {
      if (p.boxes === "put_down") await push(page, p, button(at, COPY.putDown));
      else if (p.boxes !== "wait") {
        const { type, simple, intricate } = dinerData.puzzleByBreak[String(n) as "2" | "3" | "4"];
        const spec: BoxSpec = open(n) ? intricate : simple;
        const cells = cells0.split(",").map(Number);
        // the box may open by itself first (its 30 s run faster too)
        for (const i of solution(type as PuzzleType, spec, cells)) {
          const part = page.locator(`[data-testid="part-${i}"]`);
          if (!(await part.count())) break;
          await (p.keyboard ? press(page, `[data-testid="part-${i}"]`, "Enter") : part.click({ timeout: 2_000 })).catch(() => {});
        }
      }
    }
  }
  await p.onScreen?.("over");
  const words = (await page.getByTestId("shift-done").innerText()).trim();
  await push(page, p, button(shared.testId("shift-done"), COPY.headHome));
  return words;
}
