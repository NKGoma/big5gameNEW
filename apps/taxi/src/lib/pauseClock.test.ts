import { FakeTime } from "@little-worlds/measurement/testing";
import { describe, expect, it } from "vitest";
import { createPauseClock } from "./pauseClock.ts";

describe("the game's own time", () => {
  it("stands still during a pause, and so does every timer", () => {
    const time = new FakeTime();
    const clock = createPauseClock(time, () => time.clock.now());
    const fired: string[] = [];
    clock.timers.setTimeout(() => fired.push(`once at ${clock.now()}`), 1000);
    const beat = clock.timers.setInterval(() => fired.push(`beat at ${clock.now()}`), 400);
    time.advance(500);
    clock.pause();
    time.advance(60_000);
    expect(clock.now()).toBe(500);
    expect(fired).toEqual(["beat at 400"]);
    expect(clock.resume()).toBe(60_000);
    time.advance(500);
    expect(fired).toEqual(["beat at 400", "beat at 800", "once at 1000"]);
    clock.timers.clearInterval(beat);
    clock.pause();
    clock.timers.setTimeout(() => fired.push("set while paused"), 10);
    time.advance(1000);
    expect(fired).toHaveLength(3);
    clock.resume();
    time.advance(10);
    expect(fired.at(-1)).toBe("set while paused");
  });
});
