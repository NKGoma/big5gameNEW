import { describe, expect, it } from "vitest";
import { PerfSampler, type PerfSample } from "./perf.ts";
import { MeasurementSession } from "./session.ts";
import { FakeFrames, FakePlatform, FakeTime } from "./testing.ts";
import { ResearchConfigSchema } from "@little-worlds/schema";

function sampler(active: () => boolean = () => true) {
  const frames = new FakeFrames();
  const samples: PerfSample[] = [];
  const s = new PerfSampler({ frames, isActive: active, onSample: (x) => samples.push(x) });
  return { frames, samples, s };
}

describe("PerfSampler", () => {
  it("logs the median frame rate once per 10 s of frames", () => {
    const { frames, samples, s } = sampler();
    s.start();
    frames.frame(0);
    frames.run(0, 10_000, 1000 / 60);
    expect(samples).toHaveLength(1);
    expect(samples[0]!.medianFps).toBe(60);
    expect(samples[0]!.frames).toBe(600);
    expect(samples[0]!.windowMs).toBe(10_000);
  });

  it("uses the median, so a few long frames do not move it but steady slowness does", () => {
    const { frames, samples, s } = sampler();
    s.start();
    let t = 0;
    frames.frame(t);
    // 10 hitches of 500 ms among 30 fps frames
    for (let k = 0; k < 10; k++) frames.frame((t += 500));
    frames.run(t, 10_000, 1000 / 30);
    expect(samples).toHaveLength(1);
    expect(samples[0]!.medianFps).toBe(30);
  });

  it("does not count frames while the player is idle or away", () => {
    let active = true;
    const { frames, samples, s } = sampler(() => active);
    s.start();
    frames.frame(0);
    let t = frames.run(0, 6_000, 20);
    active = false;
    t = frames.run(t, 60_000, 20); // a minute idle: nothing counted
    expect(samples).toHaveLength(0);
    active = true;
    frames.run(t, 64_020, 20); // the first frame back starts a new interval
    expect(samples).toHaveLength(1);
    expect(samples[0]!.medianFps).toBe(50);
    expect(samples[0]!.windowMs).toBe(10_000);
  });

  it("treats a gap over 1 s as a pause, not a slow frame", () => {
    const { frames, samples, s } = sampler();
    s.start();
    frames.frame(0);
    let t = frames.run(0, 5_000, 10);
    frames.frame((t += 30_000)); // the tab was hidden: no frames
    frames.run(t, t + 5_000, 10);
    expect(samples).toHaveLength(1);
    expect(samples[0]!.medianFps).toBe(100);
  });

  it("drops the open window when stopped and requests no more frames", () => {
    const { frames, samples, s } = sampler();
    s.start();
    frames.frame(0);
    frames.run(0, 9_000, 20);
    s.stop();
    expect(frames.waiting).toBe(false);
    s.start();
    frames.frame(20_000);
    frames.run(20_000, 25_000, 20);
    expect(samples).toHaveLength(0); // 9 s before the stop are not carried over
  });
});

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

describe("MeasurementSession frame-rate covariate", () => {
  it("logs perf_sample during active play and stops at the end", () => {
    const time = new FakeTime();
    const platform = new FakePlatform(time);
    const frames = new FakeFrames();
    const session = new MeasurementSession({
      config,
      participantId: "p1",
      validation: "throw",
      sessionStart: (seed) => ({ seed, appVersion: "t", manifestVersion: "m", config }),
      clock: time.clock,
      timers: time,
      activityPlatform: () => platform,
      transportDeps: { storage: null, sendBeacon: null },
      device: () => ({ userAgent: "t", viewportW: 1, viewportH: 1, devicePixelRatio: 1, pointerType: "mouse" }),
      frames,
    });
    session.start();
    frames.frame(0);
    for (let t = 25; t <= 10_000; t += 25) {
      if (t % 5_000 === 0) platform.input(); // stay active
      time.advance(25);
      frames.frame(t);
    }
    const perf = session.logger.events().filter((e) => e.type === "perf_sample");
    expect(perf.map((e) => e.payload)).toEqual([{ medianFps: 40, frames: 400, windowMs: 10_000 }]);
    session.end("finish");
    expect(frames.waiting).toBe(false);
  });

  it("does not sample without frames (node, or frames: null)", () => {
    const time = new FakeTime();
    const session = new MeasurementSession({
      config,
      participantId: "p1",
      validation: "throw",
      sessionStart: (seed) => ({ seed, appVersion: "t", manifestVersion: "m", config }),
      clock: time.clock,
      timers: time,
      activityPlatform: () => new FakePlatform(time),
      device: () => ({ userAgent: "t", viewportW: 1, viewportH: 1, devicePixelRatio: 1, pointerType: "mouse" }),
      frames: null,
    });
    expect(session.perf).toBeNull();
  });
});
