/**
 * Workshop M8 dry run: 10 scripted Little Workshop sessions against a local game + log server,
 * then the analysis (`npm run dry-run -- --app workshop`). Writes
 *   analysis/sample_data/workshop_dryrun.ndjson   the server's log (sorted by session and seq)
 *   analysis/sample_data/workshop_metrics.csv     compute_metrics.py --module workshop output
 *
 * Bots are seeded (mulberry32) and play like different people: never tidying, tidying after the
 * test, tidying as they go, a bit of both; accepting or declining requests and making the items or
 * not; sanding or not; playing with the train set for a while or not; one with the planning aids
 * on (the research default is off). They pause 1–3 s between actions like a person, and one looks
 * away long enough to log an idle period. The data is synthetic: it tests the pipeline, not the
 * game's psychometrics. All on desktop (the research default).
 */
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "@playwright/test";
import { mulberry32 } from "@little-worlds/measurement";
import { TOOL_IDS, type StationId } from "@little-worlds/schema";
import baseConfig from "../apps/workshop/public/research.config.json" with { type: "json" };
import { projectForStation } from "../apps/workshop/src/projects/projects.ts";
import { ROOT, serverLines, start, stop, waitFor } from "./dry-run-lib.ts";

const APP_PORT = 5178;
const SERVER_PORT = 8791;
const STUDY = "dryrun_workshop";
const OUT_DIR = join(ROOT, "analysis", "sample_data");
const REQUEST_AT: Record<StationId, string> = { 1: "top", 2: "whistle", 3: "yoyo" };

type Tidy = "never" | "after" | "during" | "some";
interface BotSpec {
  pid: string;
  seed: number;
  tidy: Tidy;
  /** Answer to each station's request (stations 1–3). */
  accept: [boolean, boolean, boolean];
  /** Makes the accepted items (each at the station after it was accepted, or at once). */
  make: boolean;
  /** Sanding passes at each station (0: ignores the sanding block). */
  sand: [number, number, number];
  /** Time spent at the train set right after it arrives (0: ignores it). */
  trainMs: number;
  /** Planning aids on; the ridge piece fetched before the walls ("early") or when the roof needs it ("late"). */
  planning?: "early" | "late";
  /** No input for this long after station 2's test (looking away): an idle period. */
  lookAwayMs?: number;
}

const BOTS: BotSpec[] = [
  { pid: "wdry01", seed: 201, tidy: "never", accept: [false, false, false], make: false, sand: [0, 0, 0], trainMs: 0 },
  { pid: "wdry02", seed: 202, tidy: "after", accept: [true, true, true], make: true, sand: [8, 0, 0], trainMs: 0 },
  { pid: "wdry03", seed: 203, tidy: "during", accept: [true, false, true], make: true, sand: [12, 12, 12], trainMs: 20_000 },
  { pid: "wdry04", seed: 204, tidy: "some", accept: [true, true, false], make: false, sand: [0, 0, 0], trainMs: 75_000 },
  {
    pid: "wdry05",
    seed: 205,
    tidy: "after",
    accept: [false, true, false],
    make: true,
    sand: [0, 4, 0],
    trainMs: 0,
    lookAwayMs: 22_000,
  },
  { pid: "wdry06", seed: 206, tidy: "never", accept: [true, true, true], make: false, sand: [0, 0, 0], trainMs: 120_000 },
  {
    pid: "wdry07",
    seed: 207,
    tidy: "during",
    accept: [false, false, true],
    make: true,
    sand: [6, 0, 20],
    trainMs: 0,
    planning: "early",
  },
  {
    pid: "wdry08",
    seed: 208,
    tidy: "some",
    accept: [true, false, false],
    make: true,
    sand: [0, 0, 0],
    trainMs: 8_000,
    planning: "late",
  },
  { pid: "wdry09", seed: 209, tidy: "after", accept: [false, false, false], make: false, sand: [30, 30, 30], trainMs: 0 },
  { pid: "wdry10", seed: 210, tidy: "never", accept: [true, true, true], make: true, sand: [0, 0, 0], trainMs: 40_000 },
];

