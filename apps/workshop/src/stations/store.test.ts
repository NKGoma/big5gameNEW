import { GameEventSchema, TOOL_IDS, type AnyGameEvent, type ToolId } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { makeStation } from "../../test/fixtures.ts";
import { mulberry32 } from "@little-worlds/measurement";
import { layoutProblems, toolBox, TOY_BOX } from "./settle.ts";
import { homeHook, type ToolLoc } from "./types.ts";
import type { StationStore } from "./store.ts";

const ofType = <T extends AnyGameEvent["type"]>(events: readonly AnyGameEvent[], t: T) =>
  events.filter((e) => e.type === t) as Extract<AnyGameEvent, { type: T }>[];

/** Uses `tool` on the toy the way a drag would: pick up, drop on the toy. */
function applyTool(store: StationStore, tool: ToolId) {
  store.getState().pickUp(tool);
  store.getState().dropTool(tool, { zone: "toy", x: 44, y: 55 });
}

/** Builds the sailboat without ever putting anything back. */
function buildSailboat(store: StationStore) {
  const s = () => store.getState();
  applyTool(store, "saw");
  s().toggleTin("fasteners");
  applyTool(store, "hammer");
  applyTool(store, "clamp");
  s().toggleTin("paint");
  applyTool(store, "brush");
  s().choosePaint("hull", "red");
  s().choosePaint("sail", "white");
}

