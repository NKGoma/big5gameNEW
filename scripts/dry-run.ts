/**
 * M7 dry run: 10 scripted test sessions against a local game + log server, then the analysis.
 *
 *   npm run dry-run [-- --app museum]
 *
 * Museum only for now: the workshop bots come with the workshop's own dry run (workshop M8).
 *
 * Starts the Vite dev server and the log server on spare ports, plays 10 sessions in headless
 * Chromium (3 in Mode A, 3 in Mode B, 4 in Mode C; desktop and phone emulation), waits until every
 * session_end has reached the server, then writes
 *   analysis/sample_data/dryrun.ndjson   the server's log (sorted by session and seq)
 *   analysis/sample_data/metrics.csv     python3 analysis/compute_metrics.py output
 *
 * Bots are pseudo-random but seeded (mulberry32), and they pause like a person (1–4 s between
 * actions, never 15 s without input) so sessions last over a minute and are not flagged as idle.
 * The data is synthetic: it tests the pipeline, not the game's psychometrics.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, devices, type Browser, type Page } from "@playwright/test";
import baseConfig from "../apps/museum/public/research.config.json" with { type: "json" };
import { mulberry32 } from "@little-worlds/measurement";
import { APPS, appArg } from "./app-arg.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const APP_PORT = 5177;
const SERVER_PORT = 8790;
const STUDY = "dryrun";
const OUT_DIR = join(ROOT, "analysis", "sample_data");

type Mode = "A" | "B" | "C";
type Style = "quick" | "explorer" | "customizer" | "rater";
interface BotSpec {
  pid: string;
  mode: Mode;
  mobile: boolean;
  style: Style;
  seed: number;
  /** Stops touching anything for this long once in the museum (looking away): an idle period. */
  lookAwayMs?: number;
}

const BOTS: BotSpec[] = [
  { pid: "dry01", mode: "A", mobile: false, style: "rater", seed: 101 },
  { pid: "dry02", mode: "A", mobile: false, style: "rater", seed: 102 },
  { pid: "dry03", mode: "A", mobile: true, style: "rater", seed: 103 },
  { pid: "dry04", mode: "B", mobile: false, style: "quick", seed: 104, lookAwayMs: 21_000 },
  { pid: "dry05", mode: "B", mobile: false, style: "explorer", seed: 105 },
  { pid: "dry06", mode: "B", mobile: true, style: "customizer", seed: 106 },
  { pid: "dry07", mode: "C", mobile: false, style: "quick", seed: 107 },
  { pid: "dry08", mode: "C", mobile: false, style: "explorer", seed: 108, lookAwayMs: 24_000 },
  { pid: "dry09", mode: "C", mobile: true, style: "explorer", seed: 109 },
  { pid: "dry10", mode: "C", mobile: false, style: "customizer", seed: 110 },
];

// ---------------------------------------------------------------------------------------------
// Servers

function start(cmd: string, args: string[], env: Record<string, string>, cwd = ROOT): ChildProcess {
  // own process group, so stop() also ends the processes these tools spawn
  const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "pipe"], detached: true });
  child.stderr?.on("data", (d: Buffer) => {
    const s = d.toString();
    if (/error/i.test(s)) process.stderr.write(`[${cmd}] ${s}`);
  });
  return child;
}

function stop(child: ChildProcess): void {
  try {
    if (child.pid) process.kill(-child.pid, "SIGTERM");
  } catch {
    // already gone
  }
}

async function waitFor(url: string, timeoutMs = 60_000): Promise<void> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`timed out waiting for ${url}`);
}

// ---------------------------------------------------------------------------------------------
// Bot

class Bot {
  private readonly rng: () => number;
  private browsedArchive = false;
  constructor(
    readonly page: Page,
    readonly spec: BotSpec,
  ) {
    this.rng = mulberry32(spec.seed);
  }

  int(lo: number, hi: number): number {
    return lo + Math.floor(this.rng() * (hi - lo + 1));
  }
  chance(p: number): boolean {
    return this.rng() < p;
  }
  async pause(lo = 1000, hi = 3500): Promise<void> {
    await this.page.waitForTimeout(this.int(lo, hi));
  }
  /** A small pointer movement: a person's hand is never perfectly still. */
  async fidget(): Promise<void> {
    const vp = this.page.viewportSize() ?? { width: 800, height: 600 };
    await this.page.mouse.move(this.int(20, vp.width - 20), this.int(20, vp.height / 2), { steps: 3 });
  }

