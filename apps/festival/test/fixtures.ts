import type { FestivalConfig } from "@little-worlds/schema";
import { FakePlatform, FakeTime } from "@little-worlds/measurement/testing";
import baseConfig from "../public/research.config.json";
import { FestivalSession } from "../src/measurement/session.ts";

export function testConfig(over: Partial<FestivalConfig> = {}): FestivalConfig {
  return { ...(baseConfig as FestivalConfig), ...over };
}

export function makeTestSession(over: Partial<FestivalConfig> = {}, participantId = "p1") {
  const time = new FakeTime();
  const platform = new FakePlatform(time);
  const session = new FestivalSession({
    config: testConfig(over),
    participantId,
    appVersion: "test",
    validation: "throw",
    sessionId: "00000000-0000-4000-8000-000000000001",
    clock: time.clock,
    timers: time,
    activityPlatform: () => platform,
    transportDeps: { storage: null, sendBeacon: null },
    device: () => ({ userAgent: "test", viewportW: 1280, viewportH: 800, devicePixelRatio: 1, pointerType: "mouse" }),
  });
  return { session, time, platform };
}

/** A started, consented session. */
export function startedSession(over: Partial<FestivalConfig> = {}, participantId = "p1") {
  const s = makeTestSession(over, participantId);
  s.session.start();
  s.session.consent();
  return { ...s, events: () => s.session.logger.events() };
}
