import type { AnyGameEvent } from "@little-worlds/schema";
import type { TimerApi } from "./env.ts";

export const STORAGE_PREFIX = "tm_queue_";
export const FLUSH_INTERVAL_MS = 5000;
export const MAX_BATCH = 200;
const MAX_BACKOFF_MS = 60_000;
/** sendBeacon payloads above ~64 KB are refused by browsers; stay well under. */
const BEACON_MAX_BYTES = 60_000;

export interface TransportDeps {
  fetch: typeof fetch;
  sendBeacon: ((url: string, data: Blob) => boolean) | null;
  storage: Storage | null;
  timers: TimerApi;
  /** wall-clock ms, for backoff scheduling only. */
  now: () => number;
}

export interface TransportOptions {
  endpoint: string;
  sessionId: string;
  flushIntervalMs?: number;
}

/**
 * Queues events in memory, mirrors them to localStorage, and POSTs them in batches.
 *
 * - Disabled until consent: while disabled nothing is sent and nothing is written to storage.
 *   discard() drops everything (consent declined).
 * - Batches go every 5 s with fetch (application/json); on pagehide / hidden they go with
 *   sendBeacon as text/plain (CORS-safelisted, so no preflight; the server accepts both).
 * - Failed batches retry with exponential backoff; the server deduplicates on (sessionId, seq),
 *   so resending is always safe.
 * - With an empty endpoint (local dev) events are only echoed to the console.
 */
export class Transport {
  private queue: AnyGameEvent[] = [];
  private enabled = false;
  private inFlight: Promise<void> | null = null;
  private failures = 0;
  private nextAttemptAt = 0;
  private interval: unknown = null;
  private readonly storageKey: string;

  constructor(
    private readonly opts: TransportOptions,
    private readonly deps: TransportDeps,
  ) {
    this.storageKey = STORAGE_PREFIX + opts.sessionId;
  }

  get consoleOnly(): boolean {
    return this.opts.endpoint.trim() === "";
  }

  get pending(): readonly AnyGameEvent[] {
    return this.queue;
  }

  enqueue(event: AnyGameEvent): void {
    if (this.consoleOnly) {
      console.debug("[tiny-museum]", event.type, event);
      return;
    }
    this.queue.push(event);
    this.persist();
  }

  /** Start sending (after consent). Also resends queues left behind by earlier page loads. */
  enable(): void {
    if (this.enabled) return;
    this.enabled = true;
    this.persist();
    if (this.consoleOnly) return;
    this.interval = this.deps.timers.setInterval(() => void this.flush(), this.opts.flushIntervalMs ?? FLUSH_INTERVAL_MS);
    void this.recoverOrphans();
  }

  /** Drop all queued events and never send them (consent declined). */
  discard(): void {
    this.queue = [];
    this.enabled = false;
    this.stop();
    try {
      this.deps.storage?.removeItem(this.storageKey);
    } catch {
      /* storage unavailable */
    }
  }

  /** Resume periodic flushing after stop() (page restored from the back/forward cache). */
  restart(): void {
    if (!this.enabled || this.consoleOnly || this.interval !== null) return;
    this.interval = this.deps.timers.setInterval(() => void this.flush(), this.opts.flushIntervalMs ?? FLUSH_INTERVAL_MS);
  }

  stop(): void {
    if (this.interval !== null) {
      this.deps.timers.clearInterval(this.interval);
      this.interval = null;
    }
  }

  /** POST the head of the queue once (respecting backoff unless forced). */
  flush(force = false): Promise<void> {
    if (!this.enabled || this.consoleOnly || this.queue.length === 0) return Promise.resolve();
    if (this.inFlight) return this.inFlight;
    if (!force && this.deps.now() < this.nextAttemptAt) return Promise.resolve();
    const batch = this.queue.slice(0, MAX_BATCH);
    this.inFlight = this.post(batch)
      .then((outcome) => {
        if (outcome === "ok" || outcome === "rejected") {
          if (outcome === "rejected") console.warn("[tiny-museum] log server rejected a batch; dropped", batch.length);
          this.removeSent(batch);
          this.failures = 0;
          this.nextAttemptAt = 0;
        } else {
          this.failures += 1;
          this.nextAttemptAt = this.deps.now() + Math.min(MAX_BACKOFF_MS, 1000 * 2 ** (this.failures - 1));
        }
      })
      .finally(() => {
        this.inFlight = null;
      });
    return this.inFlight;
  }

