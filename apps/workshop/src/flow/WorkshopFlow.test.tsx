import type { AnyGameEvent, ConsentText, StationId, WorkshopConfig } from "@little-worlds/schema";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import consent from "../../public/consent.json";
import { makeTestSession } from "../../test/fixtures.ts";
import { WorkshopProvider } from "../config/AppContext.tsx";
import { answerOrderFor } from "../modules/commitments/store.ts";
import { projectForStation, tinLabel, TOOL_LABELS } from "../projects/projects.ts";
import { WorkshopFlow } from "./WorkshopFlow.tsx";

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

function renderFlow(over: Partial<WorkshopConfig> = {}, participantId = "p1") {
  const { session, time } = makeTestSession(over, participantId);
  session.start();
  session.consent();
  session.enterPhase("intro");
  const user = userEvent.setup();
  render(
    <WorkshopProvider value={{ session, config: session.config, consent: consent as ConsentText, debug: false }}>
      <WorkshopFlow initialStep="intro" />
    </WorkshopProvider>,
  );
  return { session, time, user, events: () => session.logger.events() as readonly AnyGameEvent[] };
}

type User = ReturnType<typeof userEvent.setup>;

/** Builds and tests the current station through the click / keyboard menu, then waits for the test to play. */
async function buildAndTest(user: User, id: StationId) {
  const project = projectForStation(id);
  for (const step of project.steps) {
    if (step.tin) {
      const tin = screen.getByRole("button", { name: tinLabel(step.tin, project.fasteners) });
      if (tin.getAttribute("aria-pressed") !== "true") await user.click(tin);
    }
    await user.click(screen.getByRole("button", { name: TOOL_LABELS[step.tool] }));
    await user.click(screen.getByRole("menuitem", { name: "Toy" }));
  }
  for (const [i, part] of project.paintParts.entries()) {
    await user.click(screen.getByTestId(`paint-${part.id}-${project.colors[i]!.id}`));
  }
  await user.click(screen.getByRole("button", { name: project.testLabel }));
  // the whole test animation and the time after it: no request appears
  for (let t = 0; t < 12_000; t += 500) {
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(screen.queryByTestId("offer")).toBeNull();
  }
  expect(screen.getByTestId("next-project")).toBeTruthy();
}

async function answer(user: User, request: string, accept: boolean) {
  const offer = screen.getByTestId("offer");
  expect(offer).toHaveAttribute("data-request", request);
  await user.click(within(offer).getByRole("button", { name: accept ? "Sure" : "Sorry, not this time" }));
  expect(screen.queryByTestId("offer")).toBeNull();
}

async function next(user: User) {
  await user.click(screen.getByTestId("next-project"));
  await act(() => vi.advanceTimersByTimeAsync(3000)); // the walk
}

const seqOf = (events: readonly AnyGameEvent[], pred: (e: AnyGameEvent) => boolean) => events.find(pred)!.seq;

