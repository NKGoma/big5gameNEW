import { describe, expect, it } from "vitest";
import { startedSession } from "../../test/fixtures.ts";
import { START_POINT, VIEW_MOVE_MS, clampSky, createFlight, ease, glideMs } from "./flight.ts";

function setup(hanging = false) {
  const { session, time, platform, events } = startedSession();
  const flight = createFlight({
    logger: session.logger,
    now: () => session.now(),
    timers: time,
    watch: () => session.activity.watch(),
    hanging: () => hanging,
    landscape: "meadow",
  });
  return { session, time, platform, events, flight };
}

describe("flying (PRD §5.2–5.3)", () => {
  it("a glide's duration depends on the distance only, along one fixed curve", () => {
    expect(glideMs(START_POINT, START_POINT)).toBe(900);
    expect(glideMs({ x: 0, y: 0 }, { x: 1, y: 0 })).toBe(3100);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(0.5)).toBe(0.5);
    expect(clampSky({ x: -1, y: 2 })).toEqual({ x: 0.06, y: 0.9 });
  });

  it("a glide is watched: no idle during it, and it ends at the target", () => {
    const { session, time, flight, events } = setup();
    session.activity.setIdleThreshold(500);
    flight.target({ x: 0.9, y: 0.1 });
    const ms = glideMs(START_POINT, { x: 0.9, y: 0.1 });
    time.advance(ms - 1);
    expect(session.activity.isActive()).toBe(true);
    expect(flight.getState().glide).not.toBeNull();
    time.advance(1);
    expect(flight.getState().glide).toBeNull();
    expect(flight.getState().position(session.now())).toEqual({ x: 0.9, y: 0.1 });
    time.advance(600);
    expect(session.activity.isActive()).toBe(false);
    expect(events().find((e) => e.type === "kite_target")?.payload).toEqual({ x: 0.9, y: 0.1, glideMs: ms });
  });

  it("while the kite hangs, targets do nothing and are not logged as targets", () => {
    const { flight, events } = setup(true);
    flight.target({ x: 0.2, y: 0.2 });
    expect(flight.getState().glide).toBeNull();
    expect(events().some((e) => e.type === "kite_target")).toBe(false);
  });

  it("viewpoints: a short watched pan, logged once; the view eases between them", () => {
    const { time, flight, events, session } = setup();
    flight.moveTo(2);
    flight.moveTo(1); // ignored while moving
    expect(flight.getState().moving?.to).toBe(2);
    time.advance(VIEW_MOVE_MS / 2);
    expect(flight.getState().viewAt(session.now())).toBeCloseTo(1); // halfway from 0 to 2
    time.advance(VIEW_MOVE_MS / 2);
    expect(flight.getState().viewpoint).toBe(2);
    expect(flight.getState().viewAt(session.now())).toBe(2);
    expect(
      events()
        .filter((e) => e.type === "viewpoint_move")
        .map((e) => e.payload),
    ).toEqual([{ from: 0, to: 2 }]);
  });
});