  async consentAndIntro(): Promise<void> {
    await this.pause();
    await this.page.getByRole("button", { name: "I agree, start" }).click();
    await this.pause();
    await this.page.getByRole("button", { name: this.spec.mode === "A" ? "Begin" : "Step inside" }).click();
  }

  async rateAll(): Promise<void> {
    const lean = this.int(2, 6); // each bot has its own typical rating
    for (let i = 0; i < 24; i++) {
      await this.page
        .getByTestId("rating-counter")
        .filter({ hasText: `${i + 1} / 24` })
        .waitFor();
      const value = Math.min(7, Math.max(1, lean + this.int(-2, 2)));
      const btn = this.page.locator(`.rating-btn[data-value="${value}"]`);
      await btn.waitFor();
      await this.pause(1400, 3000);
      if (this.chance(0.15)) {
        const zoom = this.page.getByRole("button", { name: "Zoom in" });
        if (await zoom.isVisible()) {
          await zoom.click();
          await this.pause(600, 1500);
        }
      }
      while (!(await btn.isEnabled())) await this.page.waitForTimeout(100);
      await btn.click();
    }
  }

  async openArchive(): Promise<void> {
    if (await this.page.getByTestId("archive").evaluate((el) => el.classList.contains("is-open"))) return;
    await this.page.getByTestId("archive-handle").click();
    await this.page.waitForTimeout(400);
    if (this.spec.mobile && !this.browsedArchive) {
      // on a phone the grid scrolls: browse it once, top to bottom and back
      this.browsedArchive = true;
      const grid = this.page.locator(".thumb-grid");
      for (let i = 0; i < 6; i++) {
        await grid.evaluate((el) => el.scrollBy(0, el.clientHeight * 0.6));
        await this.pause(300, 700);
      }
      await grid.evaluate((el) => el.scrollTo(0, 0));
      await this.pause(300, 700);
    }
  }

  async closeArchive(): Promise<void> {
    if (!(await this.page.getByTestId("archive").evaluate((el) => el.classList.contains("is-open")))) return;
    await this.page.getByRole("button", { name: "Close archive" }).click();
    await this.page.waitForTimeout(400);
  }

  /** Opens an artwork, looks at it, maybe zooms / favorites / places it, then leaves. */
  async inspect(index: number, opts: { placeSlot?: number } = {}): Promise<void> {
    await this.openArchive();
    await this.page.getByTestId("thumb").nth(index).click();
    await this.page.getByTestId("inspect").waitFor();
    await this.pause(1500, 4000);
    if (this.chance(0.4)) {
      await this.page.getByRole("button", { name: "Zoom in" }).click();
      await this.pause(800, 2500);
    }
    if (this.chance(0.3)) {
      await this.page.getByRole("button", { name: "Next artwork" }).click();
      await this.pause(1000, 2500);
    }
    if (this.chance(0.35)) {
      await this.page.getByTestId("favorite").click();
      await this.pause(500, 1200);
    }
    if (opts.placeSlot !== undefined) {
      await this.page.getByTestId("place").click();
      await this.pause(600, 1500);
      await this.page.locator(`.picker-slot[data-slot="${opts.placeSlot}"]`).click();
    } else {
      await this.page.getByTestId("inspect-close").click();
    }
    await this.page.getByTestId("inspect").waitFor({ state: "detached" });
    await this.pause(500, 1500);
  }

