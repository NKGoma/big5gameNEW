import { createHash } from "node:crypto";
import { appendFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { BoatDesignSchema, type AnyGameEvent, type BoatDesign } from "@little-worlds/schema";

export interface AppendResult {
  stored: number;
  duplicates: number;
}

/** Swap this for a hosted database later; the route only depends on this interface. */
export interface StorageAdapter {
  /** Stores events not seen before; idempotent on (sessionId, seq). */
  append(events: readonly AnyGameEvent[]): Promise<AppendResult>;
}

export const dedupKey = (e: Pick<AnyGameEvent, "sessionId" | "seq">): string => `${e.sessionId}:${e.seq}`;

/**
 * Appends NDJSON to <dataDir>/<studyId>/<YYYY-MM-DD>.ndjson (UTC date of receipt).
 * The dedup index for a study is rebuilt from its files the first time the study is seen,
 * so restarts stay idempotent. Writes are serialized so concurrent batches cannot both
 * store the same event.
 */
export class FileStorage implements StorageAdapter {
  private readonly seen = new Map<string, Set<string>>();
  private chain: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly dataDir: string,
    private readonly today: () => Date = () => new Date(),
  ) {}

  append(events: readonly AnyGameEvent[]): Promise<AppendResult> {
    const run = this.chain.then(() => this.appendNow(events));
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async appendNow(events: readonly AnyGameEvent[]): Promise<AppendResult> {
    const byStudy = new Map<string, AnyGameEvent[]>();
    let duplicates = 0;
    for (const e of events) {
      const seen = await this.index(e.studyId);
      const k = dedupKey(e);
      if (seen.has(k)) {
        duplicates++;
        continue;
      }
      seen.add(k);
      const list = byStudy.get(e.studyId) ?? [];
      list.push(e);
      byStudy.set(e.studyId, list);
    }
    const date = this.today().toISOString().slice(0, 10);
    let stored = 0;
    for (const [studyId, list] of byStudy) {
      const dir = join(this.dataDir, studyId);
      await mkdir(dir, { recursive: true });
      try {
        await appendFile(join(dir, `${date}.ndjson`), list.map((e) => JSON.stringify(e)).join("\n") + "\n", "utf8");
        stored += list.length;
      } catch (err) {
        // undo the index so a retry can store them
        const seen = await this.index(studyId);
        for (const e of list) seen.delete(dedupKey(e));
        throw err;
      }
    }
    return { stored, duplicates };
  }

  private async index(studyId: string): Promise<Set<string>> {
    let set = this.seen.get(studyId);
    if (set) return set;
    set = new Set();
    const dir = join(this.dataDir, studyId);
    let files: string[];
    try {
      files = (await readdir(dir)).filter((f) => f.endsWith(".ndjson"));
    } catch {
      files = [];
    }
    for (const f of files) {
      const text = await readFile(join(dir, f), "utf8");
      for (const line of text.split("\n")) {
        if (!line.trim()) continue;
        try {
          set.add(dedupKey(JSON.parse(line) as AnyGameEvent));
        } catch {
          /* a torn last line: ignore */
        }
      }
    }
    this.seen.set(studyId, set);
    return set;
  }
}

/** In-memory adapter for tests. */
export class MemoryStorage implements StorageAdapter {
  readonly events: AnyGameEvent[] = [];
  private readonly seen = new Set<string>();
  async append(events: readonly AnyGameEvent[]): Promise<AppendResult> {
    let stored = 0;
    let duplicates = 0;
    for (const e of events) {
      const k = dedupKey(e);
      if (this.seen.has(k)) {
        duplicates++;
        continue;
      }
      this.seen.add(k);
      this.events.push(e);
      stored++;
    }
    return { stored, duplicates };
  }
}

/** Cosmetic boat designs kept between the festival's two days (festival PRD §10). */
export interface ProfileStore {
  get(studyId: string, pid: string): Promise<BoatDesign | null>;
  put(studyId: string, pid: string, design: BoatDesign): Promise<void>;
}

/** Profile file name: a hash of the participant id, so any printable pid is a safe file name. */
export function profileFileName(pid: string): string {
  return `${createHash("sha256").update(pid, "utf8").digest("hex")}.json`;
}

/** <dataDir>/<studyId>/profiles/<sha256(pid)>.json, overwritten on every save. */
export class FileProfileStore implements ProfileStore {
  constructor(private readonly dataDir: string) {}

  async get(studyId: string, pid: string): Promise<BoatDesign | null> {
    try {
      const parsed = BoatDesignSchema.safeParse(
        JSON.parse(await readFile(join(this.dataDir, studyId, "profiles", profileFileName(pid)), "utf8")),
      );
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  async put(studyId: string, pid: string, design: BoatDesign): Promise<void> {
    const dir = join(this.dataDir, studyId, "profiles");
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, profileFileName(pid)), JSON.stringify(design) + "\n", "utf8");
  }
}

export class MemoryProfileStore implements ProfileStore {
  readonly saved = new Map<string, BoatDesign>();
  async get(studyId: string, pid: string) {
    return this.saved.get(`${studyId}/${pid}`) ?? null;
  }
  async put(studyId: string, pid: string, design: BoatDesign) {
    this.saved.set(`${studyId}/${pid}`, design);
  }
}
