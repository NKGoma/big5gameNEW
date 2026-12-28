import { mulberry32 } from "@little-worlds/measurement";
import { GameEventSchema, TOOL_IDS, type AnyGameEvent, type StationId } from "@little-worlds/schema";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { makeStation, makeTestSession } from "../../../test/fixtures.ts";
import { projectForStation } from "../../projects/projects.ts";
import { StationScreen } from "../../stations/StationScreen.tsx";
import { createStationStore, type StationStore } from "../../stations/store.ts";
import { TrainSetView } from "./TrainSetView.tsx";
import { TRAINSET_ARRIVAL_TEXT, TrainSetContext, arriveAfterWheels, createTrainSetStore } from "./store.ts";

const ofType = <T extends AnyGameEvent["type"]>(events: readonly AnyGameEvent[], t: T) =>
  events.filter((e) => e.type === t) as Extract<AnyGameEvent, { type: T }>[];

function setup() {
  const { session, time } = makeTestSession();
  session.start();
  session.consent();
  session.enterPhase("station");
  const trainset = createTrainSetStore({
    logger: session.logger,
    activeMsBetween: (a, b) => session.activity.activeMsBetween(a, b),
  });
  const station = (id: StationId) => {
    const store = createStationStore(projectForStation(id), {
      logger: session.logger,
      logSnapshot: (s) => session.logSnapshot(s),
      onStepComplete: arriveAfterWheels(trainset, id),
    });
    store.getState().enter();
    return store;
  };
  return { session, time, trainset, station, events: () => session.logger.events() as readonly AnyGameEvent[] };
}

/**
 * One random way of building a station: before each step, a few random moves (tools out and
 * back, tins opened and closed, scraps moved), then the step's tool on the toy.
 */
function buildRandomly(store: StationStore, rng: () => number) {
  const s = () => store.getState();
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rng() * xs.length)]!;
  for (const step of s().project.steps) {
    for (let n = Math.floor(rng() * 4); n > 0; n--) {
      const r = rng();
      if (r < 0.4) {
        const t = pick(TOOL_IDS);
        s().pickUp(t);
        s().dropTool(
          t,
          pick([
            { zone: "bench", x: 10 + rng() * 60, y: 58 },
            { zone: "floor", x: 5 + rng() * 70, y: 90 },
            { zone: "hook", hook: Math.floor(rng() * 6) },
          ] as const),
        );
      } else if (r < 0.7) s().toggleTin(pick(["fasteners", "paint"] as const));
      else {
        const loose = s().scraps.filter((x) => x.loc.at !== "bin");
        if (loose.length) s().moveScrap(pick(loose).id, { zone: "bin", x: 0, y: 0 });
      }
    }
    if (step.tin && !s().tins[step.tin]) s().toggleTin(step.tin);
    s().pickUp(step.tool);
    s().dropTool(step.tool, { zone: "toy", x: 40, y: 55 });
  }
  s().project.paintParts.forEach((part, i) => s().choosePaint(part.id, s().project.colors[i]!.id));
}

describe("train set arrival (PRD §7.4, §15)", () => {
  it("arrives exactly once, right after the wheels step at station 2, in every one of 100 random sessions", () => {
    const rng = mulberry32(2026_12_07);
    for (let n = 0; n < 100; n++) {
      const { station, events } = setup();
      for (const id of [1, 2, 3] as const) {
        const store = station(id);
        buildRandomly(store, rng);
        store.getState().pressTest();
        store.getState().testFinished();
        store.getState().leave();
      }
      const log = events();
      const arrive = ofType(log, "trainset_arrive");
      expect(arrive.map((e) => e.payload)).toEqual([{ stationId: 2, afterStep: "wheels" }]);
      const wheels = ofType(log, "step_complete").find((e) => e.payload.step === "attach_wheels")!;
      expect(wheels.payload.stationId).toBe(2);
      expect(arrive[0]!.seq).toBe(wheels.seq + 1);
      for (const e of log) expect(GameEventSchema.safeParse(e).success).toBe(true);
    }
  });

  it("with the module off it never arrives", () => {
    const { session } = makeTestSession();
    session.start();
    const store = createStationStore(projectForStation(2), {
      logger: session.logger,
      logSnapshot: () => true,
      onStepComplete: arriveAfterWheels(null, 2),
    });
    buildRandomly(store, mulberry32(1));
    expect(session.logger.events().filter((e) => e.type.startsWith("trainset_"))).toEqual([]);
  });
});