describe("station store: building", () => {
  it("logs station_enter, then each step with its tool; sawing spawns 6 scraps", () => {
    const { store, events } = makeStation();
    buildSailboat(store);
    const ev = events();
    expect(ofType(ev, "station_enter").map((e) => e.payload)).toEqual([{ stationId: 1 }]);
    expect(ofType(ev, "step_complete").map((e) => [e.payload.step, e.payload.toolId])).toEqual([
      ["saw_hull", "saw"],
      ["assemble_hull", "hammer"],
      ["attach_mast_sail", "clamp"],
      ["paint", "brush"],
    ]);
    expect(ofType(ev, "scrap_spawn").map((e) => e.payload)).toEqual([{ stationId: 1, count: 6, source: "saw" }]);
    expect(store.getState().scraps).toHaveLength(6);
    expect(ofType(ev, "paint_choice").map((e) => [e.payload.part, e.payload.color])).toEqual([
      ["hull", "red"],
      ["sail", "white"],
    ]);
    for (const e of ev) expect(GameEventSchema.safeParse(e).success).toBe(true);
  });

  it("a step waits for its tin; the wrong tool on the toy just lies there", () => {
    const { store, events } = makeStation();
    applyTool(store, "saw");
    applyTool(store, "hammer"); // nails tin still closed
    expect(store.getState().stepsDone).toBe(1);
    applyTool(store, "brush"); // not the current step
    expect(store.getState().stepsDone).toBe(1);
    expect(store.getState().tools.brush.at).toBe("toy");
    store.getState().toggleTin("fasteners");
    applyTool(store, "hammer");
    expect(store.getState().stepsDone).toBe(2);
    // used tools rest on the bench beside the toy; the hammer (tin closed) and the brush (not its step) stay on the toy
    expect(ofType(events(), "tool_drop").map((e) => e.payload.to)).toEqual(["bench", "toy", "toy", "bench"]);
  });

  it("pickup and drop log where the tool came from and went, with the home hook", () => {
    const { store, events } = makeStation();
    const s = () => store.getState();
    s().pickUp("saw");
    s().dropTool("saw", { zone: "bench", x: 20, y: 60 });
    s().pickUp("saw");
    s().dropTool("saw", { zone: "floor", x: 20, y: 90 });
    s().pickUp("saw");
    s().dropTool("saw", { zone: "hook", hook: homeHook("hammer") }); // occupied: nearest free hook
    s().pickUp("hammer");
    s().dropTool("hammer", { zone: "hook", hook: homeHook("saw") });
    expect(ofType(events(), "tool_pickup").map((e) => [e.payload.toolId, e.payload.from])).toEqual([
      ["saw", "hook"],
      ["saw", "bench"],
      ["saw", "floor"],
      ["hammer", "hook"],
    ]);
    const drops = ofType(events(), "tool_drop").map((e) => [e.payload.toolId, e.payload.to, e.payload.homeHook]);
    expect(drops).toEqual([
      ["saw", "bench", false],
      ["saw", "floor", false],
      ["saw", "hook", true], // the hammer's hook is taken; the only free one is the saw's own
      ["hammer", "hook", true], // the saw's hook is taken again; the only free one is the hammer's own
    ]);
  });

  it("two tools can never share a hook", () => {
    const { store } = makeStation();
    const s = () => store.getState();
    s().pickUp("saw");
    s().dropTool("saw", { zone: "bench", x: 20, y: 60 });
    s().pickUp("hammer");
    s().dropTool("hammer", { zone: "hook", hook: homeHook("saw") });
    s().pickUp("saw");
    s().dropTool("saw", { zone: "hook", hook: homeHook("saw") });
    const hooks = TOOL_IDS.map((t) => s().tools[t])
      .filter((l) => l.at === "hook")
      .map((l) => (l as { hook: number }).hook);
    expect(new Set(hooks).size).toBe(hooks.length);
    expect(s().tools.hammer).toEqual({ at: "hook", hook: homeHook("saw") });
    expect(s().tools.saw).toEqual({ at: "hook", hook: homeHook("hammer") });
  });

  it("a cancelled drag puts the tool back and logs the drop there", () => {
    const { store, events } = makeStation();
    store.getState().pickUp("clamp");
    store.getState().returnTool("clamp");
    expect(store.getState().tools.clamp).toEqual({ at: "hook", hook: homeHook("clamp") });
    expect(ofType(events(), "tool_drop").map((e) => e.payload)).toEqual([
      { toolId: "clamp", stationId: 1, to: "hook", homeHook: true },
    ]);
  });

  it("scraps: drag one to the bin, sweep several; already cleared ones do not count again", () => {
    const { store, events } = makeStation();
    applyTool(store, "saw");
    const s = () => store.getState();
    s().moveScrap(0, { zone: "floor", x: 30, y: 90 });
    s().moveScrap(1, { zone: "bin", x: 0, y: 0 });
    s().sweep([1, 2, 3]);
    s().sweep([2]);
    expect(ofType(events(), "scrap_clear").map((e) => [e.payload.count, e.payload.method])).toEqual([
      [1, "drag"],
      [2, "sweep"],
    ]);
    expect(
      s()
        .scraps.filter((x) => x.loc.at !== "bin")
        .map((x) => x.id),
    ).toEqual([0, 4, 5]);
  });
});

