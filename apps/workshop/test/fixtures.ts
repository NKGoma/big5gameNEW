import type { WorkshopConfig } from "@little-worlds/schema";
import { FakePlatform, FakeTime } from "@little-worlds/measurement/testing";
import baseConfig from "../public/research.config.json";
import { WorkshopSession } from "../src/measurement/session.ts";
import { projectForStation } from "../src/projects/projects.ts";
import { createStationStore, type StationDeps } from "../src/stations/store.ts";

export function testConfig(over: Partial<WorkshopConfig> = {}): WorkshopConfig {
  return { ...(baseConfig as WorkshopConfig), ...over };
}

export function makeTestSession(over: Partial<WorkshopConfig> = {}, participantId = "p1") {
  const time = new FakeTime();
  const platform = new FakePlatform(time);
  const session = new WorkshopSession({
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

/** A started session at station 1 (consented, station phase entered). Modules acting in a station are off unless given. */
export function makeStation(stationId: 1 | 2 | 3 = 1, modules: Omit<StationDeps, "logger" | "logSnapshot"> = {}) {
  const { session, time } = makeTestSession();
  session.start();
  session.consent();
  session.enterPhase("station");
  const store = createStationStore(projectForStation(stationId), {
    logger: session.logger,
    logSnapshot: (s) => session.logSnapshot(s),
    ...modules,
  });
  store.getState().enter();
  return { session, time, store, events: () => session.logger.events() };
}
