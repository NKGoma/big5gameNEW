import { beforeAll, describe, expect, it } from "vitest";
import { WALL, nearestRoad } from "../city/geometry.ts";
import { DINER, FARES, OFFICES, START, drivePath, farePlan, itemWays, placeAt, routePath, type Path } from "../city/plan.ts";
import { createPilot } from "../debug/pilot.ts";
import { momentOf } from "../script/script.ts";
import { CAR, NO_INPUT, STEP_S, forwardSpeed, newCar, speedOf, stepCar, type Input } from "./car.ts";
import { TRAFFIC_SPEED, vehicleAhead, type Vehicle } from "./traffic.ts";
import { createStepper, createWorld, stepWorld, stopped, type World } from "./world.ts";

const run = (w: World, s: number, input: Partial<Input> = {}, each?: () => void) => {
  Object.assign(w.input, NO_INPUT, input);
  for (let i = 0; i < s / STEP_S; i++) {
    stepWorld(w);
    each?.();
  }
};

/** Drives a path with the keys; returns the seconds it took. */
export function driveAlong(w: World, path: Path, limit = 90): number {
  const pilot = createPilot(path);
  const end = path.pts[path.pts.length - 1]!;
  const t0 = w.t;
  while (w.t - t0 < limit && Math.hypot(w.car.x - end.x, w.car.y - end.y) > 100) {
    Object.assign(w.input, pilot(w.car));
    stepWorld(w);
  }
  return w.t - t0;
}

/** Is any person inside the cab's outline? */
const touched = (w: World) =>
  w.walkers.some((p) => {
    const dx = p.x - w.car.x;
    const dy = p.y - w.car.y;
    const c = Math.cos(w.car.heading);
    const s = Math.sin(w.car.heading);
    return Math.abs(dx * c + dy * s) < CAR.length / 2 + 8 && Math.abs(-dx * s + dy * c) < CAR.width / 2 + 8;
  });

describe("driving", () => {
  let w: World;
  beforeAll(() => {
    w = createWorld(placeAt({ from: "31", to: "41", f: 0.1 }));
    w.traffic.length = 0;
  });

  it("gathers speed, then a small boost comes in on a straight road", () => {
    run(w, 0.5, { up: true });
    expect(speedOf(w.car)).toBeGreaterThan(120);
    run(w, 2, { up: true });
    const cruising = forwardSpeed(w.car);
    expect(cruising).toBeGreaterThan(CAR.topSpeed * 0.8);
    run(w, 1.4, { up: true });
    expect(w.car.boost).toBeGreaterThan(0.2);
    expect(forwardSpeed(w.car)).toBeGreaterThan(cruising);
    expect(forwardSpeed(w.car)).toBeLessThanOrEqual(CAR.topSpeed + CAR.boostSpeed);
  });

  it("rolls out gently, brakes harder, then reverses", () => {
    const v0 = forwardSpeed(w.car);
    run(w, 0.4);
    expect(v0 - forwardSpeed(w.car)).toBeLessThan(120);
    run(w, 0.5, { down: true });
    expect(forwardSpeed(w.car)).toBeLessThan(v0 - 350);
    run(w, 1.5, { down: true });
    expect(forwardSpeed(w.car)).toBeLessThan(-80);
  });

  it("slides in a handbrake turn, and the slide dies out", () => {
    const c = createWorld(placeAt({ from: "31", to: "41", f: 0.1 }));
    c.traffic.length = 0;
    run(c, 2, { up: true });
    run(c, 0.35, { up: true, right: true });
    const plain = Math.abs(c.car.slide);
    run(c, 0.3, { right: true, handbrake: true });
    expect(Math.abs(c.car.slide)).toBeGreaterThan(Math.max(60, plain));
    run(c, 1.5);
    expect(Math.abs(c.car.slide)).toBeLessThan(10);
  });

  it("a tap is a small correction, holding the key a full corner, the handbrake a tight one that keeps its speed", () => {
    // far from any street: no walls and no lane keeping
    const at = (keys: (t: number) => Partial<Input>, seconds: number) => {
      const c = newCar(-9e5, -9e5, 0);
      c.vx = CAR.topSpeed;
      let quarter = Infinity;
      for (let t = 0; t < seconds; t += STEP_S) {
        stepCar(c, { ...NO_INPUT, ...keys(t) }, STEP_S);
        if (c.heading >= Math.PI / 2) quarter = Math.min(quarter, t);
      }
      return { c, quarter };
    };
    const tap = at((t) => ({ up: true, right: t < 0.06 }), 0.6);
    expect(tap.c.heading).toBeGreaterThan(0.02);
    expect(tap.c.heading).toBeLessThan(0.07);
    expect(at(() => ({ up: true, right: true }), 1.2).quarter).toBeLessThan(1);
    const drift = at((t) => ({ right: t < 0.6, handbrake: t < 0.6, up: t >= 0.6 }), 1.4);
    expect(drift.quarter).toBeLessThan(0.7);
    expect(speedOf(drift.c)).toBeGreaterThan(300);
  });

  it("the same drive at any frame rate", () => {
    const end = (frame: number) => {
      const x = createWorld(placeAt(START));
      const step = createStepper(x, 1);
      x.input.up = true;
      for (let t = 0; t < 4 - 1e-9; t += frame) step(frame);
      return x;
    };
    const a = end(1 / 60);
    const b = end(1 / 8);
    expect(Math.abs(a.car.x - b.car.x) + Math.abs(a.car.y - b.car.y)).toBeLessThan(6);
  });
});

