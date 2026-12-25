/**
 * First Shift T7 dry run: scripted participants against a local game and log server, then the
 * analysis (`npm run dry-run -- --app taxi [--speed n] [--parallel n] [--bots n] [--shots dir]
 * [--realtime]`). Writes to analysis/sample_data/:
 *   taxi_dryrun.ndjson   the server's log (sorted by participant, session and seq)
 *   taxi_metrics.csv     compute_metrics.py --module taxi (one row per participant)
 *   taxi_choices.csv     one row per measured choice (--choices)
 * and checks that the debug summary on the page and compute_metrics.py agree on every facet.
 *
 * The accelerated run (default: 6 bots at 12×, so every row is `time_scaled`) and the real-time
 * run (`--realtime`: 2 bots, about 15 minutes, files named taxi_realtime_*) use debug=1 for the
 * robot driver, which holds the arrow keys. The data is synthetic: it tests the pipeline, not the
 * game's psychometrics.
 */
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import baseConfig from "../apps/taxi/public/research.config.json" with { type: "json" };
import { playShift, startShift, type Policy } from "../apps/taxi/e2e/helpers.ts";
import { ROOT, serverLines, start, stop, waitFor } from "./dry-run-lib.ts";

const APP_PORT = 5189;
const SERVER_PORT = 8796;
const OUT_DIR = join(ROOT, "analysis", "sample_data");

interface BotSpec {
  pid: string;
  policy: Policy;
  mute?: boolean;
}

const BOTS: BotSpec[] = [
  { pid: "tdry01", policy: { open: false, boxes: "put_down" } },
  { pid: "tdry02", policy: { open: true, radio: [[1, "3"]] } },
  {
    pid: "tdry03",
    policy: {
      open: (n) => n % 2 === 0,
      radio: [
        [1, "4"],
        [4, "2"],
        [7, "6"],
      ],
      keyboard: true,
    },
  },
  {
    pid: "tdry04",
    policy: {
      open: (n) => n > 4,
      radio: [
        [2, "5"],
        [6, "1"],
      ],
      boxes: "wait",
    },
  },
  { pid: "tdry05", policy: { open: (n) => n % 3 !== 0, radio: [[3, "7"]] } },
  { pid: "tdry06", policy: { open: (n) => n === 2 }, mute: true },
];
const REALTIME_BOTS: BotSpec[] = [
  { pid: "trt01", policy: { open: false, think: 2_500, boxes: "put_down" } },
  { pid: "trt02", policy: { open: true, think: 2_500, radio: [[1, "3"]] } },
];

const FACETS = { artistic: "Artistic", adventurousness: "Adv", intellect: "Intellect", imagination: "Imagination" } as const;
type PageSummary = Record<keyof typeof FACETS | "radio_complex_share", string | null>;

