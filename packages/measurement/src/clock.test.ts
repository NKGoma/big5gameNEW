import { describe, expect, it } from "vitest";
import { ActivityTracker } from "./activity.ts";
import { ActiveClock } from "./clock.ts";
import { FakePlatform, FakeTime } from "./testing.ts";

function setup(scale = 1) {
  const time = new FakeTime();
  const platform = new FakePlatform(time);
  const tracker = new ActivityTracker(platform, { idleThresholdMs: 10_000, onSignal: () => {} });
  tracker.start();
  const clock = new ActiveClock({
    activeMsBetween: (a, b) => tracker.activeMsBetween(a, b),
    now: () => time.t,
    timers: time,
    scale,
  });
  return { time, platform, tracker, clock };
}

describe("ActiveClock", () => {
  it("runs on active time only: it pauses while idle and while the tab is hidden", () => {
    const { time, platform, clock } = setup();
    clock.start();
    time.advance(5_000);
    expect(clock.elapsed()).toBe(5_000);
    time.advance(30_000); // idle after 10 s without input
    expect(clock.elapsed()).toBe(10_000);
    platform.input();
    time.advance(2_000);
    platform.setVisible(false);
    time.advance(60_000);
    expect(clock.elapsed()).toBe(12_000);
  });

  it("fires `at` callbacks in clock order, once, however late the tick", () => {
    const { time, platform, clock } = setup();
    const fired: string[] = [];
    clock.start();
    clock.at(3_000, () => fired.push("b"));
    clock.at(1_000, () => fired.push("a"));
    clock.at(3_000, () => fired.push("c"));
    const cancel = clock.at(2_000, () => fired.push("x"));
    cancel();
    for (let i = 0; i < 4; i++) {
      time.advance(1_000);
      platform.input();
    }
    expect(fired).toEqual(["a", "b", "c"]);
  });

  it("does not advance during idle time, so a moment waits for the player to come back", () => {
    const { time, platform, clock } = setup();
    const fired: number[] = [];
    clock.start();
    clock.at(15_000, () => fired.push(time.t));
    time.advance(60_000); // 10 s active, then idle
    expect(fired).toEqual([]);
    platform.input();
    time.advance(5_000);
    expect(fired).toEqual([65_000]);
  });

  it("`every` fires once per interval of clock time; watch holds keep it running without input", () => {
    const { time, tracker, clock } = setup();
    const samples: number[] = [];
    clock.start();
    const end = tracker.watch();
    clock.every(1_000, () => samples.push(clock.elapsed()));
    time.advance(30_000);
    end();
    expect(samples).toHaveLength(30);
    expect(samples[0]).toBeGreaterThanOrEqual(1_000);
  });

  it("a scale speeds the clock up (playtests) and stop() freezes it", () => {
    const { time, platform, clock } = setup(10);
    clock.start();
    time.advance(6_000);
    platform.input();
    expect(clock.elapsed()).toBe(60_000);
    clock.stop();
    time.advance(5_000);
    expect(clock.elapsed()).toBe(60_000);
    expect(clock.running).toBe(false);
  });

  it("pause() holds the clock and every due callback; resume() continues from where it stopped", () => {
    const { time, platform, clock } = setup(2);
    const fired: number[] = [];
    clock.start();
    clock.at(6_000, () => fired.push(clock.elapsed()));
    time.advance(2_000);
    expect(clock.elapsed()).toBe(4_000);
    clock.pause();
    expect(clock.paused).toBe(true);
    for (let k = 0; k < 20; k++) {
      time.advance(1_000);
      platform.input(); // active the whole time: only the pause holds the clock
    }
    expect(clock.elapsed()).toBe(4_000);
    expect(fired).toEqual([]);
    clock.resume();
    expect(clock.elapsed()).toBe(4_000);
    time.advance(1_000);
    expect(clock.elapsed()).toBe(6_000);
    expect(fired).toEqual([6_000]);
    expect(clock.scale).toBe(2);
  });

  it("a pause during idle time costs nothing twice", () => {
    const { time, platform, clock } = setup();
    clock.start();
    time.advance(5_000);
    clock.pause();
    time.advance(30_000); // idle and paused
    platform.input();
    clock.resume();
    time.advance(1_000);
    expect(clock.elapsed()).toBe(6_000);
  });

  it("`late` callbacks run after the others due at the same clock time, and a pause in between holds them", () => {
    const { time, clock } = setup();
    const fired: string[] = [];
    clock.start();
    clock.at(1_000, () => fired.push("late"), { late: true });
    clock.at(1_000, () => {
      fired.push("first");
      clock.pause();
    });
    time.advance(1_000);
    expect(fired).toEqual(["first"]);
    clock.resume();
    expect(fired).toEqual(["first", "late"]);
  });
});