/** No two vehicles of a loop stand in one another. */
const apart = (w: World) => {
  for (const v of w.traffic) {
    const a = vehicleAhead(v);
    if (v.on && a !== v) expect(Math.hypot(v.x - a.x, v.y - a.y)).toBeGreaterThan(Math.min(v.halfLength, a.halfLength) * 1.6);
  }
};

describe("the other cars and the lights", () => {
  /** The cab stands at a crossing's street; the lamp shows red up and down the map for `redS` seconds. */
  const atRed = (busy: boolean) => {
    const w = createWorld(placeAt({ from: "32", to: "42", f: 0.72 }));
    w.busy = busy;
    let redUp = true;
    w.lamp = (node, from) => ((node[0] === from[0]) === redUp ? "red" : "green");
    return { w, turn: () => (redUp = !redUp) };
  };
  it.each([false, true])("cars stop behind the line at red and queue (busy: %s), then drive on at green", (busy) => {
    const { w, turn } = atRed(busy);
    const line = (v: Vehicle) =>
      v.lines.map((l) => {
        const L = v.loop.length;
        const d = l.s - (v.s0 + w.t * TRAFFIC_SPEED - v.delay + v.halfLength);
        return { l, d: ((((d + L / 2) % L) + L) % L) - L / 2 };
      });
    run(w, 14, {}, () => {});
    const near = w.traffic.filter((v) => v.on && Math.hypot(v.x - w.car.x, v.y - w.car.y) < 1300);
    const waiting = near.filter((v) => v.braking > 0.5);
    expect(waiting.length).toBeGreaterThan(busy ? 3 : 1);
    // nobody waits beyond a line, and everybody first in the queue is close to it
    expect(waiting.some((v) => line(v).some((x) => x.d > -5 && x.d < 14))).toBe(true);
    for (const v of near) for (const x of line(v)) if (x.l.node[0] === x.l.from[0]) expect(x.d > -17 && x.d < -5).toBe(false);
    apart(w);
    turn();
    const was = waiting.map((v) => ({ v, x: v.x, y: v.y }));
    run(w, 5);
    const moved = was.filter(({ v, x, y }) => Math.hypot(v.x - x, v.y - y) > 200);
    expect(moved.length).toBeGreaterThan(waiting.length / 2);
    apart(w);
  });
});

