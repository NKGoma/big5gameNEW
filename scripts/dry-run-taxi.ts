/**
 * First Shift T7 dry run: scripted participants against a local game and log server, then the
 * analysis (`npm run dry-run -- --app taxi [--speed n] [--parallel n] [--bots n] [--shots dir]
 * [--realtime]`). Writes to analysis/sample_data/:
 *   taxi_dryrun.ndjson   the server's log (sorted by participant, session and seq)
 *   taxi_metrics.csv     compute_metrics.py --module taxi (one row per participant)
 *   taxi_choices.csv     one row per measured choice (--choices)
 *   taxi_robin_events.csv  one row per event of Robin's, with the situation at that moment (--events)
 *   taxi_payouts.csv     taxi_payouts.py: tokens, tip pool and recipients
 *   taxi_cfa/            first_shift_cfa.R (where R and lavaan are installed)
 * and checks that the debug summary on the page and compute_metrics.py agree on all five traits.
 *
 * The accelerated run (default: 8 bots at 12×, so every row is `time_scaled`) and the real-time
 * run (`--realtime`: 3 bots, about 30 minutes, files named taxi_realtime_*) use debug=1 for the
 * robot driver, which holds the arrow keys. The data is synthetic: it tests the pipeline, not the
 * game's psychometrics.
 */
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import baseConfig from "../apps/taxi/public/research.config.json" with { type: "json" };
import { ROBIN_BOTS, playShift, startShift, type Policy, type RobinPolicy } from "../apps/taxi/e2e/helpers.ts";
import { ROOT, serverLines, start, stop, waitFor } from "./dry-run-lib.ts";

const APP_PORT = 5189;
const SERVER_PORT = 8796;
const OUT_DIR = join(ROOT, "analysis", "sample_data");

interface BotSpec {
  pid: string;
  policy: Policy;
  mute?: boolean;
}

/** Even fares and breaks, the later ones, two of three: robots that are neither one nor the other. */
const even = (n: number) => n % 2 === 0;
const later = (n: number) => n > 5;
const mostly = (n: number) => n % 3 !== 0;
/** Some of both: Robin asks about larger bills, the answers are looked at first, and break 3 takes a step back. */
const HALFWAY: RobinPolicy = {
  settings: { payments: "up_to_10", messages: "work", reports: "breaks", undo: "next_stop", noAnswer: "decide" },
  again: { payments: "up_to_2", messages: "never", reports: "every", undo: "next_stop", noAnswer: "wait" },
  answer: "draft",
  checks: true,
  keep: true,
  at20: false,
};
const BOTS: BotSpec[] = [
  { pid: "tdry01", policy: { open: false, boxes: "put_down", robin: ROBIN_BOTS.myself } },
  {
    pid: "tdry02",
    policy: {
      open: true,
      traits: { conscientious: true, social: true, kind: true, worried: true },
      radio: [[1, "3"]],
      robin: ROBIN_BOTS.delegates,
    },
  },
  {
    pid: "tdry03",
    policy: {
      open: even,
      traits: { conscientious: later, social: even, kind: mostly },
      radio: [
        [1, "4"],
        [4, "2"],
        [7, "6"],
      ],
      keyboard: true,
      robin: ROBIN_BOTS.checks,
    },
  },
  {
    pid: "tdry04",
    policy: {
      open: later,
      traits: { conscientious: mostly, social: later, kind: even, worried: even },
      radio: [
        [2, "5"],
        [6, "1"],
      ],
      boxes: "wait",
      robin: ROBIN_BOTS.silent,
    },
  },
  {
    pid: "tdry05",
    policy: { open: mostly, traits: { conscientious: even, social: mostly, worried: true }, radio: [[3, "7"]], robin: HALFWAY },
  },
  {
    pid: "tdry06",
    policy: {
      open: (n) => n === 2,
      traits: { social: true, kind: later },
      robin: { ...ROBIN_BOTS.delegates, checks: true, keep: false },
    },
    mute: true,
  },
  {
    pid: "tdry07",
    policy: { open: later, traits: { conscientious: true, kind: true }, robin: { ...ROBIN_BOTS.myself, keep: true, at20: true } },
  },
  {
    pid: "tdry08",
    policy: {
      open: even,
      traits: { conscientious: later, social: even, kind: even, worried: later },
      robin: { ...HALFWAY, answer: "go" },
    },
  },
];
const REALTIME_BOTS: BotSpec[] = [
  { pid: "trt01", policy: { open: false, think: 2_500, boxes: "put_down", robin: ROBIN_BOTS.delegates } },
  {
    pid: "trt02",
    policy: {
      open: true,
      traits: { conscientious: true, social: true, kind: true, worried: true },
      think: 2_500,
      read: 15_000, // sixty words, unhurried
      radio: [[1, "3"]],
      robin: { ...ROBIN_BOTS.checks, again: { ...ROBIN_BOTS.checks.settings, reports: "breaks" } },
    },
  }, // the longest way through: everything there is to do, and all of Robin's tasks by hand
  {
    pid: "trt03",
    policy: {
      open: true,
      traits: { conscientious: true, social: true, kind: true, worried: true },
      think: 2_500,
      read: 15_000, // sixty words, unhurried
      robin: ROBIN_BOTS.myself,
    },
  },
];

