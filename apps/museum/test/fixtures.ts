import type { Manifest, Mode, ResearchConfig, Style } from "@little-worlds/schema";
import { STYLES } from "@little-worlds/schema";
import { MuseumSession } from "../src/measurement/session.ts";
import { FakePlatform, FakeTime } from "@little-worlds/measurement/testing";

export function testConfig(over: Partial<ResearchConfig> = {}): ResearchConfig {
  return {
    mode: "C",
    studyId: "test",
    consentVersion: "v-test",
    showConsent: true,
    idleThresholdMs: 15000,
    seedPolicy: "participant",
    ratingScale: {
      points: 7,
      question: "How much do you like this painting?",
      anchors: { "1": "Dislike very much", "4": "Neither like nor dislike", "7": "Like very much" },
      showCounter: true,
    },
    showPlaquesInWalkthrough: true,
    allowedDevices: ["desktop", "mobile"],
    logEndpoint: "",
    allowedOrigins: [],
    completionRedirectUrl: "",
    ...over,
  };
}

export function testManifest(): Manifest {
  const artworks: Manifest["artworks"] = [];
  let n = 0;
  for (const style of STYLES as readonly Style[]) {
    for (let k = 0; k < 6; k++) {
      n++;
      const id = `aw_${String(n).padStart(2, "0")}`;
      artworks.push({
        id,
        title: `Title ${n}`,
        artist: `Artist ${n}`,
        year: "1900",
        style,
        sourceInstitution: "Test",
        sourceUrl: "",
        license: "CC0",
        complexity: k,
        image: `${id}.webp`,
        thumb: `${id}_thumb.webp`,
        width: 400,
        height: 300,
      });
    }
  }
  return { version: "test", artworks };
}

export const TEST_IDS = testManifest().artworks.map((a) => a.id);

export function makeTestSession(
  mode: Mode = "C",
  over: Partial<ResearchConfig> = {},
  participantId = "p1",
  sessionId = "00000000-0000-4000-8000-000000000001",
) {
  const time = new FakeTime();
  const platform = new FakePlatform(time);
  const session = new MuseumSession({
    config: testConfig({ mode, ...over }),
    participantId,
    manifestVersion: "test",
    artworkIds: TEST_IDS,
    appVersion: "test",
    validation: "throw",
    sessionId,
    clock: time.clock,
    timers: time,
    activityPlatform: () => platform,
    transportDeps: { storage: null, sendBeacon: null },
    device: () => ({ userAgent: "test", viewportW: 1280, viewportH: 800, devicePixelRatio: 1, pointerType: "mouse" }),
  });
  return { session, time, platform };
}
