import { mulberry32 } from "@little-worlds/measurement";
import { TOOL_IDS, type ToolId } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { makeStation } from "../../test/fixtures.ts";
import { BENCH, CUBBY, FLOOR, REST, SCRAP_SPOTS, SHELF, fallZone, type RestZone } from "./layout.ts";
import {
  MAX_COVER,
  SHELF_SLOTS,
  TIN_BOXES,
  TOOL_HALF,
  layoutProblems,
  settleScrap,
  settleTool,
  toolBox,
  toolGrab,
  type SettleScene,
} from "./settle.ts";
import { cleanStart, type Point, type Scrap, type ToolLoc } from "./types.ts";

const start = (): SettleScene => ({ tools: cleanStart(1).tools, scraps: [], reserved: [] });
const benchScraps = (): Scrap[] => SCRAP_SPOTS.map((p, id) => ({ id, loc: { at: "bench", ...p } }));

/** Puts `tool` down at `wanted` in `zone`, as the store does. */
function drop(scene: SettleScene, tool: ToolId, zone: RestZone, wanted: Point): SettleScene {
  const loc: ToolLoc = settleTool(tool, zone, wanted, scene);
  return { ...scene, tools: { ...scene.tools, [tool]: loc } };
}

const lying = (scene: SettleScene) =>
  TOOL_IDS.flatMap((t) => {
    const l = scene.tools[t];
    return l.at === "hook" ? [] : [{ tool: t, ...l }];
  });

const inter = (a: ReturnType<typeof toolBox>, b: ReturnType<typeof toolBox>) =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/** Fraction of each lying tool covered by every other lying tool (pairwise, and summed). */
function coverage(scene: SettleScene): { pair: number; total: number } {
  const ts = lying(scene);
  const area = 4 * TOOL_HALF.w * TOOL_HALF.h;
  let pair = 0;
  let total = 0;
  for (const a of ts) {
    let sum = 0;
    for (const b of ts) {
      if (a === b) continue;
      const f = inter(toolBox(a), toolBox(b)) / area;
      pair = Math.max(pair, f);
      sum += f;
    }
    total = Math.max(total, sum);
  }
  return { pair, total };
}

/** No other lying tool touches any tool's grab area: a press there always reaches that tool. */
function grabAreasFree(scene: SettleScene): boolean {
  const ts = lying(scene);
  return ts.every((a) => ts.every((b) => a === b || inter(toolGrab(a), toolBox(b)) === 0));
}

describe("settle: tools put down where there is room stay exactly there", () => {
  it("a single tool on an empty bench, floor, toy or shelf is not moved", () => {
    for (const [zone, p] of [
      ["bench", { x: 20, y: 60 }],
      ["floor", { x: 40, y: 90 }],
      ["toy", { x: 44, y: 55 }],
      ["other", SHELF_SLOTS[1]!],
    ] as const) {
      expect(settleTool("hammer", zone, p, start())).toEqual({ at: zone, ...p });
    }
  });

  it("on the tool shelf a tool lies in the nearest of its four places", () => {
    expect(settleTool("hammer", "other", { x: 80, y: 25 }, start())).toEqual({ at: "other", ...SHELF_SLOTS[2] });
  });

  it("two tools dropped far apart both stay where they were dropped", () => {
    let s = drop(start(), "hammer", "bench", { x: 15, y: 60 });
    s = drop(s, "saw", "bench", { x: 70, y: 60 });
    expect(s.tools.hammer).toEqual({ at: "bench", x: 15, y: 60 });
    expect(s.tools.saw).toEqual({ at: "bench", x: 70, y: 60 });
  });

  it("is deterministic", () => {
    const a = drop(drop(start(), "saw", "bench", { x: 30, y: 60 }), "clamp", "bench", { x: 30, y: 60 });
    const b = drop(drop(start(), "saw", "bench", { x: 30, y: 60 }), "clamp", "bench", { x: 30, y: 60 });
    expect(a).toEqual(b);
  });
});