async function runBot(spec: BotSpec, study: string, endpoint: string, speed: number, shots: string | null): Promise<PageSummary> {
  const t0 = Date.now();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let shot = 0;
  const snap = async (name: string) => {
    if (shots) await page.screenshot({ path: join(shots, `${spec.pid}_${String(shot++).padStart(2, "0")}_${name}.png`) });
  };
  try {
    await page.route("**/research.config.json", (route) => route.fulfill({ json: { ...baseConfig, logEndpoint: endpoint } }));
    const q = new URLSearchParams({ pid: spec.pid, study, debug: "1" });
    if (speed !== 1) q.set("speed", String(speed));
    await page.goto(`http://localhost:${APP_PORT}/?${q.toString()}`);
    await startShift(page, spec.policy);
    if (spec.mute) await page.getByTestId("sound-toggle").click();
    await playShift(page, { ...spec.policy, onScreen: snap });
    await page.getByTestId("end").and(page.locator('[data-state="saved"]')).waitFor({ timeout: 30_000 });
    const out = {} as PageSummary;
    for (const [key, id] of Object.entries(FACETS) as [keyof typeof FACETS, string][])
      out[key] = await page.getByTestId(`facet-${id}`).getAttribute("data-mean");
    out.radio_complex_share = await page.getByTestId("radio-complex").getAttribute("data-share");
    if (shots) await page.screenshot({ path: join(shots, `${spec.pid}_end.png`), fullPage: true });
    if (errors.length) throw new Error(`page errors: ${errors.join("; ")}`);
    console.log(`  ${spec.pid} done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    return out;
  } catch (err) {
    const path = join(tmpdir(), `taxi-dryrun-${spec.pid}.png`);
    await page.screenshot({ path }).catch(() => {});
    throw new Error(`${spec.pid}: ${String(err)} (screenshot ${path})`, { cause: err });
  } finally {
    await page.waitForTimeout(1500); // let the final flush finish
    await browser.close();
  }
}

function python(args: string[]): string {
  const py = spawnSync("python3", args, { encoding: "utf8" });
  process.stderr.write(py.stderr);
  if (py.status !== 0) throw new Error(`python3 ${args[0]} failed`);
  return py.stdout;
}

export async function taxiDryRun(argv: readonly string[] = process.argv.slice(2)): Promise<void> {
  const realtime = argv.includes("--realtime");
  const arg = (name: string, fallback: number) => {
    const i = argv.indexOf(name);
    return i >= 0 ? Number(argv[i + 1]) : fallback;
  };
  const all = realtime ? REALTIME_BOTS : BOTS;
  const speed = arg("--speed", realtime ? 1 : 12);
  const parallel = arg("--parallel", realtime ? 2 : 3);
  const count = arg("--bots", all.length);
  if (!(speed >= 1 && speed <= 100)) throw new Error("--speed must be between 1 and 100");
  if (!(Number.isInteger(parallel) && parallel >= 1)) throw new Error("--parallel must be a whole number ≥ 1");
  if (!(Number.isInteger(count) && count >= 1 && count <= all.length)) throw new Error(`--bots must be 1 to ${all.length}`);
  const at = argv.indexOf("--shots");
  const shots = at >= 0 ? argv[at + 1]! : null;
  if (shots) await mkdir(shots, { recursive: true });
  const bots = all.slice(0, count);
  const name = realtime ? "taxi_realtime" : "taxi";
  const study = `dryrun_${name}`;
  const dataDir = await mkdtemp(join(tmpdir(), "first-shift-dryrun-"));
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
      join(ROOT, "apps", "taxi"),
    ),
  ];
  try {
    await waitFor(`http://127.0.0.1:${SERVER_PORT}/health`);
    await waitFor(`http://localhost:${APP_PORT}/`);
    console.log(`taxi dry run: ${bots.length} participants at ${speed}×, ${parallel} at a time (study "${study}")`);
    const pages = new Map<string, PageSummary>();
    const queue = [...bots];
    const failed: string[] = [];
    const worker = async () => {
      for (let b = queue.shift(); b; b = queue.shift())
        try {
          pages.set(b.pid, await runBot(b, study, endpoint, speed, shots));
        } catch (err) {
          failed.push(String(err));
        }
    };
    await Promise.all(Array.from({ length: Math.min(parallel, bots.length) }, worker));
    if (failed.length) throw new Error(`bots failed:\n${failed.join("\n")}`);

    const parsed = (await serverLines(dataDir, study)).map((line) => ({
      line,
      e: JSON.parse(line) as { participantId: string; sessionId: string; seq: number; type: string },
    }));
    const ended = new Set(parsed.filter((x) => x.e.type === "session_end").map((x) => x.e.participantId));
    if (!bots.every((b) => ended.has(b.pid))) throw new Error("missing session_end events");
    parsed.sort(
      (a, b) =>
        a.e.participantId.localeCompare(b.e.participantId) || a.e.sessionId.localeCompare(b.e.sessionId) || a.e.seq - b.e.seq,
    );
    await mkdir(OUT_DIR, { recursive: true });
    const file = (suffix: string) => join(OUT_DIR, `${name}_${suffix}`);
    await writeFile(file("dryrun.ndjson"), parsed.map((x) => x.line).join("\n") + "\n");
    const metrics = join(ROOT, "analysis", "compute_metrics.py");
    python([metrics, file("dryrun.ndjson"), "--module", "taxi", "-o", file("metrics.csv"), "--choices", file("choices.csv")]);

    // the page's debug summary against the analysis
    const rows = JSON.parse(
      python(["-c", "import sys,pandas as pd; print(pd.read_csv(sys.argv[1]).to_json(orient='records'))", file("metrics.csv")]),
    ) as Record<string, number | string | null>[];
    for (const row of rows) {
      const page = pages.get(row.participant_id as string)!;
      const pairs = (Object.keys(page) as (keyof PageSummary)[]).map(
        (k) => [k, page[k], row[k === "radio_complex_share" ? k : `${k}_mean`]] as const,
      );
      for (const [k, onPage, computed] of pairs) {
        const same = computed == null ? !onPage : !!onPage && Math.abs(Number(onPage) - Number(computed)) < 0.01;
        if (!same) throw new Error(`${row.participant_id}: ${k} is ${onPage} on the page and ${computed} in the analysis`);
      }
      if (row.earnings_total !== 120) throw new Error(`${row.participant_id}: earnings ${row.earnings_total}`);
      const show = [
        "artistic_mean",
        "adventurousness_mean",
        "intellect_mean",
        "radio_complex_share",
        "fare_ms_mean",
        "wall_bounces_n",
        "total_ms",
        "quality_flags",
      ];
      console.log(`  ${row.participant_id}: ${show.map((k) => `${k} ${row[k]}`).join(", ")}`);
    }
    console.log(`the page and the analysis agree for ${rows.length} participants; wrote ${name}_*.{ndjson,csv}`);
  } finally {
    children.forEach(stop);
    await rm(dataDir, { recursive: true, force: true });
  }
}