describe("station store: Test and leaving", () => {
  it("Test is only possible when every step is done; it logs test_pressed and one test snapshot", () => {
    const { store, events } = makeStation();
    store.getState().pressTest();
    expect(ofType(events(), "test_pressed")).toHaveLength(0);
    buildSailboat(store);
    store.getState().pressTest();
    store.getState().pressTest();
    expect(ofType(events(), "test_pressed")).toHaveLength(1);
    const snaps = ofType(events(), "snapshot");
    expect(snaps.map((e) => e.payload.trigger)).toEqual(["test"]);
    expect(snaps[0]!.payload.msSinceTestPressed).toBe(0);
  });

  it("the leave snapshot is emitted exactly once, then station_leave; the station is then frozen", () => {
    const { store, events, time } = makeStation();
    buildSailboat(store);
    store.getState().pressTest();
    expect(store.getState().leave()).toBe(false); // still testing
    store.getState().testFinished();
    time.advance(4000);
    expect(store.getState().leave()).toBe(true);
    expect(store.getState().leave()).toBe(false);
    const ev = events();
    const leave = ofType(ev, "snapshot").filter((e) => e.payload.trigger === "leave");
    expect(leave).toHaveLength(1);
    expect(leave[0]!.payload.msSinceTestPressed).toBe(4000);
    expect(ev.at(-1)!.type).toBe("station_leave");
    store.getState().toggleTin("paint");
    expect(ofType(events(), "tin_toggle")).toHaveLength(2); // nothing after leaving
  });

  it("never tidying: everything used stays out", () => {
    const { store, events } = makeStation();
    buildSailboat(store);
    store.getState().pressTest();
    store.getState().testFinished();
    store.getState().leave();
    const snap = ofType(events(), "snapshot").find((e) => e.payload.trigger === "leave")!.payload;
    expect(snap).toMatchObject({ requiredToolsStored: 0, tinsOpen: 2, scrapsSpawned: 6, scrapsRemaining: 6, clutterItems: 12 });
  });

  it("tidying everything after the test: return rate 1, tins closed, scraps cleared", () => {
    const { store, events } = makeStation();
    const s = () => store.getState();
    buildSailboat(store);
    s().pressTest();
    s().testFinished();
    for (const t of ["saw", "hammer", "clamp", "brush"] as const) {
      s().pickUp(t);
      s().dropTool(t, { zone: "hook", hook: homeHook(t) });
    }
    s().toggleTin("fasteners");
    s().toggleTin("paint");
    s().sweep(s().scraps.map((x) => x.id));
    s().leave();
    const snaps = ofType(events(), "snapshot").map((e) => e.payload);
    expect(snaps.find((p) => p.trigger === "test")).toMatchObject({ requiredToolsStored: 0, tinsOpen: 2, scrapsRemaining: 6 });
    expect(snaps.find((p) => p.trigger === "leave")).toMatchObject({
      requiredToolsStored: 4,
      requiredToolsOnHomeHook: 4,
      tinsOpen: 0,
      scrapsRemaining: 0,
      clutterItems: 0,
    });
  });
});

/** Builds any station's toy from its project data: each step's tin, then its tool on the toy, then paint. */
function buildAny(store: StationStore) {
  const s = () => store.getState();
  for (const step of s().project.steps) {
    if (step.tin && !s().tins[step.tin]) s().toggleTin(step.tin);
    applyTool(store, step.tool);
    if (step.paint) for (const part of s().project.paintParts) s().choosePaint(part.id, s().project.colors[0]!.id);
  }
}

