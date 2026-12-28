import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { makeStation } from "../../test/fixtures.ts";
import { StationScreen } from "./StationScreen.tsx";

describe("StationScreen", () => {
  it("the move menu lists every destination in fixed alphabetical order (storage is not suggested first)", async () => {
    const { store } = makeStation();
    render(<StationScreen store={store} onNext={() => undefined} />);
    await userEvent.click(screen.getByRole("button", { name: "Saw" }));
    const menu = screen.getByRole("menu", { name: "Move saw to" });
    const items = within(menu)
      .getAllByRole("menuitem")
      .map((b) => b.textContent);
    // every hook is free for the saw except the five other tools' hooks: only its own
    expect(items).toEqual(["Bench", "Floor", "Hook 5", "Shelf", "Toy"]);
    expect(menu).toContainElement(document.activeElement as HTMLElement);
  });

  it("building with the menu: the saw on the toy completes the first step and leaves scraps", async () => {
    const { store, events } = makeStation();
    render(<StationScreen store={store} onNext={() => undefined} />);
    await userEvent.click(screen.getByRole("button", { name: "Saw" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Toy" }));
    expect(store.getState().stepsDone).toBe(1);
    expect(screen.getAllByRole("button", { name: "Wood scrap" })).toHaveLength(6);
    expect(
      events()
        .map((e) => e.type)
        .slice(-4),
    ).toEqual(["tool_pickup", "tool_drop", "step_complete", "scrap_spawn"]);
    // a scrap's menu: Bench, Bin, Floor
    await userEvent.click(screen.getAllByRole("button", { name: "Wood scrap" })[0]!);
    expect(
      within(screen.getByRole("menu"))
        .getAllByRole("menuitem")
        .map((b) => b.textContent),
    ).toEqual(["Bench", "Bin", "Floor"]);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("no counter or indicator of tools stored, tins or scraps is shown (guardrail 5)", async () => {
    const { store } = makeStation();
    const { container } = render(<StationScreen store={store} onNext={() => undefined} />);
    await userEvent.click(screen.getByRole("button", { name: "Saw" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Toy" }));
    expect(container.textContent ?? "").not.toMatch(/\d/);
  });

  it("Test appears only when the toy is finished; Next project only after the test", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { store } = makeStation();
    const onNext = vi.fn();
    const { rerender } = render(<StationScreen store={store} onNext={onNext} />);
    expect(screen.queryByTestId("test")).toBeNull();
    const s = () => store.getState();
    const put = (t: "saw" | "hammer" | "clamp" | "brush") => {
      s().pickUp(t);
      s().dropTool(t, { zone: "toy", x: 40, y: 55 });
    };
    put("saw");
    s().toggleTin("fasteners");
    put("hammer");
    put("clamp");
    s().toggleTin("paint");
    put("brush");
    s().choosePaint("hull", "red");
    s().choosePaint("sail", "blue");
    rerender(<StationScreen store={store} onNext={onNext} />);
    await userEvent.click(await screen.findByRole("button", { name: "Launch boat" }));
    expect(screen.getByTestId("test-scene")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Next project" })).toBeNull();
    await vi.advanceTimersByTimeAsync(7000);
    await userEvent.click(await screen.findByRole("button", { name: "Next project" }));
    expect(onNext).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it("a tin pulses only while the current step needs it open: same cue as the first tool, gone the moment it opens, never for closing", () => {
    const { store } = makeStation();
    render(<StationScreen store={store} onNext={() => undefined} />);
    const s = () => store.getState();
    const tin = (t: "fasteners" | "paint") => screen.getByTestId(`tin-${t}`);
    const pulsingTins = () => (["fasteners", "paint"] as const).filter((t) => tin(t).classList.contains("is-pulsing"));
    const states: string[][] = [];
    /** Every pulsing tin is closed; record what pulsed. */
    const check = () => {
      for (const t of pulsingTins()) expect(tin(t).dataset.open).toBe("false");
      states.push(pulsingTins());
    };
    const act_ = (f: () => void) => {
      act(f);
      check();
    };
    const use = (t: "saw" | "hammer" | "clamp" | "brush") =>
      act_(() => {
        s().pickUp(t);
        s().dropTool(t, { zone: "toy", x: 44, y: 55 });
      });

    check();
    expect(pulsingTins()).toEqual([]);
    const firstToolCue = screen.getByRole("button", { name: "Saw" }).className;
    expect(firstToolCue).toContain("is-pulsing");

    use("saw"); // next: hammer, which needs the nails tin open
    expect(pulsingTins()).toEqual(["fasteners"]);
    // the same cue as the first tool: the same class, nothing else added
    const cueClasses = (el: HTMLElement) => [...el.classList].filter((c) => c.startsWith("is-"));
    expect(cueClasses(tin("fasteners"))).toEqual(["is-pulsing"]);

    act_(() => s().toggleTin("fasteners")); // opened: the pulse stops at once
    expect(pulsingTins()).toEqual([]);
    act_(() => s().toggleTin("paint")); // opening a tin that is not needed yet: nothing pulses
    act_(() => s().toggleTin("paint")); // closing it again: nothing pulses
    expect(pulsingTins()).toEqual([]);
    use("hammer");
    use("clamp"); // next: the brush, which needs the paint tin
    expect(pulsingTins()).toEqual(["paint"]);
    act_(() => s().toggleTin("fasteners")); // closing the nails tin, no longer needed: no pulse for it
    expect(pulsingTins()).toEqual(["paint"]);
    act_(() => s().toggleTin("paint"));
    expect(pulsingTins()).toEqual([]);
    use("brush");
    act_(() => s().choosePaint("hull", "red"));
    act_(() => s().choosePaint("sail", "white"));
    // the toy is done: whatever the tins do, nothing pulses (a closing cue would be a tidying nudge)
    for (const t of ["paint", "fasteners", "paint", "fasteners"] as const) {
      act_(() => s().toggleTin(t));
      expect(pulsingTins()).toEqual([]);
    }
    act_(() => s().pressTest());
    act_(() => s().testFinished());
    act_(() => s().toggleTin("paint"));
    expect(pulsingTins()).toEqual([]);
    // across every state seen, a tin pulsed only while closed (checked above) and only for those two steps
    const runs = states.map((x) => x.join(",")).filter((x, i, all) => x !== all[i - 1] && x !== "");
    expect(runs).toEqual(["fasteners", "paint"]);
  });
});
