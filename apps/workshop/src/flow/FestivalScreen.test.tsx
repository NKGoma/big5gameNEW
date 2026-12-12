import { TOOL_IDS } from "@little-worlds/schema";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { makeStation } from "../../test/fixtures.ts";
import type { StationStore } from "../stations/store.ts";
import { homeHook } from "../stations/types.ts";
import { FestivalScreen } from "./FestivalScreen.tsx";
import { WalkScreen } from "./WalkScreen.tsx";

/** Builds the station's toy, painting part i with color i, then tests it. */
function build(store: StationStore) {
  const s = () => store.getState();
  for (const step of s().project.steps) {
    if (step.tin && !s().tins[step.tin]) s().toggleTin(step.tin);
    s().pickUp(step.tool);
    s().dropTool(step.tool, { zone: "toy", x: 44, y: 55 });
  }
  s().project.paintParts.forEach((part, i) => s().choosePaint(part.id, s().project.colors[i]!.id));
  s().pressTest();
  s().testFinished();
}

function tidy(store: StationStore) {
  const s = () => store.getState();
  for (const t of TOOL_IDS) {
    if (s().tools[t].at === "hook") continue;
    s().pickUp(t);
    s().dropTool(t, { zone: "hook", hook: homeHook(t) });
  }
  for (const tin of ["fasteners", "paint"] as const) if (s().tins[tin]) s().toggleTin(tin);
  s().sweep(
    s()
      .scraps.filter((x) => x.loc.at !== "bin")
      .map((x) => x.id),
  );
}

function stations(tidied: boolean): StationStore[] {
  return ([1, 2, 3] as const).map((id) => {
    const { store } = makeStation(id);
    build(store);
    if (tidied) tidy(store);
    store.getState().leave();
    return store;
  });
}

const festival = (stores: StationStore[], canFinish: boolean) => (
  <FestivalScreen
    toys={stores.map((s) => ({ project: s.getState().project, paint: s.getState().paint }))}
    canFinish={canFinish}
    onFinish={() => undefined}
  />
);

describe("FestivalScreen", () => {
  it("is identical whatever the player tidied (guardrail 7)", () => {
    const never = stations(false);
    const all = stations(true);
    expect(all.every((s) => s.getState().scraps.every((x) => x.loc.at === "bin"))).toBe(true);
    const a = render(festival(never, true)).container.innerHTML;
    const b = render(festival(all, true)).container.innerHTML;
    expect(a).toBe(b);
  });

  it("says nothing: no text until the Finish button, which comes after the scene has played", () => {
    const { container, rerender } = render(festival(stations(false), false));
    expect(container.textContent).toBe("");
    expect(screen.queryByRole("button")).toBeNull();
    rerender(festival(stations(false), true));
    expect(container.textContent).toBe("Finish");
    expect(screen.getByRole("button", { name: "Finish" })).toBeTruthy();
  });
});

describe("WalkScreen", () => {
  it("shows both stations frozen: nothing can be pressed, no test ids, hidden from assistive tech", () => {
    const [from, to] = stations(false);
    const { container } = render(<WalkScreen from={from!} to={to!} />);
    const frozen = container.querySelectorAll(".scene-frozen");
    expect(frozen).toHaveLength(2);
    for (const f of frozen) {
      expect(f.getAttribute("aria-hidden")).toBe("true");
      expect(f.hasAttribute("inert")).toBe(true);
      expect(f.querySelectorAll("[data-testid]")).toHaveLength(0);
    }
    // the tools and tins are drawn (as the player left them) but sit inside the inert scenes
    const buttons = container.querySelectorAll("button");
    expect(buttons.length).toBeGreaterThan(0);
    expect([...buttons].every((b) => b.closest("[inert]") !== null)).toBe(true);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    // the only text is dnd-kit's screen-reader help, and it is inside the hidden scenes too
    const outside = [...container.querySelectorAll("*")].filter(
      (el) => !el.closest("[aria-hidden='true']") && el.children.length === 0,
    );
    expect(outside.map((el) => el.textContent?.trim()).filter(Boolean)).toEqual([]);
  });
});
