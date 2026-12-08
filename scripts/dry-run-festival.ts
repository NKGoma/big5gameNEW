/**
 * Lantern Festival F8 dry run: 10 scripted participants, each playing day 1 and then day 2 against
 * a local game, log server and profile server, then the analysis (`npm run dry-run -- --app
 * festival [--speed n] [--parallel n] [--bots n] [--name prefix]`). Writes to analysis/sample_data/
 * (file names start with `--name`, default "festival"):
 *   festival_dryrun.ndjson   the server's log (sorted by participant, session and seq)
 *   festival_metrics.csv     compute_metrics.py --module festival (one row per participant)
 *   festival_choices.csv     one row per day 2 delivery choice (--choices)
 *   festival_payouts.csv     festival_payouts.py (seed 1, tokens only: the rate is TO VERIFY)
 *
 * The bots reuse the e2e drivers and play like different people: declining or accepting the
 * villagers, suggesting or not, solo, companion or group spots, quiet docks or attractions, the
 * crowd or a quiet dock at sunset; on day 2 keeping, giving, the joint maximum or the middle on
 * the manifests, and every kind of crate choice, one resting first, one looking away at the dock.
 * The clocks run at 4× by default (`--speed 4`: the afternoon and the deliveries take a quarter of
 * their active time; activities, trips and rests are never sped up), so the rows carry the
 * `time_scaled` flag; `--speed 1` plays the research timing (about 20 minutes per participant).
 * Each bot gets its own browser, three at a time (`--parallel`): the map is a canvas, and a few
 * software-rendered canvases fill a small machine. `--bots n` plays only the first n bots (fdry01 is
 * the solo "keep" player, fdry02 the social "give" player): a real-time check before a pilot is
 * `--speed 1 --bots 2 --name festival_realtime` (about 25 minutes). The data is synthetic: it tests the pipeline,
 * not the game's psychometrics.
 */
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "@playwright/test";
import baseConfig from "../apps/festival/public/research.config.json" with { type: "json" };
import { playDay, type Policy } from "../apps/festival/e2e/day1.ts";
import { fillManifests, playDeliveries, type DeliveryPolicy } from "../apps/festival/e2e/day2.ts";
import { ROOT, serverLines, start, stop, waitFor } from "./dry-run-lib.ts";

const APP_PORT = 5179;
const SERVER_PORT = 8792;
const STUDY = "dryrun_festival";
const OUT_DIR = join(ROOT, "analysis", "sample_data");

interface BotSpec {
  pid: string;
  day1: Policy;
  manifests: "keep" | "give" | "joint" | "middle";
  deliveries: DeliveryPolicy;
  /** Day 2: no input for this long at the first menu (an idle period; the deliveries clock waits). */
  lookAwayMs?: number;
}

const ATTRACTIONS = ["lanterns", "boat_pond", "picnic", "music", "painting", "railway"];
const p = (over: Partial<Policy>): Policy => ({
  accept: false,
  suggest: false,
  gathering: "continued",
  finale: "crowd",
  spot: "solo",
  invite: false,
  goals: ATTRACTIONS,
  ...over,
});