  async drag(thumbIndex: number, slot: number): Promise<void> {
    await this.openArchive();
    const a = await this.page.getByTestId("thumb").nth(thumbIndex).boundingBox();
    const b = await this.page.locator(`[data-testid=slot][data-slot="${slot}"]`).boundingBox();
    if (!a || !b) throw new Error("drag target not visible");
    const m = this.page.mouse;
    await m.move(a.x + a.width / 2, a.y + a.height / 2);
    await m.down();
    await m.move(a.x + a.width / 2 + 12, a.y + a.height / 2 + 8, { steps: 4 });
    await m.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 16 });
    await m.up();
    await this.pause(700, 1800);
  }

  async customize(n: number): Promise<void> {
    await this.closeArchive();
    await this.page.getByTestId("customize").click();
    const panel = this.page.getByTestId("customize-panel");
    await panel.waitFor();
    const options = panel.locator("button[data-value]");
    const count = await options.count();
    for (let i = 0; i < n; i++) {
      await this.pause(900, 2200);
      await options.nth(this.int(0, count - 1)).click();
    }
    await this.pause(600, 1500);
    await this.page.getByRole("button", { name: "Close customize" }).click();
  }

  async openMuseum(opts: { hesitate?: boolean; watchOpening?: boolean } = {}): Promise<void> {
    await this.closeArchive();
    await this.pause();
    if (opts.hesitate) {
      await this.page.getByTestId("open-museum").click();
      await this.pause(1000, 2000);
      await this.page.getByTestId("confirm-not-yet").click();
      await this.pause();
    }
    await this.page.getByTestId("open-museum").click();
    await this.pause(800, 1800);
    await this.page.getByTestId("confirm-open").click();
    await this.page.getByTestId("opening").waitFor();
    if (opts.watchOpening) {
      await this.page.getByTestId("walkthrough").waitFor({ timeout: 20_000 });
    } else {
      await this.pause(2000, 4000);
      await this.page.getByTestId("skip-opening").click();
    }
    await this.page.getByTestId("walkthrough").waitFor();
  }

  async finish(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      await this.fidget();
      await this.pause(1500, 3000);
    }
    await this.page.getByTestId("finish").click();
    await this.page.getByTestId("end").waitFor();
  }

  // ---- whole sessions

  async play(): Promise<void> {
    const { mode, style } = this.spec;
    await this.consentAndIntro();
    if (mode !== "C") await this.rateAll();
    if (mode === "A") {
      await this.page.getByTestId("end").waitFor();
      return;
    }
    await this.page.getByTestId("museum-builder").waitFor();
    await this.pause();
    if (this.spec.lookAwayMs) {
      await this.inspect(this.int(0, 23));
      await this.page.waitForTimeout(this.spec.lookAwayMs);
    }
    if (style === "quick") return this.playQuick();
    if (style === "explorer") return this.playExplorer();
    return this.playCustomizer();
  }

  /** Looks at a few works, lets the game fill the wall, opens. */
  private async playQuick(): Promise<void> {
    for (let i = 0; i < 5; i++) await this.inspect(this.int(0, 23));
    await this.pause();
    await this.page.getByTestId("fill").click();
    await this.pause(2000, 4000);
    await this.openMuseum({ watchOpening: true });
    await this.finish();
  }

  /** Opens many works, favorites, places by tap (and drag on desktop), rearranges. */
  private async playExplorer(): Promise<void> {
    const n = this.int(8, 12);
    let slot = 0;
    for (let i = 0; i < n; i++) {
      const place = slot < 4 && this.chance(0.45);
      await this.inspect(this.int(0, 23), place ? { placeSlot: slot } : {});
      if (place) slot++;
    }
    if (!this.spec.mobile) {
      await this.drag(this.int(0, 23), 4);
      await this.closeArchive();
      // swap two slots on the wall
      await this.dragSlot(0, 4);
    }
    await this.customize(2);
    await this.openMuseum({ hesitate: true });
    await this.pause();
    await this.finish();
  }

  /** Customizes a lot, uses Fill for me, keeps decorating once, saves an image. */
  private async playCustomizer(): Promise<void> {
    for (let i = 0; i < 3; i++) await this.inspect(this.int(0, 23), i === 0 ? { placeSlot: 2 } : {});
    await this.customize(this.int(5, 8));
    await this.page.getByTestId("fill").click();
    await this.pause();
    await this.openMuseum();
    await this.pause();
    await this.page.getByTestId("keep-decorating").click();
    await this.page.getByTestId("museum-builder").waitFor();
    await this.customize(3);
    await this.openMuseum();
    if (!this.spec.mobile) {
      const dl = this.page.waitForEvent("download");
      await this.page.getByTestId("save-image").click();
      await dl;
    }
    await this.finish();
  }

  private async dragSlot(from: number, to: number): Promise<void> {
    const a = await this.page.locator(`[data-testid=slot][data-slot="${from}"]`).boundingBox();
    const b = await this.page.locator(`[data-testid=slot][data-slot="${to}"]`).boundingBox();
    if (!a || !b) throw new Error("slot not visible");
    const m = this.page.mouse;
    await m.move(a.x + a.width / 2, a.y + a.height / 2);
    await m.down();
    await m.move(a.x + a.width / 2 + 10, a.y + a.height / 2, { steps: 4 });
    await m.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 16 });
    await m.up();
    await this.pause(700, 1800);
  }
}

