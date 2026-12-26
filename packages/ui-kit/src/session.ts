import { deviceClass, type MeasurementConfig, type MeasurementSession } from "@little-worlds/measurement";
import type { DeviceClass } from "@little-worlds/schema";
import { completionUrl } from "./config.ts";

/** The config fields the shell reads, on top of what the measurement layer reads. */
export interface ShellConfig extends MeasurementConfig {
  showConsent: boolean;
  allowedDevices: DeviceClass[];
  completionRedirectUrl: string;
}

export type ShellSession = MeasurementSession<ShellConfig>;

/** The first screen after start-up. */
export type GateStep = "consent" | "intro" | "device-blocked";

/**
 * Starts the session and decides the first screen. Runs once, outside React, so nothing can be
 * logged twice by a re-render.
 * - A device class not in `allowedDevices` gets a friendly screen; only session_start and
 *   device_info are sent (museum PRD §11), without consent.
 * - `beforeConsent` lets the app log what belongs before consent (e.g. the museum's archive order).
 * - Without a consent screen (`showConsent: false`), transport starts at once and the intro begins.
 */
export function startSession(
  session: ShellSession,
  opts: { beforeConsent?: () => void; device?: () => DeviceClass } = {},
): GateStep {
  session.start();
  session.attachPageLifecycle();
  if (!session.config.allowedDevices.includes((opts.device ?? deviceClass)())) {
    session.enableTransport();
    void session.transport.flush(true);
    return "device-blocked";
  }
  opts.beforeConsent?.();
  if (!session.config.showConsent) {
    session.enableTransport();
    session.enterPhase("intro");
    return "intro";
  }
  return "consent";
}

export type FinishState = "saving" | "saved" | "unsaved";

/**
 * Logs session_end, flushes the queue, then redirects (if configured). `reason` "stopped": the
 * player chose Stop in a pause menu (a normal end with the same redirect).
 */
export async function finishSession(
  session: ShellSession,
  onState: (s: FinishState) => void,
  reason: "finish" | "stopped" = "finish",
): Promise<void> {
  session.enterPhase("end");
  onState("saving");
  let ok: boolean;
  try {
    ok = await session.finish(undefined, reason);
  } catch {
    ok = false;
  }
  onState(ok ? "saved" : "unsaved");
  const template = session.config.completionRedirectUrl.trim();
  if (template) {
    const url = completionUrl(template, {
      pid: session.participantId,
      study: session.config.studyId,
      session: session.sessionId,
    });
    window.setTimeout(() => window.location.assign(url), 1200);
  }
}
