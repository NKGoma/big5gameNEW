import type { EnvelopeMode as Mode, PayloadFor, Phase } from "@little-worlds/schema";
import { ActivityTracker, browserActivityPlatform, type ActivityPlatform } from "./activity.ts";
import { deviceInfo } from "./device.ts";
import { browserTimers, createSessionClock, type SessionClock, type TimerApi } from "./env.ts";
import { Logger, toNdjson, type ValidationPolicy } from "./logger.ts";
import { PerfSampler, browserFrameSource, type FrameSource } from "./perf.ts";
import { computeSeed, uuidV4 } from "./rng.ts";
import { Transport, type TransportDeps } from "./transport.ts";

/** The configuration fields the measurement layer itself reads. Each app's config extends it. */
/** Why a session ended: the game's end, the page closing, or the player's Stop (pause menu). */
export type EndReason = "finish" | "pagehide" | "stopped";

export interface MeasurementConfig {
  mode: Mode;
  studyId: string;
  consentVersion: string;
  idleThresholdMs: number;
  seedPolicy: "participant" | "session";
  logEndpoint: string;
}

export interface SessionInit<C extends MeasurementConfig = MeasurementConfig> {
  config: C;
  participantId: string;
  validation: ValidationPolicy;
  /** The app's session_start payload; the seed is computed by the session. */
  sessionStart: (seed: number) => PayloadFor<"session_start">;
  /** Optional injections for tests. */
  sessionId?: string;
  clock?: SessionClock;
  timers?: TimerApi;
  activityPlatform?: (clock: SessionClock, timers: TimerApi) => ActivityPlatform;
  transportDeps?: Partial<TransportDeps>;
  device?: () => PayloadFor<"device_info">;
  /** Animation frames for the frame-rate sampler (default: the browser's; null: no sampling). */
  frames?: FrameSource | null;
}

/**
 * One measurement session per page load, shared by every Little Worlds app. The game layer gets
 * it (through React context) and reports interactions to it; it never sees scores, because there
 * are none. Apps subclass it to add their own trackers and to close what is open at the end.
 */
export class MeasurementSession<C extends MeasurementConfig = MeasurementConfig> {
  readonly sessionId: string;
  readonly mode: Mode;
  readonly config: C;
  readonly participantId: string;
  readonly seed: number;
  readonly logger: Logger;
  readonly activity: ActivityTracker;
  readonly transport: Transport;
  /** Frame rate per 10 s of active play (perf_sample), a covariate; null without frames. */
  readonly perf: PerfSampler | null;
  /** The timer API of this session (real in the browser, fake in tests), for app trackers. */
  protected readonly timers: TimerApi;
  private phase: Phase | null = null;
  private ended = false;
  private endReason: EndReason | null = null;
  private started = false;
  private readonly cleanups: (() => void)[] = [];

  constructor(private readonly init: SessionInit<C>) {
    this.config = init.config;
    this.mode = init.config.mode;
    this.participantId = init.participantId;
    this.sessionId = init.sessionId ?? uuidV4();
    const clock = init.clock ?? createSessionClock();
    const timers = init.timers ?? browserTimers;
    this.timers = timers;
    this.seed = computeSeed(init.config.seedPolicy, init.config.studyId, init.participantId, this.sessionId);
    this.logger = new Logger({
      studyId: init.config.studyId,
      participantId: init.participantId,
      sessionId: this.sessionId,
      mode: this.mode,
      clock,
      validation: init.validation,
    });
    const platform = (init.activityPlatform ?? ((c, t) => browserActivityPlatform(() => c.now(), t)))(clock, timers);
    this.activity = new ActivityTracker(platform, {
      idleThresholdMs: init.config.idleThresholdMs,
      onSignal: (s) => {
        if (s.type === "visibility_change") this.logger.log("visibility_change", { visible: s.visible });
        else this.logger.log(s.type, {});
      },
    });
    this.transport = new Transport(
      { endpoint: init.config.logEndpoint, sessionId: this.sessionId },
      {
        fetch: (...args) => globalThis.fetch(...args),
        sendBeacon:
          typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function"
            ? (u, d) => navigator.sendBeacon(u, d)
            : null,
        storage: safeLocalStorage(),
        timers,
        now: () => Date.now(),
        ...init.transportDeps,
      },
    );
    this.logger.subscribe((e) => this.transport.enqueue(e));
    const frames = init.frames === undefined ? browserFrameSource() : init.frames;
    this.perf = frames
      ? new PerfSampler({
          frames,
          isActive: () => this.activity.isActive(),
          onSample: (s) => this.logger.log("perf_sample", s),
        })
      : null;
  }

