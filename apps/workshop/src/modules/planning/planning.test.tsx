import { GameEventSchema, type AnyGameEvent, type StationId } from "@little-worlds/schema";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { makeStation, makeTestSession } from "../../../test/fixtures.ts";
import { REQUESTS } from "../commitments/requests.ts";
import { StationScreen } from "../../stations/StationScreen.tsx";
import { layoutProblems } from "../../stations/settle.ts";
import { ridgeNeeded, type StationStore } from "../../stations/store.ts";
import { AidView } from "./AidView.tsx";
import { PLAN_STEPS, PlanningContext, createPlanningStore } from "./store.ts";

const ofType = <T extends AnyGameEvent["type"]>(events: readonly AnyGameEvent[], t: T) =>
  events.filter((e) => e.type === t) as Extract<AnyGameEvent, { type: T }>[];

/** Does one step of the station's project (its tin opened first, its tool on the toy). */
function doStep(store: StationStore) {
  const s = store.getState();
  const step = s.project.steps[s.stepsDone]!;
  if (step.tin && !store.getState().tins[step.tin]) store.getState().toggleTin(step.tin);
  store.getState().pickUp(step.tool);
  store.getState().dropTool(step.tool, { zone: "toy", x: 40, y: 55 });
}

function planningSetup() {
  const { session, time } = makeTestSession();
  session.start();
  session.consent();
  const planning = createPlanningStore({
    logger: session.logger,
    activeMsBetween: (a, b) => session.activity.activeMsBetween(a, b),
  });
  return { session, time, planning, events: () => session.logger.events() as readonly AnyGameEvent[] };
}

describe("the ridge piece (PRD §7.3)", () => {
  it("is on its sill at station 3 with the module on, and nowhere without it or at other stations", () => {
    expect(makeStation(3, { ridge: true }).store.getState().ridge).toEqual({ at: "sill" });
    expect(makeStation(3).store.getState().ridge).toBeNull();
    expect(makeStation(1, { ridge: false }).store.getState().ridge).toBeNull();
  });

  it("taken before the walls: the roof step is done with the hammer as usual and uses the piece up", () => {
    const { store, events } = makeStation(3, { ridge: true });
    store.getState().moveRidge({ zone: "bench", x: 30, y: 58 });
    expect(store.getState().ridge).toMatchObject({ at: "bench" });
    doStep(store); // saw
    doStep(store); // walls
    expect(ridgeNeeded(store.getState())).toBe(false);
    doStep(store); // roof
    expect(store.getState().stepsDone).toBe(3);
    expect(store.getState().ridge).toEqual({ at: "used" });
    const moves = ofType(events(), "ridge_move");
    expect(moves.map((e) => e.payload)).toEqual([{ stationId: 3, from: "sill", to: "bench" }]);
    const walls = ofType(events(), "step_complete").find((e) => e.payload.step === "assemble_walls")!;
    expect(moves[0]!.seq).toBeLessThan(walls.seq);
    for (const e of events()) expect(GameEventSchema.safeParse(e).success).toBe(true);
  });

  it("not taken: the roof waits for it (the hammer rests where it lands), with no message; fetching it lets the roof go on", () => {
    const { store, events } = makeStation(3, { ridge: true });
    doStep(store);
    doStep(store);
    expect(ridgeNeeded(store.getState())).toBe(true);
    const before = events().length;
    doStep(store); // the hammer on the toy without the piece
    expect(store.getState().stepsDone).toBe(2);
    expect(store.getState().tools.hammer.at).not.toBe("used");
    const after = events().slice(before);
    expect(after.some((e) => e.type === "step_complete")).toBe(false);
    expect(after.map((e) => e.type)).not.toContain("error");
    store.getState().moveRidge({ zone: "floor", x: 40, y: 90 });
    expect(ridgeNeeded(store.getState())).toBe(false);
    doStep(store);
    expect(store.getState().stepsDone).toBe(3);
    expect(ofType(events(), "ridge_move").map((e) => e.payload)).toEqual([{ stationId: 3, from: "sill", to: "floor" }]);
  });

  it("put down, it settles like a scrap: tools and scraps keep their places and grab areas clear of it", () => {
    const { store } = makeStation(3, { ridge: true });
    doStep(store); // scraps on the bench
    for (const x of [20, 30, 45, 60]) {
      store.getState().moveRidge({ zone: "bench", x, y: 58 });
      const s = store.getState();
      const r = s.ridge as { x: number; y: number };
      expect(
        layoutProblems({ tools: s.tools, scraps: [...s.scraps, { id: -1, loc: { at: "bench", ...r } }], reserved: [] }),
      ).toEqual([]);
    }
    expect(ofType(makeStation(3, { ridge: true }).events(), "ridge_move")).toEqual([]);
  });

  it("cannot be moved once used, or while testing", () => {
    const { store, events } = makeStation(3, { ridge: true });
    store.getState().moveRidge({ zone: "bench", x: 30, y: 58 });
    for (let i = 0; i < store.getState().project.steps.length; i++) doStep(store);
    store.getState().moveRidge({ zone: "floor", x: 30, y: 90 });
    expect(store.getState().ridge).toEqual({ at: "used" });
    expect(ofType(events(), "ridge_move")).toHaveLength(1);
  });
});

