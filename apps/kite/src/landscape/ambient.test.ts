import { LANDSCAPES } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { IDLE_LOOP_MS, STEP_MS, SWAY_LOOP_MS, ambientAt, flyersIn, idlePhase } from "./ambient.ts";
import { WONDERS } from "../camera/subjects.ts";
import { BONUS, subjectsOf, wondersOf } from "../camera/subjects.ts";
import { PARALLAX, aimFor, bestInFrame } from "../camera/camera.ts";

/** The loops' common period (ms): every walker's loop (80, 90, 100, 120 s), the sway and the step divide it. */
const PERIOD = 25_200_000;

describe("a living island, stationary over time (photo journey spec §4)", () => {
  it("3–5 other kite flyers, two walkers and a picnic in every landscape", () => {
    for (const l of LANDSCAPES) {
      expect(flyersIn(l)).toBeGreaterThanOrEqual(3);
      expect(flyersIn(l)).toBeLessThanOrEqual(5);
      const kinds = ambientAt(l, 0).map((f) => f.kind);
      expect(kinds.filter((k) => k === "walker")).toHaveLength(2);
      expect(kinds.filter((k) => k === "picnic")).toHaveLength(1);
    }
  });

  it("the same figures, the same density at every moment (matched offsets over a whole session)", () => {
    for (const l of LANDSCAPES) {
      const at0 = ambientAt(l, 0);
      for (let t = 0; t <= 20 * 60_000; t += 7_919) {
        const now = ambientAt(l, t);
        expect(now.map((f) => [f.id, f.kind])).toEqual(at0.map((f) => [f.id, f.kind]));
        for (const f of now) {
          expect(f.x).toBeGreaterThanOrEqual(0);
          expect(f.x).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("only fixed loops: the state repeats with each loop's period, never drifts", () => {
    expect(PERIOD % SWAY_LOOP_MS).toBe(0);
    expect(PERIOD % STEP_MS).toBe(0);
    for (const l of LANDSCAPES)
      for (const t of [0, 12_345, 301_000, 999_999]) {
        const a = ambientAt(l, t);
        const b = ambientAt(l, t + PERIOD);
        for (const [k, f] of a.entries()) {
          expect(b[k]!.x).toBeCloseTo(f.x, 6);
          expect(b[k]!.y).toBeCloseTo(f.y, 6);
        }
      }
  });

  it("other kites, flyers and picnics keep clear of the player's kite and flyer (the middle), at any viewpoint", () => {
    for (const l of LANDSCAPES)
      for (const k of ambientAt(l, 0).filter((f) => f.kind !== "walker"))
        for (const view of [0, 1, 2]) {
          const x = k.x - (view - 1) * PARALLAX * k.depth;
          expect(Math.abs(x - 0.5), `${l} ${k.id} at viewpoint ${view}`).toBeGreaterThan(0.05);
        }
  });

  it("takes nothing but the landscape and the time: it cannot react to the weather or the player", () => {
    // the signature is the guarantee; this pins it
    expect(ambientAt.length).toBeLessThanOrEqual(3);
  });

  it("every wonder has an idle animation on a fixed loop: the same phase one loop later, at every moment", () => {
    for (const w of WONDERS) {
      const loop = IDLE_LOOP_MS[w.id]!;
      expect(loop, w.id).toBeGreaterThan(0);
      expect(PERIOD % loop).toBe(0);
      for (const t of [0, 1_234, 98_765, 1_000_000]) expect(idlePhase(w.id, t + loop)).toBeCloseTo(idlePhase(w.id, t), 6);
      expect(idlePhase(w.id, 4_321, true)).toBe(0);
    }
  });

  it("with reduced motion nobody moves", () => {
    for (const l of LANDSCAPES) expect(ambientAt(l, 54_321, true)).toEqual(ambientAt(l, 0, true));
  });
});

describe("bonus subjects (photo journey spec §4)", () => {
  it("three per landscape, always there, each can be framed, and none steals a wonder's frame", () => {
    for (const l of LANDSCAPES) {
      const bonus = BONUS.filter((b) => b.landscape === l);
      expect(bonus).toHaveLength(3);
      for (const b of bonus) {
        const aim = aimFor(b);
        expect(aim, b.id).not.toBeNull();
        expect(bestInFrame(subjectsOf(l), aim!.kite, aim!.viewpoint)?.subject.id, b.id).toBe(b.id);
      }
      for (const w of wondersOf(l)) {
        const aim = aimFor(w)!;
        expect(bestInFrame(subjectsOf(l), aim.kite, aim.viewpoint)?.subject.id, w.id).toBe(w.id);
      }
    }
  });
});