describe("train set store", () => {
  it("can be entered only once it has arrived; exit logs active and wall-clock time; actions are logged", () => {
    const { trainset, events, time } = setup();
    const t = () => trainset.getState();
    t().enter(1);
    expect(t().open).toBe(false);
    expect(t().arrive()).toBe(true);
    expect(t().arrive()).toBe(false);
    t().enter(2);
    t().act("go");
    t().act("go"); // already driving: nothing
    t().act("switch");
    t().act("horn");
    time.advance(5000);
    t().act("stop");
    t().exit();
    t().exit();
    const log = events();
    expect(ofType(log, "trainset_action").map((e) => e.payload.action)).toEqual(["go", "switch", "horn", "stop"]);
    const exit = ofType(log, "trainset_exit");
    expect(exit).toHaveLength(1);
    expect(exit[0]!.payload).toMatchObject({ stationId: 2, ms: 5000 });
    expect(exit[0]!.payload.activeMs).toBeLessThanOrEqual(5000);
    expect(ofType(log, "trainset_enter").map((e) => e.payload)).toEqual([{ stationId: 2 }]);
    for (const e of log) expect(GameEventSchema.safeParse(e).success).toBe(true);
  });
});

describe("train set on screen", () => {
  function renderStation(id: StationId, arrived: boolean) {
    const s = setup();
    const store = s.station(id);
    if (arrived) s.trainset.getState().arrive();
    const ui = render(
      <TrainSetContext.Provider value={s.trainset}>
        <StationScreen store={store} onNext={() => undefined} />
      </TrainSetContext.Provider>,
    );
    return { ...s, store, ui };
  }

  it("the Train set button appears with the delivery at station 2 and stays at station 3; the delivery text only at station 2", () => {
    const before = renderStation(2, false);
    expect(screen.queryByTestId("trainset-open")).toBeNull();
    act(() => before.trainset.getState().arrive());
    expect(screen.getByTestId("trainset-open")).toBeTruthy();
    expect(screen.getByTestId("trainset-arrival")).toHaveTextContent(TRAINSET_ARRIVAL_TEXT);
    expect(screen.getByTestId("trainset-arrival")).toHaveAttribute("role", "status");
    before.ui.unmount();
    renderStation(3, true);
    expect(screen.getByTestId("trainset-open")).toBeTruthy();
    expect(screen.queryByTestId("trainset-arrival")).toBeNull();
  });

  it("is not there at all with the module off", () => {
    const { store } = makeStation(2);
    const ui = render(<StationScreen store={store} onNext={() => undefined} />);
    expect(screen.queryByTestId("trainset-open")).toBeNull();
    expect(ui.container.textContent).not.toMatch(/train set/i);
  });

  it("the view: Go and Stop, Switch track, Horn, and Back to the bench", async () => {
    const { trainset, events } = setup();
    trainset.getState().arrive();
    trainset.getState().enter(2);
    const onExit = vi.fn();
    render(<TrainSetView store={trainset} onExit={onExit} />);
    expect(document.activeElement).toBe(screen.getByRole("dialog", { name: "Train set" }));
    await userEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(screen.getByTestId("trainset")).toHaveAttribute("data-running", "true");
    await userEvent.click(screen.getByRole("button", { name: "Switch track" }));
    expect(screen.getByRole("button", { name: "Switch track" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Horn" }));
    await userEvent.click(screen.getByRole("button", { name: "Stop" }));
    await userEvent.click(screen.getByRole("button", { name: "Back to the bench" }));
    expect(onExit).toHaveBeenCalled();
    expect(trainset.getState().open).toBe(false);
    expect(
      events()
        .filter((e) => e.type.startsWith("trainset_"))
        .map((e) => e.type),
    ).toEqual([
      "trainset_arrive",
      "trainset_enter",
      "trainset_action",
      "trainset_action",
      "trainset_action",
      "trainset_action",
      "trainset_exit",
    ]);
  });
});