class Bot {
  private readonly rng: () => number;
  /** Accepted requests whose item is not made yet. */
  private readonly open: string[] = [];
  constructor(
    readonly page: Page,
    readonly spec: BotSpec,
  ) {
    this.rng = mulberry32(spec.seed);
  }

  int(lo: number, hi: number): number {
    return lo + Math.floor(this.rng() * (hi - lo + 1));
  }
  async pause(lo = 900, hi = 2800): Promise<void> {
    await this.page.waitForTimeout(this.int(lo, hi));
  }

  async drag(from: string, to: string, offset: { x?: number; y?: number } = {}): Promise<void> {
    const a = await this.page.locator(from).boundingBox();
    const b = await this.page.locator(to).boundingBox();
    if (!a || !b) throw new Error(`no box for ${from} or ${to}`);
    const m = this.page.mouse;
    await m.move(a.x + a.width / 2, a.y + a.height / 2);
    await m.down();
    await m.move(a.x + a.width / 2 + 8, a.y + a.height / 2 + 8, { steps: 3 });
    await m.move(b.x + b.width / 2 + (offset.x ?? 0), b.y + b.height / 2 + (offset.y ?? 0), { steps: 12 });
    await m.up();
    await this.page.waitForTimeout(150);
  }

  /** Scene percent to page pixels. */
  async at(x: number, y: number): Promise<[number, number]> {
    const s = (await this.page.getByTestId("scene").boundingBox())!;
    return [s.x + (s.width * x) / 100, s.y + (s.height * y) / 100];
  }

  async dragToScene(from: string, x: number, y: number): Promise<void> {
    const a = (await this.page.locator(from).boundingBox())!;
    const m = this.page.mouse;
    await m.move(a.x + a.width / 2, a.y + a.height / 2);
    await m.down();
    await m.move(a.x + a.width / 2 + 8, a.y + a.height / 2 + 8, { steps: 3 });
    await m.move(...(await this.at(x, y)), { steps: 12 });
    await m.up();
    await this.page.waitForTimeout(150);
  }

  async play(): Promise<void> {
    const p = this.page;
    await p.getByRole("button", { name: "I agree, start" }).click();
    await this.pause();
    await p.getByRole("button", { name: "Begin" }).click();
    for (const id of [1, 2, 3] as const) await this.station(id);
    await p.getByTestId("finish").waitFor({ timeout: 30_000 });
    await this.pause(2000, 5000); // watching the festival
    await p.getByTestId("finish").click();
    await p.getByTestId("end").waitFor();
  }

  private async station(id: StationId): Promise<void> {
    const p = this.page;
    const s = this.spec;
    await p.locator(`[data-testid="station"][data-station="${id}"]`).waitFor({ timeout: 15_000 });
    // the request on arrival
    await p.getByTestId("offer").waitFor({ timeout: 5000 });
    await this.pause(1500, 4000); // reading it
    const accept = s.accept[id - 1];
    await p.getByTestId(accept ? "offer-accept" : "offer-decline").click();
    if (accept) this.open.push(REQUEST_AT[id]);
    await this.pause();

    if (s.planning && id === 3) {
      for (const aid of ["checklist", "blueprint"] as const) {
        await p.getByTestId(`aid-open-${aid}`).click();
        await this.pause(2000, 6000);
        await p.getByTestId("aid-close").click();
        await this.pause(600, 1500);
      }
      if (s.planning === "early") await this.dragToScene('[data-testid="ridge"]', 20, 58);
    }

    const project = projectForStation(id);
    for (const step of project.steps) {
      if (step.tin && (await p.getByTestId(`tin-${step.tin}`).getAttribute("aria-pressed")) !== "true") {
        await p.getByTestId(`tin-${step.tin}`).click();
        await this.pause(500, 1500);
      }
      const offset = { x: this.int(-50, 50), y: this.int(40, 70) };
      await this.drag(`[data-testid="tool-${step.tool}"]`, '[data-testid="toy"]', offset);
      if (step.id === "fit_roof" && s.planning === "late") {
        await this.pause(1500, 3000); // the roof waits: the ridge piece is still on its sill
        await this.dragToScene('[data-testid="ridge"]', 22, 58);
        await this.drag(`[data-testid="tool-${step.tool}"]`, '[data-testid="toy"]', offset);
      }
      await this.pause();
      if (step.paint) {
        for (const part of project.paintParts) {
          const color = project.colors[this.int(0, project.colors.length - 1)]!;
          await p.getByTestId(`paint-${part.id}-${color.id}`).click();
          await this.pause(600, 1800);
        }
      } else if (s.tidy === "during") {
        await this.drag(`[data-testid="tool-${step.tool}"]`, '[data-testid="pegboard"]', { y: -60 });
        await this.pause(500, 1200);
      }
      if (id === 2 && step.id === "attach_wheels" && s.trainMs > 0) await this.trainSet(s.trainMs);
    }
    if (s.make && this.open.length > 0 && this.int(0, 2) > 0) await this.makeItems();
    if (s.sand[id - 1]! > 0) await this.sand(s.sand[id - 1]!);
    if (s.tidy === "during") await this.tidyAll();

    await p.getByTestId("test").click();
    await p.getByTestId("next-project").waitFor({ timeout: 15_000 });
    await this.pause();
    if (s.tidy === "after") await this.tidyAll();
    if (s.tidy === "some") await this.tidySome();
    if (s.make && this.open.length > 0) await this.makeItems();
    if (id === 2 && s.lookAwayMs) await p.waitForTimeout(s.lookAwayMs);
    await this.pause();
    await p.getByTestId("next-project").click();
  }

