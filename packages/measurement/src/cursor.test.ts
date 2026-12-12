import { describe, expect, it } from "vitest";
import { CursorSampler, decodeCursorBatch, type CursorBatch, type CursorPoint } from "./cursor.ts";
import { FakeTime } from "./testing.ts";

function make(opts: { hz?: number } = {}) {
  const time = new FakeTime();
  let pos: CursorPoint | null = { x: 0.5, y: 0.5 };
  let active = true;
  const batches: CursorBatch[] = [];
  const sampler = new CursorSampler({
    hz: opts.hz ?? 30,
    timers: time,
    now: () => time.t,
    position: () => pos,
    active: () => active,
    onBatch: (b) => batches.push(b),
  });
  return {
    time,
    sampler,
    batches,
    move: (p: CursorPoint | null) => (pos = p),
    setActive: (a: boolean) => (active = a),
    samples: () => batches.flatMap(decodeCursorBatch),
  };
}

describe("CursorSampler (wind traveller PRD §9)", () => {
  it("samples at 30 Hz (± 10%) while active and the pointer is inside the canvas", () => {
    const c = make();
    c.sampler.start();
    c.time.advance(10_000);
    c.sampler.stop();
    const n = c.samples().length;
    expect(n).toBeGreaterThanOrEqual(270);
    expect(n).toBeLessThanOrEqual(330);
  });

  it("sends batches at most once per 5 s, delta-encoded, and decodes back to the positions", () => {
    const c = make();
    c.sampler.start();
    let x = 0.1;
    for (let k = 0; k < 300; k++) {
      c.move({ x: (x += 0.002), y: 0.25 });
      c.time.advance(1000 / 30);
    }
    c.sampler.stop();
    expect(c.batches.length).toBeGreaterThanOrEqual(2);
    expect(c.batches.length).toBeLessThanOrEqual(3);
    for (let k = 1; k < c.batches.length; k++) expect(c.batches[k]!.t0 - c.batches[k - 1]!.t0).toBeGreaterThanOrEqual(5_000);
    const first = c.batches[0]!;
    expect(first.dt[0]).toBe(0);
    expect(first.x.slice(1).every((d) => d >= 0 && d <= 30)).toBe(true); // small differences, not positions
    const s = c.samples();
    expect(s.at(-1)!.x).toBeCloseTo(x, 3);
    expect(s.every((p) => p.y === 0.25)).toBe(true);
  });

  it("takes no samples while the tab is hidden or unfocused, or the pointer is outside the canvas", () => {
    const c = make();
    c.sampler.start();
    c.setActive(false);
    c.time.advance(3_000);
    c.setActive(true);
    c.move(null);
    c.time.advance(3_000);
    c.move({ x: 1.2, y: 0.5 }); // outside the box
    c.time.advance(1_000);
    c.sampler.stop();
    expect(c.samples()).toEqual([]);
  });

  it("is silent when never started (cursor consent declined)", () => {
    const c = make();
    c.time.advance(10_000);
    c.sampler.flush();
    expect(c.batches).toEqual([]);
    expect(c.sampler.running).toBe(false);
  });
});
