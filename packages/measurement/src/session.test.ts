import { GameEventSchema, ResearchConfigSchema } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { MeasurementSession } from "./session.ts";
import { FakePlatform, FakeTime } from "./testing.ts";

// session_start still carries the museum config in schema v1; the workshop config joins it in M1
const config = ResearchConfigSchema.parse({
  mode: "C",
  studyId: "pkg",
  consentVersion: "v1",
  showConsent: true,
  idleThresholdMs: 15000,
  seedPolicy: "participant",
  ratingScale: { points: 7, question: "Q?", anchors: { "1": "a", "7": "b" }, showCounter: true },
  showPlaquesInWalkthrough: false,
  allowedDevices: ["desktop"],
  logEndpoint: "",
  allowedOrigins: [],
  completionRedirectUrl: "",
});

/** An app session with one thing that must be closed at the end. */
class AppSession extends MeasurementSession<typeof config> {
  closedBeforeEnd = 0;
  protected override beforeEnd(): void {
    this.closedBeforeEnd++;
    this.logger.log("phase_enter", { phase: "end" });
  }
}

function make(participantId = "p1", sessionId = "00000000-0000-4000-8000-000000000001") {
  const time = new FakeTime();
  const platform = new FakePlatform(time);
  const session = new AppSession({
    config,
    participantId,
    validation: "throw",
    sessionStart: (seed) => ({ seed, appVersion: "t", manifestVersion: "m", config }),
    sessionId,
    clock: time.clock,
    timers: time,
    activityPlatform: () => platform,
    transportDeps: { storage: null, sendBeacon: null },
    device: () => ({ userAgent: "t", viewportW: 1, viewportH: 1, devicePixelRatio: 1, pointerType: "mouse" }),
  });
  return { session, time, platform };
}

describe("MeasurementSession (shared)", () => {
  it("logs the app's session_start with the session's seed, then device_info", () => {
    const { session } = make();
    session.start();
    const [start, device] = session.logger.events();
    expect(start?.type).toBe("session_start");
    expect(start?.type === "session_start" && start.payload.seed).toBe(session.seed);
    expect(device?.type).toBe("device_info");
  });

  it("the seed depends on study and participant, not on the page load", () => {
    const a = make("p1", "00000000-0000-4000-8000-00000000000a").session;
    const b = make("p1", "00000000-0000-4000-8000-00000000000b").session;
    expect(a.seed).toBe(b.seed);
    expect(make("p2").session.seed).not.toBe(a.seed);
  });

  it("runs the app's beforeEnd hook once, then logs session_end with active time and stops logging", () => {
    const { session, time, platform } = make();
    session.start();
    session.consent();
    session.enterPhase("intro");
    time.advance(10_000);
    platform.input();
    time.advance(30_000); // 15 s active after the input, then idle
    session.end("finish");
    session.end("finish");
    expect(session.closedBeforeEnd).toBe(1);
    const events = session.logger.events();
    const end = events.at(-1);
    expect(end?.type === "session_end" && end.payload).toEqual({ reason: "finish", totalMs: 40_000, activeMs: 25_000 });
    expect(session.logger.log("idle_start", {})).toBeNull();
    for (const e of events) expect(GameEventSchema.safeParse(e).success).toBe(true);
    expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i));
  });

  it('finish(…, "stopped") ends normally with reason "stopped" (the pause menu\'s Stop)', async () => {
    const { session } = make();
    session.start();
    session.consent();
    await session.finish(100, "stopped");
    const end = session.logger.events().at(-1);
    expect(end?.type === "session_end" && end.payload.reason).toBe("stopped");
    expect(session.logger.log("idle_start", {})).toBeNull();
    session.resume(); // only a pagehide end can resume
    expect(session.hasEnded).toBe(true);
  });

  it("declining consent logs nothing more", () => {
    const { session } = make();
    session.start();
    session.declineConsent();
    expect(session.hasEnded).toBe(true);
    expect(session.logger.log("idle_start", {})).toBeNull();
  });
});
