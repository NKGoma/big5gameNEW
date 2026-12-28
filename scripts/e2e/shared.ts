/**
 * Shared Playwright setup for every app's e2e folder (apps/<app>/e2e): ports, the log server,
 * and helpers that read what the server stored.
 */
import { readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, devices, type Page, type PlaywrightTestConfig, type TestInfo } from "@playwright/test";
import { GameEventSchema, type AnyGameEvent } from "@little-worlds/schema";

export const APPS = ["museum", "workshop", "festival", "kite", "taxi"] as const;
export type AppName = (typeof APPS)[number];

export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Each app's e2e run gets its own dev-server port, log-server port and data folder. */
export const E2E_PORTS: Record<AppName, { app: number; server: number }> = {
  museum: { app: 5174, server: 8788 },
  workshop: { app: 5176, server: 8789 },
  festival: { app: 5178, server: 8790 },
  kite: { app: 5184, server: 8793 },
  taxi: { app: 5188, server: 8795 },
};

export function e2eEnv(app: AppName) {
  const ports = E2E_PORTS[app];
  return {
    appPort: ports.app,
    serverPort: ports.server,
    dataDir: process.env.E2E_DATA_DIR ?? join(tmpdir(), `little-worlds-e2e-${app}`),
    endpoint: `http://127.0.0.1:${ports.server}/events`,
  };
}

/**
 * Playwright config for one app: its dev server and a log server writing to a temporary folder.
 * `ciWorkers`: the number of workers on CI (the apps that render with WebGL get one: a CI runner
 * has no GPU, and pages rendering side by side starve each other); local runs keep the default.
 * `ciSlowdown`: on CI, the default test and assertion timeouts are this many times longer (the
 * WebGL apps: every query and click waits for a renderer drawing a few frames per second).
 */
export function playwrightConfig(
  app: AppName,
  projects: PlaywrightTestConfig["projects"],
  opts: { ciWorkers?: number; ciSlowdown?: number } = {},
): PlaywrightTestConfig {
  const env = e2eEnv(app);
  const slow = process.env.CI ? (opts.ciSlowdown ?? 1) : 1;
  return {
    testDir: "./e2e",
    timeout: 90_000 * slow,
    expect: { timeout: 5_000 * slow },
    fullyParallel: true,
    ...(process.env.CI && opts.ciWorkers ? { workers: opts.ciWorkers } : {}),
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI ? "github" : "list",
    outputDir: join(REPO_ROOT, "test-results", app),
    use: { baseURL: `http://localhost:${env.appPort}`, trace: "off" },
    projects,
    webServer: [
      {
        command: `npm run dev -w @little-worlds/${app} -- --port ${env.appPort} --strictPort`,
        cwd: REPO_ROOT,
        url: `http://localhost:${env.appPort}`,
        reuseExistingServer: !process.env.CI,
        stdout: "ignore",
      },
      {
        command: `npx tsx server/src/main.ts`,
        cwd: REPO_ROOT,
        url: `http://127.0.0.1:${env.serverPort}/health`,
        reuseExistingServer: !process.env.CI,
        env: {
          PORT: String(env.serverPort),
          DATA_DIR: env.dataDir,
          ALLOWED_ORIGINS: `http://localhost:${env.appPort}`,
          RATE_LIMIT_PER_MIN: "100000",
        },
        stdout: "ignore",
      },
    ],
  };
}

/**
 * CI-only speed-up for the kite's full-session e2e tests. GitHub's runners render the WebGL scene
 * in software at a few frames per second, and a kite session's real duration is mostly game time, so
 * on CI (`CI` set) those tests run the game clock `E2E_SPEEDUP` times faster (default 2 on CI, 1
 * elsewhere; `E2E_SPEEDUP=1` turns it off on CI). The festival does not use it: its activities and
 * boat trips are real time at any clock speed, so a faster phase clock only left them less time.
 * Only the `?speed=` of those e2e tests changes: local e2e runs, the dry runs (accelerated or real
 * time) and the research builds never do.
 */
export const E2E_SPEEDUP = (() => {
  const raw = process.env.E2E_SPEEDUP ?? (process.env.CI ? "2" : "1");
  const n = Number(raw);
  if (!(n >= 1)) throw new Error(`E2E_SPEEDUP must be a number ≥ 1 (got "${raw}")`);
  return n;
})();

/** A full-session test's clock speed: the local speed, times the CI speed-up (the apps accept ≤ 100). */
export const sessionSpeed = (local: number): number => Math.min(100, local * E2E_SPEEDUP);

/**
 * A test's own timeout, `factor` times longer on CI (default 2): the WebGL apps' tests, whose
 * queries and clicks wait for a renderer drawing a few frames per second there, and the festival's
 * real-time parts (activities and boat trips, never sped up), which a faster clock cannot shorten.
 */
export const ciTimeout = (ms: number, factor = 2): number => (process.env.CI ? ms * factor : ms);

/**
 * Two sessions of one test: side by side locally, one after the other on CI, where two pages
 * rendering WebGL in software at once starve each other (a few frames per second each).
 */
export async function sideBySide<A, B>(a: () => Promise<A>, b: () => Promise<B>): Promise<[A, B]> {
  if (!process.env.CI) return Promise.all([a(), b()]);
  const first = await a();
  return [first, await b()];
}