  private async trainSet(ms: number): Promise<void> {
    const p = this.page;
    await this.pause(1000, 2500);
    await p.getByTestId("trainset-open").click();
    await this.pause(800, 1500);
    await p.getByTestId("trainset-drive").click();
    const until = Date.now() + ms;
    while (Date.now() < until) {
      await this.pause(2500, 6000);
      const r = this.rng();
      await p.getByTestId(r < 0.4 ? "trainset-horn" : r < 0.7 ? "trainset-switch" : "trainset-drive").click();
    }
    await p.getByTestId("trainset-exit").click();
    await this.pause();
  }

  private async makeItems(): Promise<void> {
    while (this.open.length > 0) {
      const id = this.open.shift()!;
      for (const tool of ["saw", "hammer"]) {
        await this.drag(`[data-testid="tool-${tool}"]`, `[data-testid="item-${id}"]`);
        await this.pause(700, 1600);
      }
    }
  }

  private async sand(passes: number): Promise<void> {
    const p = this.page;
    const block = (await p.getByTestId("tool-sanding_block").boundingBox())!;
    const toy = (await p.getByTestId("toy").boundingBox())!;
    const m = p.mouse;
    await m.move(block.x + block.width / 2, block.y + block.height / 2);
    await m.down();
    await m.move(block.x + block.width / 2 + 8, block.y + block.height / 2 + 8, { steps: 3 });
    const y = toy.y + toy.height * 0.7;
    const [l, r] = [toy.x + toy.width * 0.25, toy.x + toy.width * 0.75];
    await m.move(l, y, { steps: 10 });
    for (let i = 0; i < passes; i++) await m.move(i % 2 === 0 ? r : l, y, { steps: this.int(5, 9) });
    await m.up();
    await this.pause();
  }

  private async tidyAll(): Promise<void> {
    const p = this.page;
    for (const t of TOOL_IDS) {
      if ((await p.getByTestId(`tool-${t}`).getAttribute("data-at")) !== "hook") {
        await this.drag(`[data-testid="tool-${t}"]`, '[data-testid="pegboard"]', { y: -60 });
        await this.pause(400, 1200);
      }
    }
    for (const tin of ["fasteners", "paint"]) {
      const b = p.getByTestId(`tin-${tin}`);
      if ((await b.getAttribute("aria-pressed")) === "true") {
        await b.click();
        await this.pause(400, 1000);
      }
    }
    // one scrap by hand, then sweep strokes along the bench, then by hand whatever is left
    if ((await p.getByTestId("scrap").count()) > 0) await this.drag('[data-testid="scrap"] >> nth=0', '[data-testid="bin"]');
    for (const [x0, x1, y] of [
      [9, 30, 58],
      [9, 30, 61.5],
      [57, 77, 58.5],
      [57, 77, 62],
    ] as const) {
      const m = p.mouse;
      await m.move(...(await this.at(x0, y)));
      await m.down();
      await m.move(...(await this.at(x1, y)), { steps: 14 });
      await m.up();
      await this.pause(300, 900);
    }
    for (let n = await p.getByTestId("scrap").count(); n > 0; n--) {
      await this.drag('[data-testid="scrap"] >> nth=0', '[data-testid="bin"]');
      await this.pause(300, 800);
    }
  }

