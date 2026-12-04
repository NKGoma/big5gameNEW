import { describe, expect, it } from "vitest";
import { FakePlatform, FakeTime } from "../../test/fakes.ts";
import { ActivityTracker, type ActivitySignal } from "./activity.ts";

function setup(threshold = 15000) {
  const time = new FakeTime();
  const platform = new FakePlatform(time);
  const signals: ActivitySignal[] = [];
  const tracker = new ActivityTracker(platform, { idleThresholdMs: threshold, onSignal: (s) => signals.push(s) });
  tracker.start();
  return { time, platform, tracker, signals };
}

describe("ActivityTracker", () => {
  it("counts time as active while input keeps arriving", () => {
    const { time, platform, tracker } = setup();
    for (let i = 0; i < 6; i++) {
      time.advance(10_000);
      platform.input();
    }
    expect(tracker.isActive()).toBe(true);
    expect(tracker.activeMsTotal()).toBe(60_000);
  });

  it("stops counting after idleThresholdMs without input", () => {
    const { time, tracker, signals } = setup(15000);
    time.advance(14_999);
    expect(tracker.isActive()).toBe(true);
    time.advance(1);
    expect(tracker.isActive()).toBe(false);
    expect(signals).toEqual([{ type: "idle_start" }]);
    const at = tracker.activeMsTotal();
    time.advance(60_000);
    expect(tracker.activeMsTotal()).toBe(at);
    expect(at).toBe(15_000);
  });

  it("resumes on input and emits idle_end", () => {
    const { time, platform, tracker, signals } = setup(15000);
    time.advance(40_000);
    platform.input();
    expect(tracker.isActive()).toBe(true);
    time.advance(5_000);
    expect(tracker.activeMsTotal()).toBe(20_000);
    expect(signals.map((s) => s.type)).toEqual(["idle_start", "idle_end"]);
  });

  it("hidden tab is inactive immediately, and emits visibility_change", () => {
    const { time, platform, tracker, signals } = setup();
    time.advance(2_000);
    platform.setVisible(false);
    expect(tracker.isActive()).toBe(false);
    time.advance(30_000);
    expect(tracker.activeMsTotal()).toBe(2_000);
    platform.setVisible(true);
    // visible again but no input yet: still idle
    expect(tracker.isActive()).toBe(false);
    platform.input();
    expect(tracker.isActive()).toBe(true);
    expect(signals).toEqual([
      { type: "visibility_change", visible: false },
      { type: "idle_start" },
      { type: "visibility_change", visible: true },
      { type: "idle_end" },
    ]);
  });

  it("input while hidden does not count", () => {
    const { time, platform, tracker } = setup();
    platform.setVisible(false);
    time.advance(1_000);
    platform.input();
    expect(tracker.isActive()).toBe(false);
  });

  it("window blur is inactive; regaining focus counts as input", () => {
    const { time, platform, tracker } = setup();
    time.advance(1_000);
    platform.setFocused(false);
    time.advance(5_000);
    expect(tracker.isActive()).toBe(false);
    platform.setFocused(true);
    expect(tracker.isActive()).toBe(true);
    time.advance(1_000);
    expect(tracker.activeMsTotal()).toBe(2_000);
  });

  it("applies an overdue idle transition at the deadline even if timers were throttled", () => {
    const time = new FakeTime();
    const platform = new FakePlatform(time);
    // timers that never fire (a throttled background tab)
    const frozen = {
      ...time,
      setTimeout: () => 0,
      clearTimeout: () => undefined,
      setInterval: () => 0,
      clearInterval: () => undefined,
    };
    Object.defineProperty(platform, "timers", { get: () => frozen });
    const signals: ActivitySignal[] = [];
    const tracker = new ActivityTracker(platform, { idleThresholdMs: 10_000, onSignal: (s) => signals.push(s) });
    tracker.start();
    time.t = 50_000;
    platform.input();
    expect(signals.map((s) => s.type)).toEqual(["idle_start", "idle_end"]);
    time.t = 51_000;
    expect(tracker.activeMsTotal()).toBe(11_000);
  });

  it("activeMsBetween clips to the requested window", () => {
    const { time, platform, tracker } = setup(15000);
    time.advance(10_000);
    platform.input();
    time.advance(30_000); // active until 25_000, idle after
    expect(tracker.activeMsBetween(5_000, 20_000)).toBe(15_000);
    expect(tracker.activeMsBetween(20_000, 40_000)).toBe(5_000);
    expect(tracker.activeMsBetween(30_000, 40_000)).toBe(0);
  });

  it("can stop and restart without losing past intervals", () => {
    const { time, platform, tracker } = setup();
    time.advance(3_000);
    tracker.stop();
    time.advance(10_000);
    platform.input(); // ignored: listeners detached
    expect(tracker.activeMsTotal()).toBe(3_000);
    tracker.start();
    time.advance(2_000);
    expect(tracker.activeMsTotal()).toBe(5_000);
  });
});
