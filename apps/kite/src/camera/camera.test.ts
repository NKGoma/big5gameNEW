import { LANDSCAPES } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { FRAME_H, FRAME_W, IN_FRAME_MIN, aimFor, bestInFrame, frameBox, inFramePct, keyboardAim, subjectBox } from "./camera.ts";
import { WONDERS, wondersOf } from "./subjects.ts";

describe("the viewfinder (photo journey spec §3)", () => {
  it("is a fixed rectangle beneath the kite, inside the view", () => {
    for (const kite of [
      { x: 0.5, y: 0.3 },
      { x: 0.06, y: 0.9 },
      { x: 0.94, y: 0.08 },
    ]) {
      const f = frameBox(kite);
      expect(f.w).toBe(FRAME_W);
      expect(f.h).toBe(FRAME_H);
      expect(f.x).toBeGreaterThanOrEqual(0);
      expect(f.x + f.w).toBeLessThanOrEqual(1);
      expect(f.y + f.h).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  it("counts the share of the subject inside the frame", () => {
    const frame = { x: 0, y: 0, w: 1, h: 1 };
    expect(inFramePct({ x: 0.2, y: 0.2, w: 0.1, h: 0.1 }, frame)).toBeCloseTo(1);
    expect(inFramePct({ x: 0.95, y: 0.2, w: 0.1, h: 0.1 }, frame)).toBeCloseTo(0.5);
    expect(inFramePct({ x: 2, y: 2, w: 0.1, h: 0.1 }, frame)).toBe(0);
  });

  it("Snap takes a photo only with a subject at least 60% in frame", () => {
    const windmill = WONDERS.find((w) => w.id === "windmill")!;
    const aim = aimFor(windmill)!;
    expect(bestInFrame(wondersOf("meadow"), aim.kite, aim.viewpoint)?.subject.id).toBe("windmill");
    // slide the kite sideways until the windmill is just under and just over the threshold
    let below = false;
    let above = false;
    for (let dx = 0; dx < 0.3; dx += 0.002) {
      const kite = { x: aim.kite.x + dx, y: aim.kite.y };
      const pct = inFramePct(subjectBox(windmill, aim.viewpoint), frameBox(kite));
      const got = bestInFrame([windmill], kite, aim.viewpoint);
      if (pct >= IN_FRAME_MIN) {
        above = true;
        expect(got?.subject.id).toBe("windmill");
      } else {
        below = true;
        expect(got).toBeNull();
      }
    }
    expect(below && above).toBe(true);
  });

  it("a hidden subject (under the mist) cannot be photographed", () => {
    const w = WONDERS[0]!;
    const aim = aimFor(w)!;
    expect(bestInFrame([w], aim.kite, aim.viewpoint, new Set([w.id]))).toBeNull();
  });

  it("every wonder can be framed from some viewpoint, and the two of a landscape never share one frame", () => {
    for (const l of LANDSCAPES) {
      const ws = wondersOf(l);
      expect(ws).toHaveLength(2);
      for (const w of ws) {
        const aim = aimFor(w);
        expect(aim, w.id).not.toBeNull();
        const other = ws.find((o) => o !== w)!;
        expect(inFramePct(subjectBox(other, aim!.viewpoint), frameBox(aim!.kite))).toBeLessThan(IN_FRAME_MIN);
      }
    }
  });

  it("every wonder can be framed with the arrow keys alone (the marker's grid)", () => {
    for (const w of WONDERS) {
      const k = keyboardAim(w);
      expect(k, w.id).not.toBeNull();
      expect(bestInFrame(wondersOf(w.landscape), k!.kite, k!.viewpoint)?.subject.id, w.id).toBe(w.id);
    }
  });
});
