import { describe, expect, it, vi } from "vitest";
import dev from "../../public/research.config.json";
import research from "../../deploy/research.config.json";
import { TIMES } from "../shift/shift.ts";
import { STAND_S } from "./validate.ts";
import { HIGH, freeBeforeOffice, nearestToMessage, playShift } from "../shift/testing.ts";
import { BEFORE_STOP_S, MESSAGE_S, QUIET_S } from "./quiet.ts";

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
        expect(e.payload.lateMs, e.payload.id).toBeLessThan(QUIET_S * 1000); // one quiet period at most
        const stop = r.events.find((x) => x.t >= e.t && (x.type === "fare_end" || x.type === "fare_start"))!;
        expect(stop.t - e.t, e.payload.id).toBeGreaterThanOrEqual(BEFORE_STOP_S * 1000 - 100);
      }
      expect(seen).toHaveLength(12);
      const free = freeBeforeOffice(r.events);
      expect(Object.keys(free)).toEqual(["3", "6", "9"]);
      for (const ms of Object.values(free)) expect(ms).toBeGreaterThanOrEqual(QUIET_S * 1000);
      expect(nearestToMessage(r.events)).toBeGreaterThanOrEqual(MESSAGE_S * 1000 - 50);
    },
  );

  it("the free time around a message is the window in which the map's openings are compared", () => {
    for (const config of [dev, research]) expect(config.messageWindowMs).toBe(MESSAGE_S * 1000);
    expect(STAND_S).toEqual({ leaves: TIMES.walkOut, boards: TIMES.boarding });
  });

  it("the question can be answered before the cab stops", () => {
    expect(BEFORE_STOP_S).toBeLessThan(QUIET_S);
    expect(BEFORE_STOP_S * 1000).toBeGreaterThanOrEqual(8_000);
  });
});