describe("planning aids store", () => {
  it("opens one aid at a time; closing logs active and wall-clock time", () => {
    const { planning, events, time } = planningSetup();
    const p = () => planning.getState();
    p().openAid("checklist", 3);
    p().openAid("blueprint", 3); // one at a time: ignored
    time.advance(4000);
    p().close();
    p().close();
    p().openAid("blueprint", 3);
    time.advance(1500);
    p().close();
    const log = events();
    expect(ofType(log, "planning_aid_open").map((e) => e.payload)).toEqual([
      { aid: "checklist", stationId: 3 },
      { aid: "blueprint", stationId: 3 },
    ]);
    const closes = ofType(log, "planning_aid_close");
    expect(closes.map((e) => [e.payload.aid, e.payload.ms])).toEqual([
      ["checklist", 4000],
      ["blueprint", 1500],
    ]);
    for (const c of closes) expect(c.payload.activeMs).toBeLessThanOrEqual(c.payload.ms);
    for (const e of log) expect(GameEventSchema.safeParse(e).success).toBe(true);
  });
});

describe("planning aids on screen", () => {
  function renderStation(id: StationId, on: boolean) {
    const s = makeStation(id, { ridge: on && id === 3 });
    const planning = createPlanningStore({ logger: s.session.logger, activeMsBetween: () => 0 });
    render(
      <PlanningContext.Provider value={on ? planning : null}>
        <StationScreen store={s.store} onNext={() => undefined} />
      </PlanningContext.Provider>,
    );
    return { ...s, planning };
  }

  it("station 3 shows Blueprint and Checklist, plain and in alphabetical order, and the ridge piece on its sill", async () => {
    const { planning } = renderStation(3, true);
    const buttons = screen.getAllByRole("button").filter((b) => b.dataset.testid?.startsWith("aid-open-"));
    expect(buttons.map((b) => b.textContent)).toEqual(["Blueprint", "Checklist"]);
    expect(buttons[0]!.className).toBe(buttons[1]!.className);
    expect(screen.getByTestId("ridge")).toHaveAttribute("data-at", "sill");
    expect(screen.getByTestId("ridge").className).not.toMatch(/is-pulsing/);
    await userEvent.click(buttons[1]!);
    expect(planning.getState().open).toBe("checklist");
  });

  it("is not there at stations 1 and 2, nor anywhere with the module off", () => {
    renderStation(2, true);
    expect(screen.queryByTestId("aid-open-blueprint")).toBeNull();
    document.body.innerHTML = "";
    renderStation(3, false);
    expect(screen.queryByTestId("aid-open-checklist")).toBeNull();
    expect(screen.queryByTestId("ridge")).toBeNull();
  });

  it("when the roof needs the piece, the step badge shows it and the piece pulses; no words are added", () => {
    const { store } = renderStation(3, true);
    const text = () => screen.getByTestId("station").textContent;
    const before = text();
    act(() => {
      doStep(store);
      doStep(store);
    });
    expect(screen.getByTestId("step-badge").querySelector(".badge-ridge")).not.toBeNull();
    expect(screen.getByTestId("ridge").className).toMatch(/is-pulsing/);
    expect(screen.getByTestId("toy")).toHaveAccessibleName(/ridge piece and/);
    expect(text()).toBe(before);
    act(() => store.getState().moveRidge({ zone: "bench", x: 20, y: 58 }));
    expect(screen.getByTestId("step-badge").querySelector(".badge-ridge")).toBeNull();
    expect(screen.getByTestId("ridge")).toHaveAttribute("data-at", "bench");
    expect(screen.getByTestId("ridge").className).not.toMatch(/is-pulsing/);
  });
});

describe("the aids", () => {
  it("the checklist lists the steps and the accepted requests not made yet, as plain text", () => {
    const { planning } = planningSetup();
    planning.getState().openAid("checklist", 3);
    render(<AidView aid="checklist" store={planning} openItems={[REQUESTS[0]!]} onClose={() => undefined} />);
    const dialog = screen.getByRole("dialog", { name: "Checklist" });
    expect(document.activeElement).toBe(dialog);
    const items = within(dialog)
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(items.slice(0, PLAN_STEPS.length)).toEqual([...PLAN_STEPS]);
    expect(items[PLAN_STEPS.length]).toMatch(new RegExp(`^${REQUESTS[0]!.item}:`));
    expect(dialog.querySelector("svg")).toBeNull();
  });

  it("the blueprint draws the same steps; Close closes it and logs it", async () => {
    const { planning, events } = planningSetup();
    planning.getState().openAid("blueprint", 3);
    const onClose = vi.fn();
    render(<AidView aid="blueprint" store={planning} openItems={[]} onClose={onClose} />);
    const dialog = screen.getByRole("dialog", { name: "Blueprint" });
    expect(
      within(dialog)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(PLAN_STEPS.map((s, i) => `${i + 1}${s}`));
    expect(dialog.querySelectorAll("svg").length).toBeGreaterThan(PLAN_STEPS.length);
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
    expect(ofType(events(), "planning_aid_close").map((e) => e.payload.aid)).toEqual(["blueprint"]);
  });
});