describe("nothing can go wrong (guardrail 5)", () => {
  it("a minute of driving into walls: soft bounces, never through, never stuck", () => {
    const w = createWorld(placeAt({ from: "12", to: "13", f: 0.3 }));
    let bounces = 0;
    w.onBounce = () => bounces++;
    let far = 0;
    const keys: Partial<Input>[] = [
      { up: true, left: true },
      { up: true },
      { up: true, right: true, handbrake: true },
      { down: true, left: true },
      { up: true, right: true },
    ];
    for (let k = 0; k < 30; k++)
      run(w, 2, keys[k % keys.length], () => {
        far = Math.max(far, nearestRoad(w.car.x, w.car.y)!.d);
      });
    expect(bounces).toBeGreaterThan(3);
    expect(far).toBeLessThan(WALL + 1);
    const at = { x: w.car.x, y: w.car.y };
    run(w, 1.5, { up: true });
    run(w, 1, { down: true });
    run(w, 2, { up: true, left: true });
    expect(Math.hypot(w.car.x - at.x, w.car.y - at.y)).toBeGreaterThan(30);
  });

  it("nobody is ever touched, even when driving along the pavement with the foot down", () => {
    const w = createWorld(placeAt({ from: "21", to: "31", f: 0.05 }));
    w.traffic.length = 0;
    let hops = 0;
    const path = drivePath({ from: "21", to: "31", f: 0.05 }, ["31", "41", "51"], { from: "51", to: "52", f: 0.8 });
    // on the pavement: the path moved 100 to the right
    const walk: Path = {
      ...path,
      pts: path.pts.map((p, i) => {
        const a = path.pts[Math.max(0, i - 1)]!;
        const b = path.pts[Math.min(path.pts.length - 1, i + 1)]!;
        const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        return { x: p.x - ((b.y - a.y) / l) * 85, y: p.y + ((b.x - a.x) / l) * 85 };
      }),
    };
    const pilot = createPilot(walk);
    for (let i = 0; i < 25 / STEP_S; i++) {
      Object.assign(w.input, pilot(w.car));
      stepWorld(w);
      if (i % 4 === 0) {
        expect(touched(w)).toBe(false);
        hops = Math.max(hops, w.walkers.filter((p) => p.hop > 0.5).length);
      }
    }
    expect(hops).toBeGreaterThan(0);
  });

  it("traffic waits behind the cab instead of hitting it, and goes on when the way is free", () => {
    const w = createWorld(placeAt({ from: "31", to: "41", f: 0.5 }));
    // parked in the right lane
    const right = w.car.heading + Math.PI / 2;
    w.car.x += Math.cos(right) * 37;
    w.car.y += Math.sin(right) * 37;
    let bumps = 0;
    w.onBump = () => bumps++;
    run(w, 20);
    expect(bumps).toBe(0);
    const waiting = w.traffic.filter((v) => v.delay > 100);
    expect(waiting.length).toBeGreaterThan(0);
    apart(w);
    w.car.x += 6000;
    run(w, 40);
    expect(Math.max(...waiting.map((v) => v.delay))).toBeLessThan(20 * TRAFFIC_SPEED);
  });
});

describe("the whole shift can be driven", () => {
  it.each([3, 6, 9])("after fare %i the way past the lost-and-found office takes about 15 s more on an empty street", (fare) => {
    const from = farePlan(fare).destination;
    const next = farePlan(fare + 1);
    const office = OFFICES.find((o) => o.id === momentOf(fare, "forgotten_item")!.office)!;
    const ways = itemWays(from, next.approach, next.pickup, office);
    const drive = (path: Path) => {
      const w = createWorld(placeAt(from));
      w.traffic.length = 0;
      return driveAlong(w, path);
    };
    const extra = drive(ways.viaOffice) - drive(ways.direct);
    console.info(`fare ${fare}: past the office +${extra.toFixed(1)} s`);
    expect(extra).toBeGreaterThan(8);
    expect(extra).toBeLessThan(20);
  });

  it.each(["known", "new"] as const)(
    "by the %s routes: under 100 s per fare with its approach, the diner within 45 s",
    (which) => {
      {
        const w = createWorld(placeAt(START));
        let at = START;
        const times: number[] = [];
        for (const f of FARES) {
          let t = driveAlong(w, drivePath(at, f.approach, f.pickup));
          t += driveAlong(w, routePath(f, f.other ? which : "known"));
          times.push(t);
          at = f.destination;
          if (f.toDiner) {
            const d = driveAlong(w, drivePath(at, f.toDiner, DINER));
            expect(d, `diner after ${f.fare}`).toBeLessThan(45);
            at = DINER;
          }
        }
        for (const t of times) {
          expect(t).toBeGreaterThan(40);
          expect(t).toBeLessThan(100);
        }
        w.hold = true;
        run(w, 2);
        expect(stopped(w)).toBe(true);
      }
    },
    20_000,
  );
});
