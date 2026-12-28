import {
  EVENT_SCHEMA_VERSION,
  validateEvent,
  type AnyGameEvent,
  type EventType,
  type GameEvent,
  type EnvelopeMode as Mode,
  type PayloadFor,
} from "@little-worlds/schema";
import type { SessionClock } from "./env.ts";

export type ValidationPolicy = "throw" | "warn";

export interface LoggerOptions {
  studyId: string;
  participantId: string;
  sessionId: string;
  mode: Mode;
  clock: SessionClock;
  /** "throw" in development and tests; "warn" (drop + console warning) in production. */
  validation: ValidationPolicy;
}

export type EventListener = (event: AnyGameEvent) => void;

/**
 * The one logger API. Game components emit events through it; it never computes scores.
 * Events are append-only; `seq` increases by exactly 1 for every accepted event, so an
 * invalid (dropped) event never leaves a gap.
 */
export class Logger {
  private seq = 0;
  private readonly listeners = new Set<EventListener>();
  private readonly history: AnyGameEvent[] = [];
  private closed = false;

  constructor(private readonly opts: LoggerOptions) {}

  get sessionId(): string {
    return this.opts.sessionId;
  }

  get mode(): Mode {
    return this.opts.mode;
  }

  /** ms since session start, on the same clock as event `t`. */
  now(): number {
    return this.opts.clock.now();
  }

  log<T extends EventType>(type: T, payload: PayloadFor<T>): GameEvent<T> | null {
    if (this.closed) return null;
    const candidate: GameEvent<T> = {
      v: EVENT_SCHEMA_VERSION,
      studyId: this.opts.studyId,
      participantId: this.opts.participantId,
      sessionId: this.opts.sessionId,
      mode: this.opts.mode,
      seq: this.seq,
      t: Math.round(this.opts.clock.now()),
      wall: this.opts.clock.wallNow().toISOString(),
      type,
      payload,
    };
    const result = validateEvent(candidate);
    if (!result.ok) {
      const msg = `[little-worlds] invalid "${type}" event: ${result.error}`;
      if (this.opts.validation === "throw") throw new Error(msg);
      console.warn(msg);
      return null;
    }
    this.seq += 1;
    const event = result.event;
    this.history.push(event);
    for (const l of this.listeners) {
      try {
        l(event);
      } catch (err) {
        // Logging must never break the game.
        console.warn("[tiny-museum] event listener failed", err);
      }
    }
    return event as unknown as GameEvent<T>;
  }

  subscribe(listener: EventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Every accepted event of this session, in order (for the debug console and NDJSON download). */
  events(): readonly AnyGameEvent[] {
    return this.history;
  }

  /** After session_end nothing more is logged. */
  close(): void {
    this.closed = true;
  }

  get isClosed(): boolean {
    return this.closed;
  }
}

export function toNdjson(events: readonly AnyGameEvent[]): string {
  return events.map((e) => JSON.stringify(e)).join("\n") + (events.length ? "\n" : "");
}