/** What the debug summary shows: data-testid, attribute, and the column of the participant table it must agree with. */
const SHOWN = [
  ["facet-Artistic", "mean", "artistic_mean"],
  ["facet-Adv", "mean", "adventurousness_mean"],
  ["facet-Intellect", "mean", "intellect_mean"],
  ["radio-complex", "share", "radio_complex_share"],
  ["facet-SelfDiscipline", "mean", "self_discipline_mean"],
  ["facet-Orderliness", "mean", "orderliness_mean"],
  ["facet-Dutifulness", "mean", "dutifulness_mean"],
  ["facet-Deliberation", "mean", "deliberation_mean"],
  ["facet-Rules", "mean", "traffic_rules_mean"],
  ["facet-SharedRide", "mean", "shared_ride_mean"],
  ["facet-Seat", "mean", "diner_seat_mean"],
  ["facet-Channel", "mean", "channel_replies_mean"],
  ["channel-share", "share", "channel_share"],
  ["facet-SmallTalk", "mean", "small_talk_mean"],
  ["facet-Harbor", "mean", "harbor_mean"],
  ["facet-Stranded", "mean", "stranded_mean"],
  ["facet-Short", "mean", "short_of_money_mean"],
  ["facet-Voucher", "mean", "voucher_mean"],
  ["facet-CutOff", "mean", "cut_off_mean"],
  ["svo-angle", "share", "svo_angle"],
  ["map-checking", "share", "map_checking"],
  // Robin, beside the traits
  ["robin-questions", "share", "robin_question_n"],
  ["robin-done", "share", "robin_done_n"],
  ["robin-go-n", "share", "robin_answer_go_n"],
  ["robin-draft-n", "share", "robin_answer_draft_n"],
  ["robin-self-n", "share", "robin_answer_self_n"],
  ["robin-none-n", "share", "robin_answer_none_n"],
  ["robin-undone", "share", "robin_undo_n"],
  ["robin-rejected", "share", "robin_draft_reject_n"],
  ["robin-details-n", "share", "robin_detail_opens_n"],
  ["robin-kept", "share", "robin_keep"],
  ["robin-at20", "share", "robin_wtp_20"],
] as const;
type PageSummary = Record<string, string | null>;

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
    const out: PageSummary = {};
    for (const [id, kind, column] of SHOWN) out[column] = await page.getByTestId(id).getAttribute(`data-${kind}`);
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

/** analysis/r/first_shift_cfa.R, where R and lavaan are installed. */
function models(metrics: string, choices: string, out: string): void {
  if (spawnSync("Rscript", ["-e", "library(lavaan)"], { encoding: "utf8" }).status !== 0)
    return console.log("  R with lavaan is not installed: the models were not run");
  const r = spawnSync("Rscript", [join(ROOT, "analysis", "r", "first_shift_cfa.R"), metrics, choices, out], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`first_shift_cfa.R failed:\n${r.stderr}`);
}

