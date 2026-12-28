/**
 * Wind Traveller K8 dry run: scripted participants against a local game and log server, then the
 * analysis (`npm run dry-run -- --app kite [--speed n] [--parallel n] [--bots n] [--name prefix]
 * [--realtime]`). Writes to analysis/sample_data/ (file names start with `--name`, default "kite"):
 *   kite_dryrun.ndjson   the server's log (sorted by participant, session and seq)
 *   kite_metrics.csv     compute_metrics.py --module kite (one row per participant)
 *   kite_events.csv      one row per participant × weather event (--events)
 *   kite_consent.csv     cursor opt-in vs declined on every other variable (--consent-compare)
 *
 * The accelerated run (default: 10 bots, clocks at 4×, so every row is `time_scaled`) uses the
 * research settings: the version randomized between participants (seeded), the sequences
 * counterbalanced. The bots play like different people: mouse or keyboard, checking the weather
 * card constantly, sometimes or never, with or without cursor consent, answering or skipping the
 * version B check-ins; one pauses, one looks away (an idle period), one stops early.
 * `--realtime` plays the research timing with 4 bots, 2 per version (`?version=` fixes it, since a
 * seeded draw may not give 2 and 2): about 20 minutes each, 2 at a time by default. The data is
 * synthetic: it tests the pipeline, not the game's psychometrics.
 */
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "@playwright/test";
import baseConfig from "../apps/kite/public/research.config.json" with { type: "json" };
import { playTrip, type Policy } from "../apps/kite/e2e/helpers.ts";
import { ROOT, serverLines, start, stop, waitFor } from "./dry-run-lib.ts";

const APP_PORT = 5186;
const SERVER_PORT = 8794;
const OUT_DIR = join(ROOT, "analysis", "sample_data");

interface BotSpec {
  pid: string;
  cursor: boolean;
  policy: Policy;
  /** Fixed version (the real-time run); otherwise the research config's seeded draw. */
  version?: "A" | "B";
}

const smooth = { moveSteps: 12 } as const;
const BOTS: BotSpec[] = [
  {
    pid: "kdry01",
    cursor: true,
    policy: { photos: "immediately", album: true, input: "mouse", checks: "sometimes", pace: 1200, ...smooth, checkin: "answer" },
  },
  {
    pid: "kdry02",
    cursor: true,
    policy: { photos: "late", input: "mouse", checks: "constantly", pace: 1000, ...smooth, checkin: "answer" },
  },
  {
    pid: "kdry03",
    cursor: false,
    policy: { photos: "immediately", input: "keyboard", checks: "never", pace: 1200, checkin: "answer" },
  },
  { pid: "kdry04", cursor: false, policy: { photos: "late", input: "mouse", checks: "never", pace: 800, checkin: "skip" } },
  {
    pid: "kdry05",
    cursor: true,
    policy: {
      photos: "immediately",
      input: "mouse",
      checks: "sometimes",
      pace: 1200,
      ...smooth,
      checkin: "answer",
      pauseOnce: { atStep: 20, ms: 8_000 },
    },
  },
  {
    pid: "kdry06",
    cursor: true,
    policy: { photos: "late", input: "keyboard", checks: "constantly", pace: 1000, checkin: "answer" },
  },
  {
    pid: "kdry07",
    cursor: true,
    policy: {
      photos: "immediately",
      input: "mouse",
      checks: "sometimes",
      pace: 1200,
      ...smooth,
      checkin: "answer",
      idleOnce: { atStep: 15, ms: 50_000 },
    },
  },
  {
    pid: "kdry08",
    cursor: false,
    policy: { photos: "late", input: "mouse", checks: "never", pace: 1200, checkin: "answer", stopAtStep: 60 },
  },
  {
    pid: "kdry09",
    cursor: true,
    policy: { photos: "late", album: true, input: "mouse", checks: "constantly", pace: 1500, ...smooth, checkin: "answer" },
  },
  {
    pid: "kdry10",
    cursor: false,
    policy: { photos: "immediately", input: "keyboard", checks: "sometimes", pace: 1500, checkin: "skip" },
  },
];

/** Real time: 2 bots per version, one of each with cursor consent; people-like pace. */
const REALTIME_BOTS: BotSpec[] = [
  {
    pid: "krt01",
    version: "A",
    cursor: true,
    policy: { photos: "immediately", album: true, input: "mouse", checks: "sometimes", pace: 2500, ...smooth },
  },
  { pid: "krt02", version: "A", cursor: false, policy: { photos: "late", input: "keyboard", checks: "never", pace: 2500 } },
  {
    pid: "krt03",
    version: "B",
    cursor: true,
    policy: { photos: "immediately", input: "mouse", checks: "constantly", pace: 2500, ...smooth, checkin: "answer" },
  },
  {
    pid: "krt04",
    version: "B",
    cursor: false,
    policy: { photos: "late", input: "mouse", checks: "sometimes", pace: 2500, checkin: "skip" },
  },
];

