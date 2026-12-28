import { GameEventSchema, type AnyGameEvent } from "@little-worlds/schema";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { makeStation } from "../../../test/fixtures.ts";
import { buildSnapshot } from "../../snapshot/buildSnapshot.ts";
import { StationScreen } from "../../stations/StationScreen.tsx";
import { TOY } from "../../stations/layout.ts";
import { TOY_BOX, layoutProblems, toolBox } from "../../stations/settle.ts";
import type { StationStore } from "../../stations/store.ts";
import { SANDING_SATURATION, STROKE_MIN, StrokeCounter, sandingScrapsAfter, smoothness } from "./strokes.ts";

const ofType = <T extends AnyGameEvent["type"]>(events: readonly AnyGameEvent[], t: T) =>
  events.filter((e) => e.type === t) as Extract<AnyGameEvent, { type: T }>[];

/** Builds the station's toy (all steps, painted), without testing it. */
function finish(store: StationStore) {
  const s = () => store.getState();
  for (const step of s().project.steps) {
    if (step.tin && !s().tins[step.tin]) s().toggleTin(step.tin);
    s().pickUp(step.tool);
    s().dropTool(step.tool, { zone: "toy", x: 40, y: 55 });
  }
  s().project.paintParts.forEach((part, i) => s().choosePaint(part.id, s().project.colors[i]!.id));
}

const Y = TOY.y + TOY.h / 2;

describe("StrokeCounter: back and forth across the toy", () => {
  it("counts one stroke per pass of at least STROKE_MIN, each turn starting the next", () => {
    const c = new StrokeCounter(TOY);
    const xs = [40, 41, 42, 43, 44, 45, 44, 43, 42, 41, 40, 41, 42, 43, 44];
    const n = xs.reduce((sum, x) => sum + c.feed({ x, y: Y }), 0);
    expect(n).toBe(3);
  });

  it("ignores jitter and passes shorter than STROKE_MIN", () => {
    const c = new StrokeCounter(TOY);
    let n = 0;
    for (let i = 0; i < 40; i++) n += c.feed({ x: 43 + (i % 2) * 0.4, y: Y });
    for (let i = 0; i < 20; i++) n += c.feed({ x: 43 + (i % 2) * (STROKE_MIN - 0.5), y: Y });
    expect(n).toBe(0);
  });

  it("a pass outside the toy does not count, and leaving the toy ends the pass", () => {
    const c = new StrokeCounter(TOY);
    expect(c.feed({ x: 10, y: Y }) + c.feed({ x: 20, y: Y })).toBe(0);
    expect(c.feed({ x: 40, y: Y }) + c.feed({ x: 41.5, y: Y }) + c.feed({ x: 70, y: Y }) + c.feed({ x: 43, y: Y })).toBe(0);
  });

  it("the surface saturates at 30 strokes; scraps come 2 at a time every 10 strokes, 6 in all", () => {
    expect(SANDING_SATURATION).toBe(30);
    expect([0, 15, 30, 31, 200].map(smoothness)).toEqual([0, 0.5, 1, 1, 1]);
    expect([0, 9, 10, 19, 20, 30, 100].map(sandingScrapsAfter)).toEqual([0, 0, 2, 2, 4, 6, 6]);
  });
});

