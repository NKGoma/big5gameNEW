import { DOCK_IDS, GameEventSchema, type AnyGameEvent } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { startedSession } from "../../test/fixtures.ts";
import { createBoatStore } from "./boat.ts";
import { docksAlphabetical } from "./docks.ts";
import {
  EDGES,
  NODES,
  nodePoint,
  SAIL_SPEED,
  dist,
  locPoint,
  nodeDistance,
  pointAlong,
  route,
  snapToCanal,
  travelMs,
} from "./graph.ts";

const ofType = <T extends AnyGameEvent["type"]>(events: readonly AnyGameEvent[], t: T) =>
  events.filter((e) => e.type === t) as Extract<AnyGameEvent, { type: T }>[];

describe("the canal graph (PRD §4.2)", () => {
  it("connects every dock, and every dock is the same distance from the square", () => {
    const fromSquare = DOCK_IDS.filter((d) => d !== "square").map((d) => nodeDistance("square", d));
    for (const d of fromSquare) {
      expect(Number.isFinite(d)).toBe(true);
      expect(d).toBeCloseTo(fromSquare[0]!, 5);
    }
    for (const [a, b] of EDGES) expect(dist(nodePoint(a), nodePoint(b))).toBeGreaterThan(0);
  });

  it("travel time depends only on the path length, at a fixed speed: identical routes take identical time", () => {
    for (const a of DOCK_IDS)
      for (const b of DOCK_IDS) {
        const r1 = route({ node: a }, { node: b });
        const r2 = route({ node: a }, { node: b });
        expect(travelMs(r1.length)).toBe(travelMs(r2.length));
        expect(travelMs(r1.length)).toBe(Math.round((r1.length / SAIL_SPEED) * 1000));
        // the way back is as long as the way there
        expect(route({ node: b }, { node: a }).length).toBeCloseTo(r1.length, 12);
        expect(r1.length).toBeCloseTo(nodeDistance(a, b), 12);
      }
    // same length, same time, whatever the place
    const lanterns = route({ node: "square" }, { node: "lanterns" });
    const picnic = route({ node: "square" }, { node: "picnic" });
    expect(travelMs(lanterns.length)).toBe(travelMs(picnic.length));
  });

  it("the boat follows the route: it starts at the start, ends at the destination, and never leaves the canals", () => {
    const r = route({ node: "lanterns" }, { node: "picnic" });
    const ms = travelMs(r.length);
    expect(pointAlong(r, 0)).toEqual(NODES.lanterns);
    expect(dist(pointAlong(r, ms), NODES.picnic)).toBeLessThan(1e-4); // within a ms of sailing
    for (let t = 0; t <= ms; t += 250) expect(snapToCanal(pointAlong(r, t))!.d).toBeLessThan(1e-9);
  });

  it("a tap on the water snaps to the nearest canal point; taps far from any canal are ignored", () => {
    const near = snapToCanal({ x: NODES.square.x + 0.01, y: NODES.square.y + 0.005 }, 0.04)!;
    expect(near.d).toBeLessThan(0.04);
    expect(snapToCanal({ x: 0.99, y: 0.6 }, 0.04)).toBeNull();
    const mid = snapToCanal(locPoint({ edge: 3, t: 0.5 }))!;
    expect(mid.loc).toEqual({ edge: 3, t: 0.5 });
  });

  it("the keyboard list is alphabetical", () => {
    expect(docksAlphabetical()).toEqual(["boat_pond", "lanterns", "railway", "music", "painting", "picnic", "square"]);
    expect(docksAlphabetical(DOCK_IDS)).toEqual([
      "boat_pond",
      "lanterns",
      "lily_pond",
      "railway",
      "music",
      "painting",
      "picnic",
      "square",
      "willow_bend",
    ]);
  });
});

describe("the boat", () => {
  function setup() {
    const s = startedSession();
    const arrived: string[] = [];
    let holds = 0;
    const boat = createBoatStore({
      logger: s.session.logger,
      now: () => s.session.now(),
      timers: s.time,
      watch: () => {
        holds++;
        return () => holds--;
      },
      onArrive: (d) => arrived.push(d),
    });
    return { ...s, boat, arrived, holds: () => holds };
  }

  it("sails from the square to a dock in exactly the travel time, logging dock_leave, sail_to and dock_arrive", () => {
    const { boat, time, events, arrived, holds } = setup();
    boat.getState().sailTo({ dock: "lanterns" }, "tap");
    const sail = ofType(events(), "sail_to")[0]!.payload;
    expect(sail).toMatchObject({ destinationId: "lanterns", source: "tap" });
    expect(sail.travelMs).toBe(travelMs(nodeDistance("square", "lanterns")));
    expect(holds()).toBe(1);
    time.advance(sail.travelMs - 1);
    expect(boat.getState().docked).toBeNull();
    time.advance(1);
    expect(boat.getState().docked).toBe("lanterns");
    expect(arrived).toEqual(["lanterns"]);
    expect(holds()).toBe(0);
    expect(
      events()
        .map((e) => e.type)
        .filter((t) => t.startsWith("dock") || t === "sail_to"),
    ).toEqual(["dock_leave", "sail_to", "dock_arrive"]);
    for (const e of events()) expect(GameEventSchema.safeParse(e).success).toBe(true);
  });

  it("can change course mid-way: the new route starts where the boat is; only the last destination is reached", () => {
    const { boat, time, events, arrived, holds } = setup();
    boat.getState().sailTo({ dock: "lanterns" }, "tap");
    time.advance(2000);
    const p = boat.getState().position();
    boat.getState().sailTo({ dock: "picnic" }, "keyboard");
    expect(holds()).toBe(1);
    const second = ofType(events(), "sail_to")[1]!.payload;
    expect(second.source).toBe("keyboard");
    expect(boat.getState().voyage!.route.points[0]!.x).toBeCloseTo(p.x, 9);
    time.advance(second.travelMs);
    expect(arrived).toEqual(["picnic"]);
    expect(ofType(events(), "dock_leave")).toHaveLength(1); // left the square once
  });

  it("a canal point is a destination too; sailing to the dock the boat is at does nothing", () => {
    const { boat, time, events } = setup();
    boat.getState().sailTo({ dock: "square" }, "tap");
    expect(ofType(events(), "sail_to")).toHaveLength(0);
    const target = snapToCanal({ x: 0.5, y: 0.15 })!;
    boat.getState().sailTo({ point: target.loc }, "tap");
    const sail = ofType(events(), "sail_to")[0]!.payload;
    expect(sail.destinationId).toMatch(/^canal:\d+,\d+$/);
    time.advance(sail.travelMs);
    expect(boat.getState().docked).toBeNull();
    expect(ofType(events(), "dock_arrive")).toHaveLength(0);
  });
});