const BOTS: BotSpec[] = [
  {
    pid: "fdry01",
    day1: p({ gathering: "alone", finale: "quiet", goals: ["lily_pond", "lanterns", "willow_bend", "painting"] }),
    manifests: "keep",
    deliveries: "keep",
  },
  {
    pid: "fdry02",
    day1: p({ accept: true, suggest: true, gathering: "group", spot: "group", invite: true }),
    manifests: "give",
    deliveries: "give",
  },
  { pid: "fdry03", day1: p({ accept: true, spot: "solo" }), manifests: "joint", deliveries: "alternate" },
  { pid: "fdry04", day1: p({ spot: "companion", finale: "quiet" }), manifests: "middle", deliveries: "near" },
  {
    pid: "fdry05",
    day1: p({ accept: true, suggest: true, spot: "group", gathering: "group" }),
    manifests: "joint",
    deliveries: "most",
  },
  {
    pid: "fdry06",
    day1: p({ gathering: "alone", finale: "quiet", goals: ["willow_bend", "lily_pond", "picnic", "willow_bend"] }),
    manifests: "keep",
    deliveries: "rest-first",
  },
  {
    pid: "fdry07",
    day1: p({ accept: true, spot: "companion", invite: true }),
    manifests: "give",
    deliveries: "alternate",
    lookAwayMs: 25_000,
  },
  { pid: "fdry08", day1: p({ suggest: true, spot: "group" }), manifests: "middle", deliveries: "keep" },
  {
    pid: "fdry09",
    day1: p({ accept: true, gathering: "alone", spot: "solo", goals: ["music", "railway", "lily_pond"] }),
    manifests: "keep",
    deliveries: "most",
  },
  {
    pid: "fdry10",
    day1: p({ accept: true, suggest: true, spot: "companion", gathering: "group" }),
    manifests: "give",
    deliveries: "near",
  },
];

async function open(page: Page, day: 1 | 2, pid: string, endpoint: string, speed: number) {
  await page.route("**/research.config.json", (route) =>
    route.fulfill({ json: { ...baseConfig, logEndpoint: endpoint, profileEndpoint: endpoint.replace(/\/events$/, "/profile") } }),
  );
  const q = new URLSearchParams({ pid, study: STUDY, day: String(day) });
  if (speed !== 1) q.set("speed", String(speed));
  await page.goto(`http://localhost:${APP_PORT}/?${q.toString()}`);
  await page.getByRole("button", { name: /agree/i }).click();
  await page.getByRole("button", { name: "Begin" }).click();
}