describe("a tool used on the toy rests on the bench beside it (PRD §5.2)", () => {
  const overToy = (l: ToolLoc) =>
    l.at !== "hook" &&
    toolBox(l).x1 > TOY_BOX.x0 &&
    toolBox(l).x0 < TOY_BOX.x1 &&
    toolBox(l).y1 > TOY_BOX.y0 &&
    toolBox(l).y0 < TOY_BOX.y1;
  for (const id of [1, 2, 3] as const) {
    it(`station ${id}: after every step the used tool is on the bench, off the toy`, () => {
      const { store, events } = makeStation(id);
      const s = () => store.getState();
      for (const step of s().project.steps) {
        if (step.tin && !s().tins[step.tin]) s().toggleTin(step.tin);
        applyTool(store, step.tool);
        expect(s().tools[step.tool].at).toBe("bench");
        expect(overToy(s().tools[step.tool])).toBe(false);
        if (step.paint) for (const part of s().project.paintParts) s().choosePaint(part.id, s().project.colors[0]!.id);
      }
      expect(s().stepsDone).toBe(4);
      expect(TOOL_IDS.every((t) => !overToy(s().tools[t]))).toBe(true);
      expect(layoutProblems({ tools: s().tools, scraps: s().scraps, reserved: [] })).toEqual([]);
      expect(ofType(events(), "tool_drop").map((e) => e.payload.to)).toEqual(["bench", "bench", "bench", "bench"]);
    });
  }

  it("on the side of the toy where it was dropped, and the same for every drop point on that side", () => {
    const left = makeStation(1).store;
    left.getState().pickUp("saw");
    left.getState().dropTool("saw", { zone: "toy", x: 35, y: 55 });
    const right = makeStation(1).store;
    right.getState().pickUp("saw");
    right.getState().dropTool("saw", { zone: "toy", x: 50, y: 40 });
    const l = left.getState().tools.saw as { x: number };
    const r = right.getState().tools.saw as { x: number };
    expect(l.x).toBeLessThan(TOY_BOX.x0);
    expect(r.x).toBeGreaterThan(TOY_BOX.x1);
  });

  it("with the bench crowded, a used tool still never lies on the toy (seeded random sessions)", () => {
    const rnd = mulberry32(2026_12_05);
    for (let run = 0; run < 60; run++) {
      const { store } = makeStation(((run % 3) + 1) as 1 | 2 | 3);
      const s = () => store.getState();
      // first scatter the unused tools over the bench and floor
      for (const t of TOOL_IDS.filter((x) => !s().project.steps.some((st) => st.tool === x))) {
        s().pickUp(t);
        s().dropTool(
          t,
          rnd() < 0.5 ? { zone: "bench", x: 10 + rnd() * 67, y: 56 + rnd() * 6 } : { zone: "floor", x: 5 + rnd() * 70, y: 90 },
        );
      }
      for (const step of s().project.steps) {
        if (step.tin && !s().tins[step.tin]) s().toggleTin(step.tin);
        s().pickUp(step.tool);
        s().dropTool(step.tool, { zone: "toy", x: 34 + rnd() * 18, y: 32 + rnd() * 30 });
        expect(["bench", "floor"]).toContain(s().tools[step.tool].at);
        expect(overToy(s().tools[step.tool])).toBe(false);
        if (step.paint) for (const part of s().project.paintParts) s().choosePaint(part.id, s().project.colors[0]!.id);
      }
      expect(s().stepsDone).toBe(4);
      expect(layoutProblems({ tools: s().tools, scraps: s().scraps, reserved: [] })).toEqual([]);
    }
  });
});

describe("stations 2 and 3", () => {
  for (const id of [1, 2, 3] as const) {
    it(`station ${id} starts clean, builds from its project data and logs test + leave snapshots`, () => {
      const { store, events } = makeStation(id);
      expect(TOOL_IDS.every((t) => store.getState().tools[t].at === "hook")).toBe(true);
      expect(store.getState().tins).toEqual({ fasteners: false, paint: false });
      buildAny(store);
      expect(store.getState().stepsDone).toBe(4);
      store.getState().pressTest();
      store.getState().testFinished();
      expect(store.getState().leave()).toBe(true);
      const ev = events();
      expect(
        ev.every((e) => !("stationId" in (e.payload as object)) || (e.payload as { stationId: number }).stationId === id),
      ).toBe(true);
      expect(ofType(ev, "step_complete").map((e) => e.payload.step)).toEqual(store.getState().project.steps.map((x) => x.id));
      expect(ofType(ev, "snapshot").map((e) => e.payload.trigger)).toEqual(["test", "leave"]);
      for (const e of ev) expect(GameEventSchema.safeParse(e).success).toBe(true);
    });
  }

  it("the end snapshot (station 3, festival start) only after leaving, exactly once", () => {
    const { store, events, time } = makeStation(3);
    buildAny(store);
    expect(store.getState().endSnapshot()).toBe(false);
    store.getState().pressTest();
    store.getState().testFinished();
    store.getState().leave();
    time.advance(1500);
    expect(store.getState().endSnapshot()).toBe(true);
    expect(store.getState().endSnapshot()).toBe(false);
    const snaps = ofType(events(), "snapshot").map((e) => e.payload);
    expect(snaps.map((p) => p.trigger)).toEqual(["test", "leave", "end"]);
    const { msSinceTestPressed: a, trigger: _a, ...leave } = snaps[1]!;
    const { msSinceTestPressed: b, trigger: _b, ...end } = snaps[2]!;
    expect(end).toEqual(leave);
    expect(b! - a!).toBe(1500);
  });
});
