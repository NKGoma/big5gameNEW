import { describe, expect, it, vi } from "vitest";
import { HIGH, playShift } from "../shift/testing.ts";
import { BEFORE_STOP_S, QUIET_S } from "./quiet.ts";

vi.setConfig({ testTimeout: 90_000 }); // whole shifts

describe("Robin's events and the driver's speed", () => {
  // the shift takes 30 minutes the one way and 23 the other
  it.each([
    ["slow", 260, HIGH],
    ["flat out", 700, { ...HIGH, pick: () => "known" }], // the least room of all: the short way and every stop of fare 8
  ] as [string, number, typeof HIGH][])(
    "a %s driver meets every event on its own fare, a few seconds late at most",
    (_, topSpeed, policy) => {
      const r = playShift({ ...policy, habits: (f) => ({ ...policy.habits(f), topSpeed }) });
      expect(r.done).toBe(true);
      let fare = 0;
      const seen: string[] = [];
      for (const e of r.events) {
        if (e.type === "phase_start" && e.payload.phase === "fare") fare = Number(e.payload.index);
        if (e.type !== "robin_event_shown") continue;
        seen.push(e.payload.id);
        expect(fare, e.payload.id).toBe(e.payload.fare);
        expect(e.payload.lateMs, e.payload.id).toBeLessThan(6_000);
        const stop = r.events.find((x) => x.t >= e.t && (x.type === "fare_end" || x.type === "fare_start"))!;
        expect(stop.t - e.t, e.payload.id).toBeGreaterThanOrEqual(BEFORE_STOP_S * 1000 - 100);
      }
      expect(seen).toHaveLength(12);
    },
  );

  it("the question can be answered before the cab stops", () => {
    expect(BEFORE_STOP_S).toBeLessThan(QUIET_S);
    expect(BEFORE_STOP_S * 1000).toBeGreaterThanOrEqual(8_000);
  });
});
