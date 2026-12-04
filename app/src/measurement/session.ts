import type { Mode, PayloadFor, Phase, ResearchConfig } from "@tiny-museum/schema";
import { ActivityTracker, browserActivityPlatform, type ActivityPlatform } from "./activity.ts";
import { deviceInfo } from "./device.ts";
import { browserTimers, createSessionClock, type SessionClock, type TimerApi } from "./env.ts";
import { Logger, toNdjson, type ValidationPolicy } from "./logger.ts";
import { computeArchiveOrder, computeSeed, uuidV4 } from "./rng.ts";
import { Transport, type TransportDeps } from "./transport.ts";
import { ViewingTracker } from "./viewing.ts";

export interface SessionInit {
  config: ResearchConfig;
  participantId: string;
  manifestVersion: string;
  artworkIds: readonly string[];
  appVersion: string;
  validation: ValidationPolicy;
  /** Optional injections for tests. */
  sessionId?: string;
  clock?: SessionClock;
  timers?: TimerApi;
  activityPlatform?: (clock: SessionClock, timers: TimerApi) => ActivityPlatform;
  transportDeps?: Partial<TransportDeps>;
  device?: () => PayloadFor<"device_info">;
}

/**
 * One measurement session per page load. The game layer gets this object (through React
 * context) and reports interactions to it; it never sees scores, because there are none.
 */
export class MeasurementSession {
  readonly sessionId: string;
  readonly mode: Mode;
  readonly config: ResearchConfig;
  readonly participantId: string;
  readonly seed: number;
  /** The participant's permutation of artwork ids (archive order = rating order). */
  readonly archiveOrder: readonly string[];
  readonly logger: Logger;
  readonly activity: ActivityTracker;
  readonly viewing: ViewingTracker;
  readonly transport: Transport;
  private phase: Phase | null = null;
  private ended = false;
  private endReason: "finish" | "pagehide" | null = null;
  private started = false;
  private readonly cleanups: (() => void)[] = [];

  constructor(private readonly init: SessionInit) {
    this.config = init.config;
    this.mode = init.config.mode;
    this.participantId = init.participantId;
    this.sessionId = init.sessionId ?? uuidV4();
    const clock = init.clock ?? createSessionClock();
    const timers = init.timers ?? browserTimers;
    this.seed = computeSeed(init.config.seedPolicy, init.config.studyId, init.participantId, this.sessionId);
    this.archiveOrder = computeArchiveOrder(init.artworkIds, this.seed);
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
    this.viewing = new ViewingTracker(this.logger, this.activity, timers);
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
  }

  /** Logs session_start, device_info and archive_order, and starts activity tracking. */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.logger.log("session_start", {
      seed: this.seed,
      appVersion: this.init.appVersion,
      manifestVersion: this.init.manifestVersion,
      config: this.config,
    });
    this.logger.log("device_info", (this.init.device ?? deviceInfo)());
    this.activity.start();
  }

  /** Logs the participant's order. Called once the session continues past the device check. */
  logArchiveOrder(): void {
    this.logger.log("archive_order", { order: [...this.archiveOrder] });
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

  /** Ends the session: closes any open view, logs session_end, stops tracking. */
  end(reason: "finish" | "pagehide"): void {
    if (this.ended) return;
    this.viewing.close();
    this.activity.stop();
    const totalMs = Math.round(this.logger.now());
    const activeMs = Math.round(this.activity.activeMsBetween(0, totalMs));
    this.logger.log("session_end", { reason, totalMs, activeMs });
    // After "finish" nothing more is logged. After "pagehide" the page may come back from the
    // back/forward cache, in which case resume() continues the same session (seq continues).
    if (reason === "finish") this.logger.close();
    this.endReason = reason;
    this.ended = true;
  }

  /** Page restored from the back/forward cache after a pagehide session_end. */
  resume(): void {
    if (!this.ended || this.endReason !== "pagehide" || this.logger.isClosed) return;
    this.ended = false;
    this.endReason = null;
    this.activity.start();
    this.transport.restart();
  }

  /** Finish: end, then flush everything to the server within a time budget. */
  async finish(budgetMs = 4000): Promise<boolean> {
    this.end("finish");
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