describe("request timing (PRD §7.1): on arrival, never after a test", { timeout: 60_000 }, () => {
  it("each request opens on arrival at its station, after station_enter and before any building", async () => {
    const { user, events } = renderFlow();
    await user.click(screen.getByRole("button", { name: "Begin" }));
    for (const [id, request] of [
      [1, "top"],
      [2, "whistle"],
      [3, "yoyo"],
    ] as const) {
      expect(screen.getByTestId("station")).toHaveAttribute("data-station", String(id));
      // the station is behind the dialog and cannot be used meanwhile
      expect(screen.getByTestId("station")).toHaveAttribute("inert");
      const enter = seqOf(events(), (e) => e.type === "station_enter" && e.payload.stationId === id);
      const offer = seqOf(events(), (e) => e.type === "commitment_offer" && e.payload.requestId === request);
      expect(offer).toBe(enter + 1);
      await answer(user, request, id !== 2);
      expect(screen.getByTestId("station")).not.toHaveAttribute("inert");
      await buildAndTest(user, id);
      await next(user);
    }
    expect(screen.getByTestId("festival")).toBeTruthy();

    // no commitment_offer (and no offer dialog) between any station's test_pressed and station_leave
    const log = events();
    for (const id of [1, 2, 3] as const) {
      const test = seqOf(log, (e) => e.type === "test_pressed" && e.payload.stationId === id);
      const leave = seqOf(log, (e) => e.type === "station_leave" && e.payload.stationId === id);
      expect(log.filter((e) => e.type === "commitment_offer" && e.seq > test && e.seq < leave)).toEqual([]);
      // and nothing at all from the commitments module in that window
      expect(log.filter((e) => e.type.startsWith("commitment_") && e.seq > test && e.seq < leave)).toEqual([]);
    }
    expect(log.filter((e) => e.type === "commitment_offer")).toHaveLength(3);
  });

  it("the answer order is the participant's, logged with every offer, and focus starts on the question", async () => {
    const { user, events, session } = renderFlow();
    await user.click(screen.getByRole("button", { name: "Begin" }));
    const order = answerOrderFor(session.seed);
    const dialog = screen.getByRole("dialog");
    expect(document.activeElement).toBe(screen.getByText(/Could you make me a small spinning top/));
    const labels = within(dialog)
      .getAllByRole("button")
      .map((b) => b.textContent);
    expect(labels).toEqual(order === "accept_first" ? ["Sure", "Sorry, not this time"] : ["Sorry, not this time", "Sure"]);
    const offers = events().filter((e) => e.type === "commitment_offer");
    expect(offers.map((e) => e.payload)).toEqual([{ requestId: "top", answerOrder: order }]);
  });

  it("the train set arrives at station 2 after the wheels step; going there blocks the station; back puts focus on its button", async () => {
    const { user, events } = renderFlow({
      modules: { commitments: false, sanding: false, trainSet: true, planningAids: false },
    });
    await user.click(screen.getByRole("button", { name: "Begin" }));
    await buildAndTest(user, 1);
    expect(screen.queryByTestId("trainset-open")).toBeNull();
    await next(user);
    // station 2: saw, then the wheels (screws tin + screwdriver)
    await user.click(screen.getByRole("button", { name: "Saw" }));
    await user.click(screen.getByRole("menuitem", { name: "Toy" }));
    expect(screen.queryByTestId("trainset-open")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Screws tin" }));
    await user.click(screen.getByRole("button", { name: "Screwdriver" }));
    await user.click(screen.getByRole("menuitem", { name: "Toy" }));
    expect(screen.getByTestId("trainset-arrival")).toHaveTextContent("Your train set is here!");
    await user.click(screen.getByTestId("trainset-open"));
    expect(screen.getByTestId("station")).toHaveAttribute("inert");
    await user.click(screen.getByRole("button", { name: "Go" }));
    await user.click(screen.getByRole("button", { name: "Back to the bench" }));
    expect(screen.queryByTestId("trainset")).toBeNull();
    expect(screen.getByTestId("station")).not.toHaveAttribute("inert");
    expect(document.activeElement).toBe(screen.getByTestId("trainset-open"));
    // the locomotive was waiting, unfinished: carry on
    await user.click(screen.getByRole("button", { name: "Hammer" }));
    await user.click(screen.getByRole("menuitem", { name: "Toy" }));
    await user.click(screen.getByRole("button", { name: "Paint tin" }));
    await user.click(screen.getByRole("button", { name: "Paintbrush" }));
    await user.click(screen.getByRole("menuitem", { name: "Toy" }));
    await user.click(screen.getByTestId("paint-body-green"));
    await user.click(screen.getByTestId("paint-cab-red"));
    await user.click(screen.getByRole("button", { name: "Run train" }));
    expect(screen.queryByTestId("trainset-open")).toBeNull(); // not during the test
    await act(() => vi.advanceTimersByTimeAsync(7000));
    await next(user);
    // station 3: still there, without the delivery text
    expect(screen.getByTestId("trainset-open")).toBeTruthy();
    expect(screen.queryByTestId("trainset-arrival")).toBeNull();
    const types = events()
      .filter((e) => e.type.startsWith("trainset_"))
      .map((e) => e.type);
    expect(types).toEqual(["trainset_arrive", "trainset_enter", "trainset_action", "trainset_exit"]);
  });

  it("planning aids: only at station 3, they block the station while open, and focus returns; the ridge piece is fetched by menu", async () => {
    const { user, events } = renderFlow({
      modules: { commitments: false, sanding: false, trainSet: false, planningAids: true },
    });
    await user.click(screen.getByRole("button", { name: "Begin" }));
    for (const id of [1, 2] as const) {
      expect(screen.queryByTestId("aid-open-checklist")).toBeNull();
      expect(screen.queryByTestId("ridge")).toBeNull();
      await buildAndTest(user, id);
      await next(user);
    }
    expect(screen.getByTestId("ridge")).toHaveAttribute("data-at", "sill");
    for (const aid of ["checklist", "blueprint"] as const) {
      await user.click(screen.getByTestId(`aid-open-${aid}`));
      expect(screen.getByTestId(`aid-${aid}`)).toBeTruthy();
      expect(screen.getByTestId("station")).toHaveAttribute("inert");
      await user.click(screen.getByRole("button", { name: "Close" }));
      expect(screen.queryByTestId(`aid-${aid}`)).toBeNull();
      expect(document.activeElement).toBe(screen.getByTestId(`aid-open-${aid}`));
    }
    await user.click(screen.getByRole("button", { name: "Ridge piece" }));
    await user.click(screen.getByRole("menuitem", { name: "Bench" }));
    expect(screen.getByTestId("ridge")).toHaveAttribute("data-at", "bench");
    await buildAndTest(user, 3);
    expect(screen.queryByTestId("ridge")).toBeNull(); // fitted into the roof
    const types = events()
      .filter((e) => /^(planning_aid|ridge)_/.test(e.type))
      .map((e) => e.type);
    expect(types).toEqual(["planning_aid_open", "planning_aid_close", "planning_aid_open", "planning_aid_close", "ridge_move"]);
  });

  it("watching is active (activity tracking): the walk and the festival need no input; afterwards the grace period runs as usual", async () => {
    const { user, time, session, events } = renderFlow({
      modules: { commitments: false, sanding: false, trainSet: false, planningAids: false },
    });
    await user.click(screen.getByRole("button", { name: "Begin" }));
    await buildAndTest(user, 1);
    await user.click(screen.getByTestId("next-project"));
    // the walk: the player watches, longer than the idle threshold without input
    time.advance(40_000);
    expect(session.activity.isActive()).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(3000)); // the walk ends: station 2
    time.advance(16_000);
    expect(session.activity.isActive()).toBe(false); // standing still at a bench is idle again
    await buildAndTest(user, 2);
    await next(user);
    await buildAndTest(user, 3);
    await user.click(screen.getByTestId("next-project"));
    expect(screen.getByTestId("festival")).toBeTruthy();
    time.advance(60_000); // watching the finale, then reading it before Finish
    expect(session.activity.isActive()).toBe(true);
    const idles = events().filter(
      (e) => e.type === "idle_start" && e.seq > events().find((x) => x.type === "festival_start")!.seq,
    );
    expect(idles).toEqual([]);
  });

  it("with the module off: Begin opens station 1, and no request ever opens", async () => {
    const { user, events } = renderFlow({
      modules: { commitments: false, sanding: false, trainSet: false, planningAids: false },
    });
    await user.click(screen.getByRole("button", { name: "Begin" }));
    for (const id of [1, 2, 3] as const) {
      expect(screen.queryByTestId("offer")).toBeNull();
      await buildAndTest(user, id);
      await next(user);
    }
    expect(events().filter((e) => e.type.startsWith("commitment_"))).toEqual([]);
    // every module off: no module event at all
    expect(events().filter((e) => /^(commitment|sanding|trainset|planning|ridge)_/.test(e.type))).toEqual([]);
    expect(screen.queryByTestId("trainset-open")).toBeNull();
  });
});