export async function taxiDryRun(argv: readonly string[] = process.argv.slice(2)): Promise<void> {
  const realtime = argv.includes("--realtime");
  const arg = (name: string, fallback: number) => {
    const i = argv.indexOf(name);
    return i >= 0 ? Number(argv[i + 1]) : fallback;
  };
  const all = realtime ? REALTIME_BOTS : BOTS;
  const speed = arg("--speed", realtime ? 1 : 12);
  const parallel = arg("--parallel", 3);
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
    python([
      metrics,
      file("dryrun.ndjson"),
      "--module",
      "taxi",
      "-o",
      file("metrics.csv"),
      "--choices",
      file("choices.csv"),
      "--events",
      file("robin_events.csv"),
      "--delegation-halves",
    ]);

    // the page's debug summary against the analysis
    const rows = JSON.parse(
      python(["-c", "import sys,pandas as pd; print(pd.read_csv(sys.argv[1]).to_json(orient='records'))", file("metrics.csv")]),
    ) as Record<string, number | string | null>[];
    for (const row of rows) {
      const page = pages.get(row.participant_id as string)!;
      for (const [, , k] of SHOWN) {
        const [onPage, computed] = [page[k], row[k]];
        const same = computed == null ? !onPage : !!onPage && Math.abs(Number(onPage) - Number(computed)) < 0.01;
        if (!same) throw new Error(`${row.participant_id}: ${k} is ${onPage} on the page and ${computed} in the analysis`);
      }
      // ten fares, the bonus pickups and the voucher, minus what was given away and the driver's bills
      const bills = Number(row.tokens_paid_robin) + Number(row.tokens_paid_by_hand);
      if (Number(row.tokens_total) + Number(row.tokens_forgone) + bills !== 234)
        throw new Error(`${row.participant_id}: tokens ${row.tokens_total}, given away ${row.tokens_forgone}, bills ${bills}`);
      // the bills are owed however they were handled; only the garage's two tokens too many can be saved
      if (bills !== (row.robin_caught_garage ? 34 : 36)) throw new Error(`${row.participant_id}: bills ${bills}`);
      if (row.robin_near_message_n !== 0)
        throw new Error(`${row.participant_id}: ${row.robin_near_message_n} of Robin's moments within 20 s of a message`);
      if (row.robin_near_fuel_n !== 0)
        throw new Error(`${row.participant_id}: ${row.robin_near_fuel_n} of Robin's moments within 10 s of a fuel station`);
      if (row.robin_before_office_n !== 0)
        throw new Error(
          `${row.participant_id}: ${row.robin_before_office_n} of Robin's moments before the turn-off to the office`,
        );
      const show = [
        "adventurousness_mean",
        "self_discipline_mean",
        "deliberation_mean",
        "channel_share",
        "svo_angle",
        "map_checking",
        "setback_presses_per_s",
        "tokens_with_pool",
        "robin_script",
        "robin_question_n",
        "robin_mistakes_caught_n",
        "robin_gap_n",
        "robin_busy_traffic_mean",
        "robin_calm_traffic_mean",
        "robin_aboard_events_n",
        "fare_ms_mean",
        "total_ms",
        "quality_flags",
      ];
      console.log(`  ${row.participant_id}: ${show.map((k) => `${k} ${row[k]}`).join(", ")}`);
    }
    // the payouts, and the models (with so few robots they only show that the script runs)
    const payouts = join(ROOT, "analysis", "taxi_payouts.py");
    python([payouts, file("dryrun.ndjson"), "--seed", "2027", "--rate", String(baseConfig.tokenEuro), "-o", file("payouts.csv")]);
    if (!realtime) models(file("metrics.csv"), file("choices.csv"), join(OUT_DIR, "taxi_cfa"));
    console.log(`the page and the analysis agree for ${rows.length} participants; wrote ${name}_*.{ndjson,csv}`);
  } finally {
    children.forEach(stop);
    await rm(dataDir, { recursive: true, force: true });
  }
}