async function runBot(spec: BotSpec, study: string, endpoint: string, speed: number): Promise<void> {
  const t0 = Date.now();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  try {
    await page.route("**/research.config.json", (route) =>
      route.fulfill({ json: { ...baseConfig, version: "randomized", sequencePolicy: "counterbalanced", logEndpoint: endpoint } }),
    );
    const q = new URLSearchParams({ pid: spec.pid, study });
    if (speed !== 1) q.set("speed", String(speed));
    if (spec.version) q.set("version", spec.version);
    await page.goto(`http://localhost:${APP_PORT}/?${q.toString()}`);
    if (spec.cursor) await page.getByTestId("consent-optional").click();
    await page.getByRole("button", { name: "I agree, start" }).click();
    await page.getByRole("button", { name: "Begin" }).click();
    await page.getByTestId("design").waitFor();
    await page.getByTestId("ready").click();
    const seen = await playTrip(page, spec.policy);
    if (!seen.stopped) await finalCheckin(page, spec.policy);
    await page.getByTestId("end").and(page.locator('[data-state="saved"]')).waitFor({ timeout: 30_000 });
  } catch (err) {
    const shot = join(tmpdir(), `kite-dryrun-${spec.pid}.png`);
    await page.screenshot({ path: shot }).catch(() => {});
    throw new Error(`${String(err)} (screenshot ${shot})`, { cause: err });
  } finally {
    await page.waitForTimeout(1500); // let the final flush finish
    await browser.close();
  }
  console.log(`  ${spec.pid} done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}

/** Version B ends with a check-in after the postcard; version A goes straight to the end. */
async function finalCheckin(page: Page, p: Policy): Promise<void> {
  const until = Date.now() + 15_000;
  while (Date.now() < until) {
    if (await page.getByTestId("end").isVisible()) return;
    if (await page.getByTestId("checkin").isVisible()) {
      if (p.checkin === "answer") {
        await page.getByTestId("worry-1").check({ force: true });
        await page.getByTestId("irritation-1").check({ force: true });
        await page.getByTestId("checkin-continue").click();
      } else await page.getByTestId("checkin-skip").click();
      return;
    }
    await page.waitForTimeout(200);
  }
}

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

export async function kiteDryRun(argv: readonly string[] = process.argv.slice(2)): Promise<void> {
  const realtime = argv.includes("--realtime");
  const arg = (name: string, fallback: number) => {
    const i = argv.indexOf(name);
    return i >= 0 ? Number(argv[i + 1]) : fallback;
  };
  const all = realtime ? REALTIME_BOTS : BOTS;
  const speed = arg("--speed", realtime ? 1 : 4);
  const parallel = arg("--parallel", realtime ? 2 : 3);
  const botCount = arg("--bots", all.length);
  const nameAt = argv.indexOf("--name");
  const name = nameAt >= 0 ? argv[nameAt + 1]! : realtime ? "kite_realtime" : "kite";
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error("--name must be lower case letters, digits and _");
  if (!(Number.isInteger(botCount) && botCount >= 1 && botCount <= all.length)) {
    throw new Error(`--bots must be a whole number from 1 to ${all.length}`);
  }
  if (!(speed >= 1 && speed <= 100)) throw new Error("--speed must be between 1 and 100");
  if (!(Number.isInteger(parallel) && parallel >= 1)) throw new Error("--parallel must be a whole number ≥ 1");
  const bots = all.slice(0, botCount);
  const study = `dryrun_${name}`;
  const dataDir = await mkdtemp(join(tmpdir(), "wind-traveller-dryrun-"));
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
      join(ROOT, "apps", "kite"),
    ),
  ];
  try {
    await waitFor(`http://127.0.0.1:${SERVER_PORT}/health`);
    await waitFor(`http://localhost:${APP_PORT}/`);
    console.log(`kite dry run: ${bots.length} participants at ${speed}×, ${parallel} at a time (study "${study}")`);
    const results = await pool(bots, parallel, (b) => runBot(b, study, endpoint, speed));
    const failed = results.flatMap((r, k) => (r.status === "rejected" ? [`${bots[k]!.pid}: ${String(r.reason)}`] : []));
    if (failed.length) throw new Error(`bots failed:\n${failed.join("\n")}`);

    const until = Date.now() + 20_000;
    let lines: string[] = [];
    for (;;) {
      lines = await serverLines(dataDir, study);
      const ended = new Set(
        lines
          .map((l) => JSON.parse(l) as { type: string; participantId: string })
          .filter((e) => e.type === "session_end")
          .map((e) => e.participantId),
      );
      if (bots.every((b) => ended.has(b.pid))) break;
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
    const out = (f: string) => join(OUT_DIR, `${name}_${f}.csv`);
    python([
      join(ROOT, "analysis", "compute_metrics.py"),
      ndjson,
      "--module",
      "kite",
      "-o",
      out("metrics"),
      "--events",
      out("events"),
      "--consent-compare",
      out("consent"),
    ]);
    console.log(`wrote ${out("metrics")}, ${out("events")} and ${out("consent")}`);
  } finally {
    for (const c of children) stop(c);
    await rm(dataDir, { recursive: true, force: true });
  }
}
