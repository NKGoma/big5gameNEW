import { render, screen, within } from "@testing-library/react";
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
});