/** What `readPage` reads: each key names one answer. */
export interface PageQuery {
  /** Whether the first match of a selector is visible (Playwright's notion: a box, not hidden). */
  shown?: Record<string, string>;
  /** An attribute of the only match of a selector ([selector, attribute]); null if none or several. */
  attr?: Record<string, readonly [string, string]>;
  /** Attributes of every match of a selector, in document order ([selector, attributes]). */
  each?: Record<string, readonly [string, readonly string[]]>;
}

export interface PageRead {
  shown: Record<string, boolean>;
  attr: Record<string, string | null>;
  each: Record<string, Record<string, string | null>[]>;
}

/**
 * Reads everything a bot looks at in one round trip. On a runner that renders WebGL in software
 * at a few frames per second, every separate query waits for the busy renderer, and a dialog can
 * close between two of them. Plain loops only: tsx (the dry runs) wraps named functions in a
 * `__name` helper that does not exist in the page.
 */
export function readPage(page: Page, query: PageQuery): Promise<PageRead> {
  return page.locator("body").evaluate((body, q) => {
    // the document through the element: the e2e folders compile without the DOM library
    const doc = body.ownerDocument;
    const out: PageRead = { shown: {}, attr: {}, each: {} };
    for (const [key, selector] of Object.entries(q.shown ?? {})) {
      const e = doc.querySelector(selector);
      const box = e?.getBoundingClientRect();
      out.shown[key] =
        !!e && !!box && box.width > 0 && box.height > 0 && doc.defaultView?.getComputedStyle(e).visibility !== "hidden";
    }
    for (const [key, [selector, name]] of Object.entries(q.attr ?? {})) {
      const all = doc.querySelectorAll(selector);
      out.attr[key] = all.length === 1 ? all[0]!.getAttribute(name) : null;
    }
    for (const [key, [selector, names]] of Object.entries(q.each ?? {})) {
      const rows: Record<string, string | null>[] = [];
      for (const e of doc.querySelectorAll(selector)) {
        const row: Record<string, string | null> = {};
        for (const name of names) row[name] = e.getAttribute(name);
        rows.push(row);
      }
      out.each[key] = rows;
    }
    return out;
  }, query);
}

/** `[data-testid="id"]`. */
export const testId = (id: string) => `[data-testid="${id}"]`;

export const DESKTOP = { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } };
export const MOBILE = { name: "mobile", use: { ...devices["Pixel 7"] } };

export function uniqueStudy(testInfo: TestInfo): string {
  const slug = testInfo.title.replace(/[^A-Za-z0-9]+/g, "_").slice(0, 30);
  return `e2e_${testInfo.project.name}_${slug}_${Date.now().toString(36)}`;
}

export async function serverEvents(dataDir: string, study: string): Promise<AnyGameEvent[]> {
  const dir = join(dataDir, study);
  let files: string[];
  try {
    files = (await readdir(dir)).filter((f) => f.endsWith(".ndjson")).sort();
  } catch {
    return [];
  }
  const out: AnyGameEvent[] = [];
  for (const f of files) {
    for (const line of (await readFile(join(dir, f), "utf8")).split("\n")) {
      if (!line.trim()) continue;
      try {
        out.push(JSON.parse(line) as AnyGameEvent);
      } catch {
        // the server is still writing this line: the next poll reads it whole
      }
    }
  }
  return out.sort((a, b) => (a.sessionId === b.sessionId ? a.seq - b.seq : a.sessionId < b.sessionId ? -1 : 1));
}

export async function waitForServerEvent(
  dataDir: string,
  study: string,
  predicate: (e: AnyGameEvent) => boolean,
  timeout = 15_000,
): Promise<AnyGameEvent[]> {
  let events: AnyGameEvent[] = [];
  await expect
    .poll(
      async () => {
        events = await serverEvents(dataDir, study);
        return events.some(predicate);
      },
      { timeout, intervals: [250, 500, 1000] },
    )
    .toBe(true);
  return events;
}

/** Every stored event is schema-valid and each session's seq runs 0..n-1 without gaps. */
export function expectCleanLog(events: AnyGameEvent[]): void {
  const bySession = new Map<string, number[]>();
  for (const e of events) {
    expect(GameEventSchema.safeParse(e).success, `${e.type} #${e.seq} invalid`).toBe(true);
    bySession.set(e.sessionId, [...(bySession.get(e.sessionId) ?? []), e.seq]);
  }
  for (const seqs of bySession.values()) {
    const sorted = [...seqs].sort((a, b) => a - b);
    expect(sorted).toEqual(sorted.map((_, i) => i));
  }
}

export function ofType<T extends AnyGameEvent["type"]>(events: AnyGameEvent[], type: T): Extract<AnyGameEvent, { type: T }>[] {
  return events.filter((e) => e.type === type) as Extract<AnyGameEvent, { type: T }>[];
}

/** The placeholder consent button (ui-kit DEFAULT_CONSENT / public/consent.json). */
export async function acceptConsent(page: Page): Promise<void> {
  await page.getByRole("button", { name: "I agree, start" }).click();
}