describe("sanding at a station (PRD §7.2)", () => {
  it("is possible only once the toy is finished, with the module on", () => {
    const off = makeStation(1);
    finish(off.store);
    expect(off.store.getState().canSand()).toBe(false);
    off.store.getState().sandStroke();
    expect(off.store.getState().sandStrokes).toBe(0);

    const on = makeStation(1, { sanding: true });
    expect(on.store.getState().canSand()).toBe(false);
    on.store.getState().sandStroke();
    expect(on.store.getState().sandStrokes).toBe(0);
    finish(on.store);
    expect(on.store.getState().canSand()).toBe(true);
  });

  it("logs the cue once, when the last step completes, at every station; never with the module off", () => {
    for (const id of [1, 2, 3] as const) {
      const { store, events } = makeStation(id, { sanding: true });
      finish(store);
      const log = events();
      expect(ofType(log, "sanding_cue").map((e) => e.payload)).toEqual([{ stationId: id }]);
      const last = ofType(log, "step_complete").at(-1)!;
      expect(ofType(log, "sanding_cue")[0]!.seq).toBe(last.seq + 1);
      expect(store.getState().sandingCue).toBe(true);
    }
    const { store, events } = makeStation(1);
    finish(store);
    expect(events().filter((e) => e.type.startsWith("sanding_"))).toEqual([]);
    expect(store.getState().sandingCue).toBe(false);
  });

  it("logs strokes at most once per 500 ms; the events add up to every stroke, flushed when the block is put down", () => {
    const { store, events, time } = makeStation(1, { sanding: true });
    finish(store);
    const s = () => store.getState();
    s().pickUp("sanding_block");
    for (let i = 0; i < 25; i++) {
      s().sandStroke();
      time.advance(100);
    }
    s().dropTool("sanding_block", { zone: "toy", x: 40, y: 55 });
    const strokes = ofType(events(), "sanding_stroke");
    expect(strokes.reduce((n, e) => n + e.payload.strokes, 0)).toBe(25);
    for (let i = 1; i < strokes.length - 1; i++) expect(strokes[i]!.t - strokes[i - 1]!.t).toBeGreaterThanOrEqual(500);
    expect(strokes.length).toBeLessThanOrEqual(7);
    // the last batch comes before the drop
    const drop = ofType(events(), "tool_drop").at(-1)!;
    expect(strokes.at(-1)!.seq).toBeLessThan(drop.seq);
    for (const e of events()) expect(GameEventSchema.safeParse(e).success).toBe(true);
  });

  it("pending strokes are logged before test_pressed and before the leave snapshot", () => {
    const { store, events, time } = makeStation(1, { sanding: true });
    finish(store);
    const s = () => store.getState();
    s().sandStroke();
    s().sandStroke(); // within 500 ms of the first: pending
    s().pressTest();
    s().testFinished();
    time.advance(50);
    s().sandStroke();
    s().sandStroke();
    s().leave();
    const types = events().map((e) => e.type);
    expect(types.indexOf("sanding_stroke", types.indexOf("sanding_cue") + 2)).toBeLessThan(types.indexOf("test_pressed"));
    expect(types.lastIndexOf("sanding_stroke")).toBeLessThan(types.indexOf("station_leave"));
    expect(ofType(events(), "sanding_stroke").reduce((n, e) => n + e.payload.strokes, 0)).toBe(4);
  });

  it("leaves 6 scraps by saturation (2 every 10 strokes), counted apart in the snapshot, settled off every tool's grab area", () => {
    const { store, events } = makeStation(1, { sanding: true });
    finish(store);
    const s = () => store.getState();
    const sawScraps = s().scrapsSpawned;
    for (let i = 0; i < 45; i++) s().sandStroke();
    expect(s().sandStrokes).toBe(45);
    expect(s().scrapsSpawned).toBe(sawScraps + 6);
    expect(ofType(events(), "scrap_spawn").map((e) => e.payload)).toEqual([
      { stationId: 1, count: 6, source: "saw" },
      { stationId: 1, count: 2, source: "sanding" },
      { stationId: 1, count: 2, source: "sanding" },
      { stationId: 1, count: 2, source: "sanding" },
    ]);
    expect(layoutProblems({ tools: s().tools, scraps: s().scraps, reserved: [] })).toEqual([]);
    const snap = buildSnapshot(s(), s().project, "test", 0);
    // the Orderliness residue counts the saw's 6 only; sanding scraps are reported apart
    expect(snap).toMatchObject({ scrapsSpawned: 6, scrapsRemaining: 6, sandingScrapsSpawned: 6, sandingScrapsRemaining: 6 });
    s().sweep(
      s()
        .scraps.filter((x) => x.source === "sanding")
        .map((x) => x.id),
    );
    expect(buildSnapshot(s(), s().project, "test", 0)).toMatchObject({ scrapsRemaining: 6, sandingScrapsRemaining: 0 });
  });

  it("the sanding block let go on the toy after sanding rests on the bench beside it, never on it", () => {
    const { store } = makeStation(1, { sanding: true });
    finish(store);
    const s = () => store.getState();
    s().pickUp("sanding_block");
    s().sandStroke();
    s().dropTool("sanding_block", { zone: "toy", x: 45, y: 55 });
    const loc = s().tools.sanding_block;
    expect(loc.at).toBe("bench");
    const b = toolBox(loc as { x: number; y: number });
    expect(b.x1 <= TOY_BOX.x0 || b.x0 >= TOY_BOX.x1).toBe(true);
  });

  it("sanding does not change the test scene (PRD §7.2): sanded and unsanded toys test the same", () => {
    const html = (sand: number) => {
      const { store } = makeStation(1, { sanding: true });
      finish(store);
      for (let i = 0; i < sand; i++) store.getState().sandStroke();
      const ui = render(<StationScreen store={store} onNext={() => undefined} />);
      act(() => store.getState().pressTest());
      const out = screen.getByTestId("test-scene").outerHTML;
      ui.unmount();
      return out;
    };
    expect(html(40)).toBe(html(0));
  });
});