  /** Two tools back on the pegboard and one tin closed, nothing else. */
  private async tidySome(): Promise<void> {
    const p = this.page;
    let n = 0;
    for (const t of TOOL_IDS) {
      if (n >= 2) break;
      if ((await p.getByTestId(`tool-${t}`).getAttribute("data-at")) !== "hook") {
        await this.drag(`[data-testid="tool-${t}"]`, '[data-testid="pegboard"]', { y: -60 });
        await this.pause(400, 1200);
        n++;
      }
    }
    const tin = p.getByTestId("tin-paint");
    if ((await tin.getAttribute("aria-pressed")) === "true") await tin.click();
  }
}

async function runBot(browser: Browser, spec: BotSpec, endpoint: string): Promise<void> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const modules = { ...baseConfig.modules, planningAids: !!spec.planning };
  await page.route("**/research.config.json", (route) =>
    route.fulfill({ json: { ...baseConfig, logEndpoint: endpoint, modules } }),
  );
  await page.goto(`http://localhost:${APP_PORT}/?pid=${spec.pid}&study=${STUDY}`);
  const t0 = Date.now();
  try {
    await new Bot(page, spec).play();
    console.log(
      `  ${spec.pid} (tidy ${spec.tidy}${spec.planning ? `, planning ${spec.planning}` : ""}) done in ${((Date.now() - t0) / 1000).toFixed(0)} s`,
    );
  } finally {
    await page.waitForTimeout(1500); // let the final flush finish
    await ctx.close();
  }
}

export async function workshopDryRun(): Promise<void> {
  const dataDir = await mkdtemp(join(tmpdir(), "little-workshop-dryrun-"));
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
      join(ROOT, "apps", "workshop"),
    ),
  ];
  const browser = await chromium.launch();
  try {
    await waitFor(`http://127.0.0.1:${SERVER_PORT}/health`);
    await waitFor(`http://localhost:${APP_PORT}/`);
    console.log(`workshop dry run: ${BOTS.length} sessions (study "${STUDY}")`);
    const results = await Promise.allSettled(BOTS.map((b) => runBot(browser, b, endpoint)));
    const failed = results.flatMap((r, i) => (r.status === "rejected" ? [`${BOTS[i]!.pid}: ${String(r.reason)}`] : []));
    if (failed.length) throw new Error(`bots failed:\n${failed.join("\n")}`);

    const until = Date.now() + 20_000;
    let lines: string[] = [];
    for (;;) {
      lines = await serverLines(dataDir, STUDY);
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
      a.participantId !== b.participantId
        ? a.participantId < b.participantId
          ? -1
          : 1
        : a.sessionId !== b.sessionId
          ? a.sessionId < b.sessionId
            ? -1
            : 1
          : a.seq - b.seq,
    );
    await mkdir(OUT_DIR, { recursive: true });
    const ndjson = join(OUT_DIR, "workshop_dryrun.ndjson");
    await writeFile(ndjson, events.map((e) => JSON.stringify(e)).join("\n") + "\n");
    console.log(`wrote ${events.length} events to ${ndjson}`);
    const csv = join(OUT_DIR, "workshop_metrics.csv");
    const py = spawnSync("python3", [join(ROOT, "analysis", "compute_metrics.py"), ndjson, "--module", "workshop", "-o", csv], {
      encoding: "utf8",
    });
    process.stderr.write(py.stderr);
    if (py.status !== 0) throw new Error("compute_metrics.py failed");
    console.log(`wrote ${csv}`);
  } finally {
    await browser.close();
    for (const c of children) stop(c);
    await rm(dataDir, { recursive: true, force: true });
  }
}