  /** Flush until the queue is empty or the time budget runs out. Used by Finish. */
  async flushAll(budgetMs = 4000): Promise<boolean> {
    const deadline = this.deps.now() + budgetMs;
    while (this.enabled && !this.consoleOnly && this.queue.length > 0 && this.deps.now() < deadline) {
      const before = this.queue.length;
      await this.flush(true);
      // Only wait when the attempt made no progress (server or network trouble).
      if (this.queue.length > 0 && this.queue.length >= before)
        await sleep(this.deps.timers, Math.min(500, Math.max(0, deadline - this.deps.now())));
    }
    return this.queue.length === 0;
  }

  /** Page is going away: hand everything to the browser via sendBeacon. */
  flushBeacon(): void {
    if (!this.enabled || this.consoleOnly || this.queue.length === 0) return;
    const chunks = chunkBySize(this.queue, BEACON_MAX_BYTES);
    const sent: AnyGameEvent[] = [];
    for (const chunk of chunks) {
      const body = JSON.stringify({ events: chunk });
      let ok: boolean;
      try {
        ok = this.deps.sendBeacon?.(this.opts.endpoint, new Blob([body], { type: "text/plain;charset=UTF-8" })) ?? false;
      } catch {
        ok = false;
      }
      if (!ok) {
        // Fallback: keepalive fetch, also text/plain to avoid a preflight. Keep events in storage.
        try {
          void this.deps
            .fetch(this.opts.endpoint, {
              method: "POST",
              body,
              keepalive: true,
              headers: { "Content-Type": "text/plain;charset=UTF-8" },
            })
            .catch(() => undefined);
        } catch {
          /* ignore */
        }
        break;
      }
      sent.push(...chunk);
    }
    // Beacon-queued events are dropped from the queue; anything else stays in storage and is
    // resent on the next load (deduplicated by the server).
    if (sent.length) this.removeSent(sent);
  }

  // ----- internals -----

  private async post(batch: AnyGameEvent[]): Promise<"ok" | "rejected" | "retry"> {
    try {
      const res = await this.deps.fetch(this.opts.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ events: batch }),
        keepalive: false,
      });
      if (res.ok) return "ok";
      if (res.status === 408 || res.status === 429 || res.status >= 500) return "retry";
      return "rejected";
    } catch {
      return "retry";
    }
  }

  private removeSent(batch: readonly AnyGameEvent[]): void {
    const sent = new Set(batch.map((e) => `${e.sessionId}:${e.seq}`));
    this.queue = this.queue.filter((e) => !sent.has(`${e.sessionId}:${e.seq}`));
    this.persist();
  }

  private persist(): void {
    if (!this.enabled || !this.deps.storage) return;
    try {
      if (this.queue.length === 0) this.deps.storage.removeItem(this.storageKey);
      else this.deps.storage.setItem(this.storageKey, JSON.stringify(this.queue));
    } catch {
      // quota exceeded or storage blocked: memory only
    }
  }

  /** Queues from earlier page loads (other sessionIds) that never reached the server. */
  private async recoverOrphans(): Promise<void> {
    const storage = this.deps.storage;
    if (!storage) return;
    let keys: string[] = [];
    try {
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k && k.startsWith(STORAGE_PREFIX) && k !== this.storageKey) keys.push(k);
      }
    } catch {
      keys = [];
    }
    for (const key of keys) {
      try {
        const raw = storage.getItem(key);
        const events = raw ? (JSON.parse(raw) as AnyGameEvent[]) : [];
        if (!Array.isArray(events) || events.length === 0) {
          storage.removeItem(key);
          continue;
        }
        let allOk = true;
        for (let i = 0; i < events.length; i += MAX_BATCH) {
          const outcome = await this.post(events.slice(i, i + MAX_BATCH));
          if (outcome === "retry") {
            allOk = false;
            break;
          }
        }
        if (allOk) storage.removeItem(key);
      } catch {
        /* leave it for next time */
      }
    }
  }
}

function chunkBySize(events: readonly AnyGameEvent[], maxBytes: number): AnyGameEvent[][] {
  const chunks: AnyGameEvent[][] = [];
  let cur: AnyGameEvent[] = [];
  let size = 12;
  for (const e of events) {
    const s = JSON.stringify(e).length + 1;
    if (cur.length > 0 && size + s > maxBytes) {
      chunks.push(cur);
      cur = [];
      size = 12;
    }
    cur.push(e);
    size += s;
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

function sleep(timers: TimerApi, ms: number): Promise<void> {
  return new Promise((resolve) => timers.setTimeout(resolve, ms));
}