describe("settle: all six tools dropped on the same spot", () => {
  const spots: [RestZone, Point][] = [
    ["bench", { x: 20, y: 60 }],
    ["bench", { x: 44, y: 60 }],
    ["bench", { x: 70, y: 58 }],
    ["floor", { x: 40, y: 90 }],
    ["floor", { x: 80, y: 95 }],
    ["toy", { x: 44, y: 55 }],
    ["other", SHELF_SLOTS[2]!],
  ];
  for (const withScraps of [false, true]) {
    for (const [zone, p] of spots) {
      it(`${zone} at (${p.x}, ${p.y})${withScraps ? " with scraps on the bench and more to come" : ""}`, () => {
        let s: SettleScene = withScraps ? { ...start(), scraps: benchScraps(), reserved: SCRAP_SPOTS } : start();
        for (const t of TOOL_IDS) {
          s = drop(s, t, zone, p);
          expect(layoutProblems(s)).toEqual([]);
        }
        expect(lying(s)).toHaveLength(6);
        const c = coverage(s);
        expect(c.pair).toBeLessThanOrEqual(MAX_COVER);
        expect(c.total).toBeLessThanOrEqual(MAX_COVER + 1e-9);
        expect(grabAreasFree(s)).toBe(true);
        // the first tool stays exactly where it was dropped, or (on a scrap) moves just off it
        const first = s.tools[TOOL_IDS[0]!] as Point & { at: string };
        if (!withScraps) expect(first).toMatchObject({ at: zone, ...p });
        else expect(Math.hypot(first.x - p.x, first.y - p.y)).toBeLessThan(3);
      });
    }
  }

  it("bench and floor hold all six on the surface they were dropped on", () => {
    for (const zone of ["bench", "floor"] as const) {
      let s = start();
      for (const t of TOOL_IDS) s = drop(s, t, zone, zone === "bench" ? { x: 40, y: 60 } : { x: 40, y: 90 });
      expect(lying(s).every((l) => l.at === zone)).toBe(true);
    }
  });

  it("the tool shelf holds four wherever they are dropped on it", () => {
    for (let x = 58; x <= 96; x += 1) {
      let s = start();
      for (const t of TOOL_IDS) s = drop(s, t, "other", { x, y: 28 });
      expect(lying(s).filter((l) => l.at === "other")).toHaveLength(4);
    }
  });

  it("the tool shelf holds four; the rest fall to what is below (bench under its left end, floor under its right)", () => {
    for (const [x, under] of [
      [70, "bench"],
      [88, "floor"],
    ] as const) {
      let s = start();
      for (const t of TOOL_IDS) s = drop(s, t, "other", { x, y: 28 });
      const at = lying(s).map((l) => l.at);
      expect(at.filter((a) => a === "other")).toHaveLength(4);
      expect(at.filter((a) => a !== "other").every((a) => a === under)).toBe(true);
      expect(layoutProblems(s)).toEqual([]);
    }
  });

  it("tools on the toy that find no room there fall onto the bench", () => {
    let s = start();
    for (const t of TOOL_IDS) s = drop(s, t, "toy", { x: 44, y: 55 });
    const at = lying(s).map((l) => l.at);
    expect(at).toContain("toy");
    expect(at.every((a) => a === "toy" || a === "bench")).toBe(true);
  });
});

describe("settle: scraps", () => {
  it("tools keep their grab area off scraps and off the spots where sawing will put scraps", () => {
    let s: SettleScene = { ...start(), reserved: SCRAP_SPOTS };
    for (const t of TOOL_IDS) s = drop(s, t, "bench", SCRAP_SPOTS[TOOL_IDS.indexOf(t)]!);
    // sawing now puts its scraps exactly on the fixed spots
    s = { ...s, scraps: benchScraps(), reserved: [] };
    expect(layoutProblems(s)).toEqual([]);
  });

  it("a scrap put down on a tool's grab area slides off it; elsewhere it stays put", () => {
    let s = drop(start(), "saw", "bench", { x: 40, y: 60 });
    s = { ...s, scraps: [{ id: 0, loc: { at: "floor", x: 10, y: 90 } }] };
    const onGrab = settleScrap(0, "bench", { x: 40, y: 60 }, s);
    expect(onGrab).not.toEqual({ at: "bench", x: 40, y: 60 });
    expect(layoutProblems({ ...s, scraps: [{ id: 0, loc: onGrab }] })).toEqual([]);
    expect(settleScrap(0, "bench", { x: 20, y: 60 }, s)).toEqual({ at: "bench", x: 20, y: 60 });
  });
});

describe("settle: any sequence of put-downs keeps every tool pickable", () => {
  it("300 seeded random sequences of tool and scrap moves never break the rules", () => {
    const rng = mulberry32(20261205);
    const pick = <T>(xs: readonly T[]) => xs[Math.floor(rng() * xs.length)]!;
    const zones: RestZone[] = ["bench", "floor", "toy", "other"];
    for (let run = 0; run < 300; run++) {
      let s: SettleScene = { ...start(), scraps: benchScraps(), reserved: [] };
      for (let i = 0; i < 14; i++) {
        if (rng() < 0.7) {
          const zone = pick(zones);
          const r = REST[zone];
          const p = { x: r.x[0] - 3 + rng() * (r.x[1] - r.x[0] + 6), y: r.y[0] - 2 + rng() * (r.y[1] - r.y[0] + 4) };
          s = drop(s, pick(TOOL_IDS), zone, p);
        } else if (rng() < 0.85) {
          const id = Math.floor(rng() * 6);
          const zone = pick(["bench", "floor"] as const);
          const r = REST[zone];
          const loc = settleScrap(id, zone, { x: r.x[0] + rng() * (r.x[1] - r.x[0]), y: r.y[0] + rng() * (r.y[1] - r.y[0]) }, s);
          s = { ...s, scraps: s.scraps.map((x) => (x.id === id ? { ...x, loc } : x)) };
        } else {
          const t = pick(TOOL_IDS);
          s = { ...s, tools: { ...s.tools, [t]: { at: "hook", hook: TOOL_IDS.indexOf(t) } } };
        }
        const problems = layoutProblems(s);
        if (problems.length > 0) throw new Error(`run ${run}, move ${i}: ${problems.join("; ")}`);
        expect(coverage(s).pair).toBeLessThanOrEqual(MAX_COVER);
      }
    }
  });
});

