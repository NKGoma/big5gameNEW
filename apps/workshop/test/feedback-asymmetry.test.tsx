/**
 * Feedback asymmetry (workshop PRD §5.7, guardrail 4; M7): only required building steps get
 * satisfying feedback (their own sounds, particles, a bounce). Every voluntary, measured behavior
 * is plain: tidying (a tool back on a hook, a tin closed, scraps binned or swept) and making a
 * requested item get only the "drop" sound any other placement gets, and no particles or animation.
 */
import { HOOK_COUNT, TOOL_IDS } from "@little-worlds/schema";
import { act, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { toolOnItem } from "../src/modules/commitments/RequestShelf.tsx";
import { requestDef } from "../src/modules/commitments/requests.ts";
import { CommitmentsContext, createCommitmentStore } from "../src/modules/commitments/store.ts";
import { StationScreen } from "../src/stations/StationScreen.tsx";
import type { StationStore } from "../src/stations/store.ts";
import { homeHook } from "../src/stations/types.ts";
import { playCue, soundPrefs, type Cue } from "../src/ui/audio.ts";
import { SoundToggle } from "../src/ui/SoundToggle.tsx";
import { makeStation } from "./fixtures.ts";

function station(id: 1 | 2 | 3 = 1) {
  const cues: Cue[] = [];
  const s = makeStation(id, { feedback: (c) => cues.push(c) });
  return { ...s, cues, take: () => cues.splice(0) };
}

function buildAll(store: StationStore) {
  const st = () => store.getState();
  for (const step of st().project.steps) {
    if (step.tin && !st().tins[step.tin]) st().toggleTin(step.tin);
    st().pickUp(step.tool);
    st().dropTool(step.tool, { zone: "toy", x: 40, y: 55 });
  }
  st().project.paintParts.forEach((p, i) => st().choosePaint(p.id, st().project.colors[i]!.id));
}

/** Every tidying action there is: tools to their home hooks, tins closed, one scrap dragged to the bin, the rest swept. */
function tidyAll(store: StationStore) {
  const st = () => store.getState();
  for (const t of TOOL_IDS) {
    if (st().tools[t].at === "hook") continue;
    st().pickUp(t);
    st().dropTool(t, { zone: "hook", hook: homeHook(t) });
  }
  for (const tin of ["fasteners", "paint"] as const) if (st().tins[tin]) st().toggleTin(tin);
  const loose = st().scraps.filter((s) => s.loc.at !== "bin");
  st().moveScrap(loose[0]!.id, { zone: "bin", x: 90, y: 75 });
  st().sweep(loose.slice(1).map((s) => s.id));
}

const DROP: Cue = { kind: "drop" };

describe("feedback asymmetry (PRD §5.7, guardrail 4)", () => {
  it("building: each step plays its tool's sound, choosing a color plays the paint sound, Test plays its own", () => {
    for (const id of [1, 2, 3] as const) {
      const { store, take } = station(id);
      buildAll(store);
      const steps = store.getState().project.steps;
      const built = take().filter((c) => c.kind === "build");
      expect(built).toEqual(steps.map((s) => ({ kind: "build", tool: s.tool })));
      expect(store.getState().buildTick).toBe(steps.length);
      store.getState().pressTest();
      expect(take()).toEqual([{ kind: "test" }]);
    }
  });

  it("tidying, after the test and in the middle of building, plays only the plain drop sound and never builds", () => {
    for (const id of [1, 2, 3] as const) {
      const { store, take } = station(id);
      buildAll(store);
      store.getState().pressTest();
      store.getState().testFinished();
      take();
      const tick = store.getState().buildTick;
      tidyAll(store);
      const cues = take();
      expect(cues.length).toBeGreaterThan(5);
      expect(cues.every((c) => c.kind === "drop")).toBe(true);
      expect(store.getState().buildTick).toBe(tick);
      expect(store.getState().lastBuildTool).toBe("brush");
    }
    // mid-build: after sawing, the saw back on its hook and the scraps binned
    const { store, take } = station(1);
    store.getState().pickUp("saw");
    store.getState().dropTool("saw", { zone: "toy", x: 40, y: 55 });
    take();
    store.getState().pickUp("saw");
    store.getState().dropTool("saw", { zone: "hook", hook: homeHook("saw") });
    store.getState().sweep(store.getState().scraps.map((s) => s.id));
    expect(take()).toEqual([DROP, DROP]);
    expect(store.getState().buildTick).toBe(1);
  });

  it("a tool on its own hook sounds exactly like a tool dropped on the floor, the bench or another hook; a closed tin like an opened one", () => {
    const { store, take } = station(1);
    const st = () => store.getState();
    const drops: Record<string, Cue[]> = {};
    const put = (name: string, target: Parameters<ReturnType<StationStore["getState"]>["dropTool"]>[1]) => {
      st().pickUp("hammer");
      st().dropTool("hammer", target);
      drops[name] = take();
    };
    put("floor", { zone: "floor", x: 30, y: 90 });
    put("bench", { zone: "bench", x: 30, y: 58 });
    put("other hook", { zone: "hook", hook: (homeHook("hammer") + 1) % HOOK_COUNT });
    put("home hook", { zone: "hook", hook: homeHook("hammer") });
    put("toy, not its step", { zone: "toy", x: 40, y: 55 });
    for (const cues of Object.values(drops)) expect(cues).toEqual([DROP]);
    st().toggleTin("paint");
    const opened = take();
    st().toggleTin("paint");
    expect(take()).toEqual(opened);
    expect(opened).toEqual([DROP]);
  });

  it("on screen: tidying adds no particles and replays no animation; a building step does", () => {
    const { store } = station(1);
    render(<StationScreen store={store} onNext={() => undefined} />);
    expect(screen.queryByTestId("build-burst")).toBeNull();
    act(() => {
      store.getState().pickUp("saw");
      store.getState().dropTool("saw", { zone: "toy", x: 40, y: 55 });
    });
    const burst = screen.getByTestId("build-burst");
    expect(burst).toHaveAttribute("data-tool", "saw");
    const body = screen.getByTestId("toy-body");
    act(() => {
      store.getState().pickUp("saw");
      store.getState().dropTool("saw", { zone: "hook", hook: homeHook("saw") });
      store.getState().sweep(store.getState().scraps.map((s) => s.id));
      store.getState().toggleTin("fasteners");
      store.getState().toggleTin("fasteners");
    });
    // the same nodes: nothing was mounted again, so no animation played again
    expect(screen.getByTestId("build-burst")).toBe(burst);
    expect(screen.getByTestId("toy-body")).toBe(body);
    expect(screen.getAllByTestId("build-burst")).toHaveLength(1);
    act(() => {
      store.getState().toggleTin("fasteners");
      store.getState().pickUp("hammer");
      store.getState().dropTool("hammer", { zone: "toy", x: 40, y: 55 });
    });
    expect(screen.getByTestId("build-burst")).not.toBe(burst);
    expect(screen.getByTestId("build-burst")).toHaveAttribute("data-tool", "hammer");
  });

  it("the stylesheet animates no storage place, tin, scrap, bin or requested item (only building, modules and the scenes)", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const css = readFileSync(join(here, "..", "src", "styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const animated: string[] = [];
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const body = m[2]!;
      if (/animation\s*:\s*(?!none)/.test(body) || /transition\s*:/.test(body)) animated.push(m[1]!.trim());
    }
    expect(animated.length).toBeGreaterThan(5);
    for (const sel of animated)
      expect(sel).not.toMatch(/hook|pegboard|bin|scrap|tin\b|tin-|sweep|shelf|cubby|request-|item-art|item-badge/);
  });

  it("making a requested item is voluntary and measured: the plain drop sound, no build, no animation (PRD §5.7)", () => {
    const { session, store, take } = station(1);
    const commitments = createCommitmentStore(session.logger, "accept_first");
    commitments.getState().offer("top");
    commitments.getState().respond(true);
    render(
      <CommitmentsContext.Provider value={commitments}>
        <StationScreen store={store} onNext={() => undefined} />
      </CommitmentsContext.Provider>,
    );
    const item = screen.getByTestId("item-top");
    const art = item.firstElementChild;
    for (const tool of ["saw", "hammer"] as const) {
      act(() => {
        store.getState().pickUp(tool);
        toolOnItem(store.getState(), commitments, tool, requestDef("top"), { zone: "bench", x: 30, y: 58 });
      });
    }
    expect(commitments.getState().stepsDone.top).toBe(2);
    expect(take()).toEqual([DROP, DROP]);
    expect(store.getState().buildTick).toBe(0);
    expect(screen.queryByTestId("build-burst")).toBeNull();
    // the same element, simply showing the finished item: nothing remounted, nothing animated
    expect(screen.getByTestId("item-top")).toBe(item);
    expect(item.querySelector(".is-built")).toBeNull();
    expect(art).not.toBeNull();
  });
});

describe("sound", () => {
  it("the toggle turns all sound off and on; with sound off nothing is played", async () => {
    const created = vi.fn();
    const g = globalThis as { AudioContext?: unknown };
    const before = g.AudioContext;
    g.AudioContext = class {
      constructor() {
        created();
      }
    };
    try {
      render(<SoundToggle />);
      const btn = screen.getByRole("button", { name: "Sound" });
      expect(btn).toHaveAttribute("aria-pressed", "true");
      await userEvent.click(btn);
      expect(btn).toHaveAttribute("aria-pressed", "false");
      expect(soundPrefs.getState().on).toBe(false);
      playCue({ kind: "build", tool: "saw" });
      expect(created).not.toHaveBeenCalled();
      await userEvent.click(btn);
      expect(soundPrefs.getState().on).toBe(true);
      expect(() => playCue({ kind: "drop" })).not.toThrow(); // a broken audio context never breaks the game
    } finally {
      g.AudioContext = before;
    }
  });
});