describe("sanding on screen", () => {
  it("the cue is on the sanding block only, once the toy is finished, with the configured strength", () => {
    const faint = makeStation(1, { sanding: true });
    const ui = render(<StationScreen store={faint.store} onNext={() => undefined} />);
    expect(ui.container.querySelector(".sanding-cue")).toBeNull();
    act(() => finish(faint.store));
    const cued = ui.container.querySelectorAll(".sanding-cue");
    expect(cued).toHaveLength(1);
    expect(cued[0]).toHaveAttribute("aria-label", "Sanding block");
    expect(cued[0]!.className).toContain("sanding-cue--faint");
    ui.unmount();

    const strong = makeStation(1, { sanding: true, sandingGlow: "strong" });
    const ui2 = render(<StationScreen store={strong.store} onNext={() => undefined} />);
    act(() => finish(strong.store));
    expect(ui2.container.querySelector(".sanding-cue--strong")).not.toBeNull();
  });

  it("the toy looks slightly smoother with each stroke, then stays the same after 30", () => {
    const { store } = makeStation(1, { sanding: true });
    render(<StationScreen store={store} onNext={() => undefined} />);
    act(() => finish(store));
    const smooth = () => Number(screen.getByTestId("toy-body").getAttribute("data-smooth"));
    expect(smooth()).toBe(0);
    act(() => {
      for (let i = 0; i < 15; i++) store.getState().sandStroke();
    });
    expect(smooth()).toBe(0.5);
    act(() => {
      for (let i = 0; i < 30; i++) store.getState().sandStroke();
    });
    expect(smooth()).toBe(1);
  });

  it("keyboard: the menu's Toy holds the block over the toy; arrows back and forth sand; Enter lets go beside the toy", async () => {
    const { store, events } = makeStation(1, { sanding: true });
    render(<StationScreen store={store} onNext={() => undefined} />);
    act(() => finish(store));
    await userEvent.click(screen.getByRole("button", { name: "Sanding block" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Toy" }));
    const holder = screen.getByTestId("kb-sanding");
    expect(document.activeElement).toBe(holder);
    await userEvent.keyboard("{ArrowRight}{ArrowLeft}{ArrowRight}{ArrowLeft}{ArrowLeft}{ArrowRight}");
    expect(store.getState().sandStrokes).toBe(5);
    await userEvent.keyboard("{Enter}");
    expect(screen.queryByTestId("kb-sanding")).toBeNull();
    expect(store.getState().tools.sanding_block.at).toBe("bench");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Sanding block" }));
    expect(ofType(events(), "sanding_stroke").reduce((n, e) => n + e.payload.strokes, 0)).toBe(5);
    expect(ofType(events(), "tool_pickup").at(-1)!.payload.toolId).toBe("sanding_block");
  });

  it("with the module off the menu's Toy just puts the sanding block on the toy, and there is no cue", async () => {
    const { store } = makeStation(1);
    const ui = render(<StationScreen store={store} onNext={() => undefined} />);
    act(() => finish(store));
    await userEvent.click(screen.getByRole("button", { name: "Sanding block" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Toy" }));
    expect(screen.queryByTestId("kb-sanding")).toBeNull();
    expect(store.getState().tools.sanding_block.at).toBe("toy");
    expect(ui.container.querySelector(".sanding-cue")).toBeNull();
  });
});
