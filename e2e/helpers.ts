import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { Page, TestInfo } from "@playwright/test";
import { expect } from "@playwright/test";
import { GameEventSchema, type AnyGameEvent, type ResearchConfig } from "@little-worlds/schema";
import baseConfig from "../apps/museum/public/research.config.json" with { type: "json" };
import { E2E_DATA_DIR, E2E_ENDPOINT } from "./env.ts";

export function uniqueStudy(testInfo: TestInfo): string {
  const slug = testInfo.title.replace(/[^A-Za-z0-9]+/g, "_").slice(0, 30);
  return `e2e_${testInfo.project.name}_${slug}_${Date.now().toString(36)}`;
}

/**
 * Opens the game with research.config.json patched to log to the e2e server. Phones are allowed
 * unless the test passes its own `allowedDevices` (the shipped default is desktop only).
 */
export async function openGame(
  page: Page,
  testInfo: TestInfo,
  opts: { mode: "A" | "B" | "C"; pid?: string; study?: string; config?: Partial<ResearchConfig>; debug?: boolean },
): Promise<{ study: string; pid: string }> {
  const study = opts.study ?? uniqueStudy(testInfo);
  const pid = opts.pid ?? `pid_${testInfo.workerIndex}_${Date.now().toString(36)}`;
  await page.route("**/research.config.json", (route) =>
    route.fulfill({ json: { ...baseConfig, logEndpoint: E2E_ENDPOINT, allowedDevices: ["desktop", "mobile"], ...opts.config } }),
  );
  const q = new URLSearchParams({ mode: opts.mode, pid, study });
  if (opts.debug) q.set("debug", "1");
  await page.goto(`/?${q.toString()}`);
  return { study, pid };
}

export async function serverEvents(study: string): Promise<AnyGameEvent[]> {
  const dir = join(E2E_DATA_DIR, study);
  let files: string[];
  try {
    files = (await readdir(dir)).filter((f) => f.endsWith(".ndjson")).sort();
  } catch {
    return [];
  }
  const out: AnyGameEvent[] = [];
  for (const f of files) {
    for (const line of (await readFile(join(dir, f), "utf8")).split("\n")) if (line.trim()) out.push(JSON.parse(line));
  }
  return out.sort((a, b) => (a.sessionId === b.sessionId ? a.seq - b.seq : a.sessionId < b.sessionId ? -1 : 1));
}

export async function waitForServerEvent(
  study: string,
  predicate: (e: AnyGameEvent) => boolean,
  timeout = 15_000,
): Promise<AnyGameEvent[]> {
  let events: AnyGameEvent[] = [];
  await expect
    .poll(
      async () => {
        events = await serverEvents(study);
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

export async function acceptConsent(page: Page): Promise<void> {
  await page.getByRole("button", { name: "I agree, start" }).click();
}

/** Rates every artwork. `pick(i)` chooses the value for screen i. */
export async function rateAll(page: Page, pick: (i: number) => number = (i) => (i % 7) + 1): Promise<void> {
  for (let i = 0; i < 24; i++) {
    await expect(page.getByTestId("rating-counter")).toHaveText(`${i + 1} / 24`);
    const btn = page.locator(`.rating-btn[data-value="${pick(i)}"]`);
    await expect(btn).toBeEnabled();
    await btn.click();
  }
}

export function ofType<T extends AnyGameEvent["type"]>(events: AnyGameEvent[], type: T): Extract<AnyGameEvent, { type: T }>[] {
  return events.filter((e) => e.type === type) as Extract<AnyGameEvent, { type: T }>[];
}