describe("letting go over the wall: the tool falls onto what is below", () => {
  it("shelf, bench or floor", () => {
    expect(fallZone({ x: SHELF.x + 5, y: SHELF.y - 4 })).toBe("other");
    expect(fallZone({ x: CUBBY.x + CUBBY.w / 2, y: CUBBY.y + CUBBY.h / 2 })).toBe("other"); // over the tins' cubby: onto the tool shelf
    expect(fallZone({ x: 50, y: 20 })).toBe("bench"); // the window, above the bench
    expect(fallZone({ x: BENCH.x + 10, y: 75 })).toBe("floor"); // under the bench
    expect(fallZone({ x: 97, y: 50 })).toBe("floor"); // right of the bench, below the shelf
    expect(fallZone({ x: 2, y: FLOOR.y - 10 })).toBe("floor");
  });
});

describe("station store: a messy bench never slows building", () => {
  it("all six tools dropped on one spot of the bench: every rule holds, and the saw still works on the toy", () => {
    const { store, events } = makeStation();
    const s = () => store.getState();
    for (const t of TOOL_IDS) {
      s().pickUp(t);
      s().dropTool(t, { zone: "bench", x: 20, y: 60 });
    }
    const scene = () => ({ tools: s().tools, scraps: s().scraps, reserved: SCRAP_SPOTS });
    expect(layoutProblems(scene())).toEqual([]);
    s().pickUp("saw");
    s().dropTool("saw", { zone: "toy", x: 44, y: 55 });
    expect(s().stepsDone).toBe(1);
    expect(s().scraps).toHaveLength(6);
    expect(layoutProblems({ ...scene(), reserved: [] })).toEqual([]);
    expect(events().filter((e) => e.type === "tool_drop")).toHaveLength(7);
  });

  it("a tool used on a full toy completes the step and rests on the bench", () => {
    const { store } = makeStation();
    const s = () => store.getState();
    for (const t of ["hammer", "screwdriver", "brush", "clamp", "sanding_block"] as const) {
      s().pickUp(t);
      s().dropTool(t, { zone: "toy", x: 44, y: 55 });
    }
    s().pickUp("saw");
    s().dropTool("saw", { zone: "toy", x: 44, y: 55 });
    expect(s().stepsDone).toBe(1);
    expect(["toy", "bench"]).toContain(s().tools.saw.at);
  });
});

describe("the tins stay in full view: no settled tool ever overlaps a tin", () => {
  const overlapsTin = (scene: SettleScene) => lying(scene).some((t) => TIN_BOXES.some((b) => inter(toolBox(t), b) > 0));

  it("a tool let go anywhere in the scene (every 1% of it, the cubby included) never comes to rest over a tin", () => {
    for (let x = 0; x <= 100; x += 1) {
      for (let y = 0; y <= 100; y += 1) {
        const zone = fallZone({ x, y });
        const s = drop(start(), "saw", zone, { x, y });
        expect(overlapsTin(s)).toBe(false);
      }
    }
  });

  it("six tools let go one after another on the cubby, then on the shelf, never overlap a tin", () => {
    for (const p of [
      { x: 78.5, y: 12 },
      { x: 88.5, y: 18 },
      { x: 84, y: 30 },
    ]) {
      let s = start();
      for (const t of TOOL_IDS) {
        s = drop(s, t, fallZone(p), p);
        expect(overlapsTin(s)).toBe(false);
      }
    }
  });

  it("in 300 seeded random sequences no tool ever overlaps a tin", () => {
    const rng = mulberry32(5122026);
    for (let run = 0; run < 300; run++) {
      let s = start();
      for (let i = 0; i < 12; i++) {
        const p = { x: rng() * 100, y: rng() * 100 };
        s = drop(s, TOOL_IDS[Math.floor(rng() * 6)]!, fallZone(p), p);
        expect(overlapsTin(s)).toBe(false);
      }
    }
  });
});