async function runBot(browser: Browser, spec: BotSpec, endpoint: string): Promise<void> {
  const ctx = await browser.newContext(
    spec.mobile ? { ...devices["Pixel 7"] } : { viewport: { width: 1280, height: 800 }, acceptDownloads: true },
  );
  const page = await ctx.newPage();
  await page.route("**/research.config.json", (route) =>
    route.fulfill({ json: { ...baseConfig, logEndpoint: endpoint, allowedDevices: ["desktop", "mobile"] } }),
  );
  await page.goto(`http://localhost:${APP_PORT}/?mode=${spec.mode}&pid=${spec.pid}&study=${STUDY}`);
  const bot = new Bot(page, spec);
  const t0 = Date.now();
  try {
    await bot.play();
    console.log(
      `  ${spec.pid} (${spec.mode}, ${spec.mobile ? "mobile" : "desktop"}, ${spec.style}) done in ${((Date.now() - t0) / 1000).toFixed(0)} s`,
    );
  } finally {
    await page.waitForTimeout(1500); // let the final flush finish
    await ctx.close();
  }
}

// ---------------------------------------------------------------------------------------------

async function serverLines(dataDir: string): Promise<string[]> {
  const dir = join(dataDir, STUDY);
  let files: string[];
  try {
    files = (await readdir(dir)).filter((f) => f.endsWith(".ndjson")).sort();
  } catch {
    return [];
  }
  const lines: string[] = [];
  for (const f of files) lines.push(...(await readFile(join(dir, f), "utf8")).split("\n").filter((l) => l.trim()));
  return lines;
}

async function main(): Promise<void> {
  if (appArg(process.argv.slice(2), { allowed: APPS }).includes("workshop")) {
    throw new Error("the workshop dry run comes in workshop M8; use --app museum");
  }
  const dataDir = await mkdtemp(join(tmpdir(), "tiny-museum-dryrun-"));
  const endpoint = `http://127.0.0.1:${SERVER_PORT}/events`;
  const children = [
    start(join(ROOT, "node_modules", ".bin", "tsx"), ["server/src/main.ts"], {
      PORT: String(SERVER_PORT),
      DATA_DIR: dataDir,
      ALLOWED_ORIGINS: `http://localhost:${APP_PORT}`,
      RATE_LIMIT_PER_MIN: "100000",
    }),
    start(
      join(ROOT, "node_modules", ".bin", "vite"),
      ["--port", String(APP_PORT), "--strictPort"],
      {},
      join(ROOT, "apps", "museum"),
    ),
  ];
  const browser = await chromium.launch();
  try {
    await waitFor(`http://127.0.0.1:${SERVER_PORT}/health`);
    await waitFor(`http://localhost:${APP_PORT}/`);
    console.log(`dry run: ${BOTS.length} sessions (study "${STUDY}")`);
    const results = await Promise.allSettled(BOTS.map((b) => runBot(browser, b, endpoint)));
    const failed = results.flatMap((r, i) => (r.status === "rejected" ? [`${BOTS[i]!.pid}: ${String(r.reason)}`] : []));
    if (failed.length) throw new Error(`bots failed:\n${failed.join("\n")}`);

    // every session_end must be on the server
    const until = Date.now() + 20_000;
    let lines: string[] = [];
    for (;;) {
      lines = await serverLines(dataDir);
      const ended = new Set(
        lines
          .map((l) => JSON.parse(l) as { type: string; participantId: string })
          .filter((e) => e.type === "session_end")
          .map((e) => e.participantId),
      );
      if (BOTS.every((b) => ended.has(b.pid))) break;
      if (Date.now() > until)
        throw new Error(
          `missing session_end for ${BOTS.filter((b) => !ended.has(b.pid))
            .map((b) => b.pid)
            .join(", ")}`,
        );
      await new Promise((r) => setTimeout(r, 500));
    }

    const events = lines.map((l) => JSON.parse(l) as { sessionId: string; participantId: string; seq: number });
    events.sort((a, b) =>
      a.participantId === b.participantId
        ? a.sessionId === b.sessionId
          ? a.seq - b.seq
          : a.sessionId < b.sessionId
            ? -1
            : 1
        : a.participantId < b.participantId
          ? -1
          : 1,
    );
    await mkdir(OUT_DIR, { recursive: true });
    const ndjson = join(OUT_DIR, "dryrun.ndjson");
    await writeFile(ndjson, events.map((e) => JSON.stringify(e)).join("\n") + "\n");
    console.log(`wrote ${events.length} events to ${ndjson}`);

    const csv = join(OUT_DIR, "metrics.csv");
    const py = spawnSync("python3", [join(ROOT, "analysis", "compute_metrics.py"), ndjson, "-o", csv], { encoding: "utf8" });
    process.stderr.write(py.stderr);
    if (py.status !== 0) throw new Error("compute_metrics.py failed");
    console.log(`wrote ${csv}`);
  } finally {
    await browser.close();
    for (const c of children) stop(c);
    await rm(dataDir, { recursive: true, force: true });
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