async function runBot(spec: BotSpec, endpoint: string, speed: number): Promise<void> {
  const t0 = Date.now();
  const browser = await chromium.launch();
  try {
    for (const day of [1, 2] as const) await runDay(browser, spec, day, endpoint, speed);
  } finally {
    await browser.close();
  }
  console.log(`  ${spec.pid} done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}

async function runDay(browser: Browser, spec: BotSpec, day: 1 | 2, endpoint: string, speed: number): Promise<void> {
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 640 } });
  const page = await ctx.newPage();
  try {
    await open(page, day, spec.pid, endpoint, speed);
    if (day === 1) {
      await page.getByTestId("ready").click();
      await playDay(page, spec.day1);
    } else {
      await page.getByTestId("disclosure-continue").click();
      await fillManifests(page, spec.manifests);
      if (spec.lookAwayMs) await page.waitForTimeout(spec.lookAwayMs);
      await playDeliveries(page, spec.deliveries);
      await page.getByTestId("finish").click();
    }
    await page
      .getByText(/saved|thank/i)
      .first()
      .waitFor({ timeout: 30_000 });
  } catch (err) {
    const shot = join(tmpdir(), `festival-dryrun-${spec.pid}-day${day}.png`);
    await page.screenshot({ path: shot }).catch(() => {});
    throw new Error(`day ${day}: ${String(err)} (screenshot ${shot})`, { cause: err });
  } finally {
    await page.waitForTimeout(1500); // let the final flush finish
    await ctx.close();
  }
}

/** Runs the bots `parallel` at a time; every bot runs even if another fails. */
async function pool<T>(
  items: readonly T[],
  parallel: number,
  run: (t: T) => Promise<void>,
): Promise<PromiseSettledResult<void>[]> {
  const results: PromiseSettledResult<void>[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const k = next++;
      results[k] = await run(items[k]!).then(
        () => ({ status: "fulfilled", value: undefined }) as const,
        (reason: unknown) => ({ status: "rejected", reason }) as const,
      );
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, items.length) }, worker));
  return results;
}

function python(args: string[]): void {
  const py = spawnSync("python3", args, { encoding: "utf8" });
  process.stderr.write(py.stderr);
  if (py.status !== 0) throw new Error(`python3 ${args[0]} failed`);
}

export async function festivalDryRun(argv: readonly string[] = process.argv.slice(2)): Promise<void> {
  const arg = (name: string, fallback: number) => {
    const i = argv.indexOf(name);
    return i >= 0 ? Number(argv[i + 1]) : fallback;
  };
  const speed = arg("--speed", 4);
  const parallel = arg("--parallel", 3);
  const botCount = arg("--bots", BOTS.length);
  const nameAt = argv.indexOf("--name");
  const name = nameAt >= 0 ? argv[nameAt + 1]! : "festival";
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error("--name must be lower case letters, digits and _");
  if (!(Number.isInteger(botCount) && botCount >= 1 && botCount <= BOTS.length)) {
    throw new Error(`--bots must be a whole number from 1 to ${BOTS.length}`);
  }
  const bots = BOTS.slice(0, botCount);
  if (!(speed >= 1 && speed <= 100)) throw new Error("--speed must be between 1 and 100");
  if (!(Number.isInteger(parallel) && parallel >= 1)) throw new Error("--parallel must be a whole number ≥ 1");
  const dataDir = await mkdtemp(join(tmpdir(), "lantern-festival-dryrun-"));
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
      join(ROOT, "apps", "festival"),
    ),
  ];
  try {
    await waitFor(`http://127.0.0.1:${SERVER_PORT}/health`);
    await waitFor(`http://localhost:${APP_PORT}/`);
    console.log(`festival dry run: ${bots.length} participants × 2 days at ${speed}×, ${parallel} at a time (study "${STUDY}")`);
    const results = await pool(bots, parallel, (b) => runBot(b, endpoint, speed));
    const failed = results.flatMap((r, k) => (r.status === "rejected" ? [`${bots[k]!.pid}: ${String(r.reason)}`] : []));
    if (failed.length) throw new Error(`bots failed:\n${failed.join("\n")}`);

    const until = Date.now() + 20_000;
    let lines: string[] = [];
    for (;;) {
      lines = await serverLines(dataDir, STUDY);
      const ended = lines
        .map((l) => JSON.parse(l) as { type: string; participantId: string })
        .filter((e) => e.type === "session_end")
        .map((e) => e.participantId);
      if (bots.every((b) => ended.filter((x) => x === b.pid).length >= 2)) break;
      if (Date.now() > until) throw new Error("missing session_end events");
      await new Promise((r) => setTimeout(r, 500));
    }
    const events = lines.map((l) => JSON.parse(l) as { sessionId: string; participantId: string; seq: number; wall: string });
    events.sort((a, b) =>
      a.participantId !== b.participantId
        ? a.participantId.localeCompare(b.participantId)
        : a.sessionId !== b.sessionId
          ? a.wall.localeCompare(b.wall) || a.sessionId.localeCompare(b.sessionId)
          : a.seq - b.seq,
    );
    await mkdir(OUT_DIR, { recursive: true });
    const ndjson = join(OUT_DIR, `${name}_dryrun.ndjson`);
    await writeFile(ndjson, events.map((e) => JSON.stringify(e)).join("\n") + "\n");
    console.log(`wrote ${events.length} events to ${ndjson}`);
    const metrics = join(OUT_DIR, `${name}_metrics.csv`);
    const choices = join(OUT_DIR, `${name}_choices.csv`);
    const payouts = join(OUT_DIR, `${name}_payouts.csv`);
    python([join(ROOT, "analysis", "compute_metrics.py"), ndjson, "--module", "festival", "-o", metrics, "--choices", choices]);
    python([join(ROOT, "analysis", "festival_payouts.py"), ndjson, "--seed", "1", "-o", payouts]);
    console.log(`wrote ${metrics}, ${choices} and ${payouts}`);
  } finally {
    for (const c of children) stop(c);
    await rm(dataDir, { recursive: true, force: true });
  }
}