  /** Logs session_start and device_info, and starts activity tracking. */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.logger.log("session_start", this.init.sessionStart(this.seed));
    this.logger.log("device_info", (this.init.device ?? deviceInfo)());
    this.activity.start();
    this.perf?.start();
  }

  /** Begin transmitting (after consent, or when no consent screen is shown). */
  enableTransport(): void {
    this.transport.enable();
  }

  consent(): void {
    this.logger.log("consent_given", { consentVersion: this.config.consentVersion });
    this.enableTransport();
  }

  /** Consent declined: nothing recorded so far is ever sent, and nothing more is recorded. */
  declineConsent(): void {
    this.transport.discard();
    this.activity.stop();
    this.perf?.stop();
    this.logger.close();
    this.endReason = "finish";
    this.ended = true;
  }

  get currentPhase(): Phase | null {
    return this.phase;
  }

  /** Logs phase_exit for the current phase (if any) and phase_enter for the next one. */
  enterPhase(next: Phase): void {
    if (this.phase === next) return;
    if (this.phase) this.logger.log("phase_exit", { phase: this.phase });
    this.phase = next;
    this.logger.log("phase_enter", { phase: next });
  }

  get hasEnded(): boolean {
    return this.ended;
  }

  /** Apps close anything still open (e.g. an inspect view) before session_end. */
  protected beforeEnd(): void {}

  /** Ends the session: closes what is open, logs session_end, stops tracking. */
  /** What a location adds to `session_end` (First Shift: tokens and fares). */
  protected endFields(): Pick<PayloadFor<"session_end">, "tokens" | "faresCompleted"> {
    return {};
  }

  end(reason: EndReason): void {
    if (this.ended) return;
    this.beforeEnd();
    this.activity.stop();
    this.perf?.stop();
    const totalMs = Math.round(this.logger.now());
    const activeMs = Math.round(this.activity.activeMsBetween(0, totalMs));
    this.logger.log("session_end", { reason, totalMs, activeMs, ...this.endFields() });
    // After "finish" or "stopped" nothing more is logged. After "pagehide" the page may come back
    // from the back/forward cache, in which case resume() continues the same session (seq continues).
    if (reason !== "pagehide") this.logger.close();
    this.endReason = reason;
    this.ended = true;
  }

  /** Page restored from the back/forward cache after a pagehide session_end. */
  resume(): void {
    if (!this.ended || this.endReason !== "pagehide" || this.logger.isClosed) return;
    this.ended = false;
    this.endReason = null;
    this.activity.start();
    this.perf?.start();
    this.transport.restart();
  }

  /**
   * Finish: end, then flush everything to the server within a time budget. `reason` "stopped":
   * the player chose Stop (a normal end, wind traveller PRD §12.6).
   */
  async finish(budgetMs = 4000, reason: "finish" | "stopped" = "finish"): Promise<boolean> {
    this.end(reason);
    this.transport.stop();
    if (this.transport.consoleOnly) return true;
    const ok = await this.transport.flushAll(budgetMs);
    if (!ok) this.transport.flushBeacon();
    return ok;
  }

  /** Page lifecycle wiring (pagehide => session_end + beacon; hidden => beacon). */
  attachPageLifecycle(target: Window = window): void {
    const onPageHide = () => {
      this.end("pagehide");
      this.transport.flushBeacon();
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) this.resume();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") this.transport.flushBeacon();
    };
    target.addEventListener("pagehide", onPageHide);
    target.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisibility);
    this.cleanups.push(
      () => target.removeEventListener("pagehide", onPageHide),
      () => target.removeEventListener("pageshow", onPageShow),
      () => document.removeEventListener("visibilitychange", onVisibility),
    );
  }

  detach(): void {
    for (const c of this.cleanups.splice(0)) c();
    this.transport.stop();
  }

  ndjson(): string {
    return toNdjson(this.logger.events());
  }
}

function safeLocalStorage(): Storage | null {
  try {
    const s = globalThis.localStorage;
    const k = "__tm_probe__";
    s.setItem(k, "1");
    s.removeItem(k);
    return s;
  } catch {
    return null;
  }
}
