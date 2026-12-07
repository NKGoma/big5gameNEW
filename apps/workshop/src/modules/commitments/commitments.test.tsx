import { GameEventSchema, REQUEST_IDS, TOOL_IDS, type AnyGameEvent } from "@little-worlds/schema";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { makeStation } from "../../../test/fixtures.ts";
import { FestivalScreen } from "../../flow/FestivalScreen.tsx";
import { projectForStation } from "../../projects/projects.ts";
import { StationScreen } from "../../stations/StationScreen.tsx";
import { TOY_BOX, toolBox } from "../../stations/settle.ts";
import { OfferDialog } from "./OfferDialog.tsx";
import { ACCEPT_LABEL, DECLINE_LABEL, REQUESTS, requestDef, requestOnArrival } from "./requests.ts";
import { CommitmentsContext, answerOrderFor, createCommitmentStore } from "./store.ts";

const ofType = <T extends AnyGameEvent["type"]>(events: readonly AnyGameEvent[], t: T) =>
  events.filter((e) => e.type === t) as Extract<AnyGameEvent, { type: T }>[];

function setup(stationId: 1 | 2 | 3 = 1) {
  const st = makeStation(stationId);
  const commitments = createCommitmentStore(st.session.logger, "accept_first");
  return { ...st, commitments, c: () => commitments.getState() };
}

describe("the requests (PRD §7.1)", () => {
  it("three requests, offered on arrival at stations 1, 2 and 3, in schema order", () => {
    expect(REQUESTS.map((r) => r.id)).toEqual([...REQUEST_IDS]);
    expect(requestOnArrival(1)?.id).toBe("top");
    expect(requestOnArrival(2)?.id).toBe("whistle");
    expect(requestOnArrival(3)?.id).toBe("yoyo");
  });

  it("are worded alike: the same frame, 'No rush', no obligation or reward", () => {
    for (const r of REQUESTS) {
      expect(r.offerText).toMatch(/^Could you make me a small .+ for the festival\? No rush\.$/);
      expect(r.offerText).not.toMatch(/must|promise|please|thank|reward|gift for you/i);
    }
    expect([ACCEPT_LABEL, DECLINE_LABEL]).toEqual(["Sure", "Sorry, not this time"]);
  });

  it("each item takes two steps with tools every project needs, so making one never takes out an extra tool", () => {
    for (const r of REQUESTS) {
      expect(r.steps).toHaveLength(2);
      for (const step of r.steps) {
        for (const id of [1, 2, 3] as const) {
          expect(projectForStation(id).steps.map((s) => s.tool)).toContain(step.tool);
        }
      }
    }
  });

  it("are asked by three different villagers", () => {
    expect(new Set(REQUESTS.map((r) => r.villager)).size).toBe(3);
  });
});

describe("commitment store", () => {
  it("offers each request once and logs the answer", () => {
    const { c, events } = setup();
    expect(c().offer("top")).toBe(true);
    expect(c().offer("whistle")).toBe(false); // one at a time
    c().respond(true);
    expect(c().offer("top")).toBe(false); // never twice
    expect(c().offer("whistle")).toBe(true);
    c().respond(false);
    expect(c().status).toEqual({ top: "accepted", whistle: "declined", yoyo: "unoffered" });
    expect(c().open).toBeNull();
    expect(
      events()
        .map((e) => e.type)
        .slice(-4),
    ).toEqual(["commitment_offer", "commitment_response", "commitment_offer", "commitment_response"]);
    expect(ofType(events(), "commitment_offer").map((e) => e.payload)).toEqual([
      { requestId: "top", answerOrder: "accept_first" },
      { requestId: "whistle", answerOrder: "accept_first" },
    ]);
    expect(ofType(events(), "commitment_response").map((e) => e.payload)).toEqual([
      { requestId: "top", accepted: true },
      { requestId: "whistle", accepted: false },
    ]);
  });

  it("makes an accepted item with its tools in order; fulfilled once, at the station where it was finished", () => {
    const { c, events } = setup();
    c().offer("top");
    c().respond(true);
    expect(c().makeStep("top", "hammer", 1)).toBe(false); // the saw comes first
    expect(c().makeStep("top", "saw", 1)).toBe(true);
    expect(c().nextTool("top")).toBe("hammer");
    expect(c().makeStep("top", "hammer", 2)).toBe(true);
    expect(c().makeStep("top", "hammer", 2)).toBe(false);
    expect(c().nextTool("top")).toBeNull();
    expect(c().fulfilled()).toEqual(["top"]);
    expect(ofType(events(), "commitment_step").map((e) => e.payload)).toEqual([
      { requestId: "top", stationId: 1, step: 1, toolId: "saw" },
      { requestId: "top", stationId: 2, step: 2, toolId: "hammer" },
    ]);
    expect(ofType(events(), "commitment_fulfilled").map((e) => e.payload)).toEqual([{ requestId: "top", stationId: 2 }]);
    for (const e of events()) expect(GameEventSchema.safeParse(e).success).toBe(true);
  });

  it("a declined or never-offered request can't be made and has no tool", () => {
    const { c } = setup();
    c().offer("top");
    c().respond(false);
    expect(c().nextTool("top")).toBeNull();
    expect(c().makeStep("top", "saw", 1)).toBe(false);
    expect(c().nextTool("yoyo")).toBeNull();
    expect(c().fulfilled()).toEqual([]);
  });
});

describe("request shelf at a station", () => {
  function renderStation(stationId: 1 | 2 | 3 = 1) {
    const s = setup(stationId);
    const ui = render(
      <CommitmentsContext.Provider value={s.commitments}>
        <StationScreen store={s.store} onNext={() => undefined} />
      </CommitmentsContext.Provider>,
    );
    return { ...s, ui };
  }

  it("is a plain empty shelf until a request is accepted; a declined request leaves nothing", () => {
    const { ui, c } = renderStation();
    expect(ui.container.querySelector(".request-shelf")).not.toBeNull();
    expect(screen.queryByTestId("item-top")).toBeNull();
    act(() => {
      c().offer("top");
      c().respond(false);
    });
    expect(screen.queryByTestId("item-top")).toBeNull();
    act(() => {
      c().offer("whistle");
      c().respond(true);
    });
    expect(screen.getByTestId("item-whistle")).toHaveAttribute("data-stage", "0");
    expect(screen.getByRole("img", { name: "Whistle. Next: saw" })).toBeTruthy();
  });

  it("the keyboard menu lists open items among the places, alphabetically; the right tool makes a step and rests on the bench", async () => {
    const { c, store, events } = renderStation();
    act(() => {
      c().offer("top");
      c().respond(true);
    });
    await userEvent.click(screen.getByRole("button", { name: "Saw" }));
    const items = within(screen.getByRole("menu"))
      .getAllByRole("menuitem")
      .map((b) => b.textContent);
    expect(items).toEqual(["Bench", "Floor", "Hook 5", "Shelf", "Spinning top", "Toy"]);
    await userEvent.click(screen.getByRole("menuitem", { name: "Spinning top" }));
    expect(c().stepsDone.top).toBe(1);
    const saw = store.getState().tools.saw;
    expect(saw.at).toBe("bench");
    // like a tool used on the toy: never over the toy
    const b = toolBox(saw as { x: number; y: number });
    expect(b.x1 <= TOY_BOX.x0 || b.x0 >= TOY_BOX.x1).toBe(true);
    expect(
      events()
        .map((e) => e.type)
        .slice(-3),
    ).toEqual(["tool_pickup", "tool_drop", "commitment_step"]);
    expect(screen.getByTestId("item-top")).toHaveAttribute("data-stage", "1");
    // the toy's own step did not move: the item is separate from the project
    expect(store.getState().stepsDone).toBe(0);
  });

  it("the wrong tool on an item just lands on the floor below; nothing is made, nothing is said", async () => {
    const { c, store, events, ui } = renderStation();
    act(() => {
      c().offer("top");
      c().respond(true);
    });
    const textBefore = ui.container.textContent;
    await userEvent.click(screen.getByRole("button", { name: "Hammer" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Spinning top" }));
    expect(c().stepsDone.top).toBe(0);
    expect(store.getState().tools.hammer.at).toBe("floor");
    expect(ofType(events(), "commitment_step")).toHaveLength(0);
    expect(ui.container.textContent).toBe(textBefore);
  });

  it("a made item stays on the shelf, finished, and is no longer a destination", async () => {
    const { c } = renderStation();
    act(() => {
      c().offer("top");
      c().respond(true);
      c().makeStep("top", "saw", 1);
      c().makeStep("top", "hammer", 1);
    });
    expect(screen.getByTestId("item-top")).toHaveAttribute("data-stage", "2");
    expect(screen.getByRole("img", { name: "Spinning top" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Saw" }));
    expect(screen.queryByRole("menuitem", { name: "Spinning top" })).toBeNull();
  });

  it("with the module off there is no request shelf, no item and no menu entry", async () => {
    const { store } = makeStation();
    const ui = render(<StationScreen store={store} onNext={() => undefined} />);
    expect(ui.container.querySelector(".request-shelf, .request-item")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Saw" }));
    expect(
      within(screen.getByRole("menu"))
        .getAllByRole("menuitem")
        .map((b) => b.textContent),
    ).toEqual(["Bench", "Floor", "Hook 5", "Shelf", "Toy"]);
  });

  it("no tool used on an item adds a tool the project does not need (extra tools out stays 0)", () => {
    for (const id of [1, 2, 3] as const) {
      const { c, store } = setup(id);
      c().offer("top");
      c().respond(true);
      for (const tool of requestDef("top").steps.map((s) => s.tool)) {
        store.getState().pickUp(tool);
        store.getState().restItemTool(tool);
        c().makeStep("top", tool, id);
      }
      const required = new Set(projectForStation(id).steps.map((s) => s.tool));
      const out = TOOL_IDS.filter((t) => store.getState().tools[t].at !== "hook");
      expect(out.every((t) => required.has(t))).toBe(true);
    }
  });
});

describe("answer order (PRD §7.1): counterbalanced per participant, seeded", () => {
  it("is fixed for a seed and splits participants about half and half", () => {
    expect(answerOrderFor(12345)).toBe(answerOrderFor(12345));
    const n = 2000;
    let accept = 0;
    for (let seed = 0; seed < n; seed++) if (answerOrderFor(seed * 7919) === "accept_first") accept++;
    expect(accept / n).toBeGreaterThan(0.45);
    expect(accept / n).toBeLessThan(0.55);
  });
});

describe("OfferDialog", () => {
  const FIRST = REQUESTS[0]!;
  it("puts the focus on the question (no answer preselected); Escape and clicks outside do nothing", async () => {
    const onAnswer = vi.fn();
    render(<OfferDialog request={FIRST} order="accept_first" onAnswer={onAnswer} />);
    const dialog = screen.getByRole("dialog", { name: FIRST.offerText });
    expect(document.activeElement).toBe(within(dialog).getByText(FIRST.offerText));
    await userEvent.keyboard("{Enter}{Escape}");
    await userEvent.click(screen.getByTestId("offer"));
    expect(onAnswer).not.toHaveBeenCalled();
    const [yes, no] = within(dialog).getAllByRole("button");
    expect([yes!.textContent, no!.textContent]).toEqual([ACCEPT_LABEL, DECLINE_LABEL]);
    expect(yes!.className).toBe(no!.className); // the two answers look exactly alike
    await userEvent.click(no!);
    expect(onAnswer).toHaveBeenCalledWith(false);
  });

  it("decline_first puts 'Sorry, not this time' on the left and first in Tab order; the answers still mean the same", async () => {
    const onAnswer = vi.fn();
    render(<OfferDialog request={FIRST} order="decline_first" onAnswer={onAnswer} />);
    const [left, right] = screen.getAllByRole("button");
    expect([left!.textContent, right!.textContent]).toEqual([DECLINE_LABEL, ACCEPT_LABEL]);
    await userEvent.tab();
    expect(document.activeElement).toBe(left);
    await userEvent.click(right!);
    expect(onAnswer).toHaveBeenCalledWith(true);
  });
});

describe("festival handover (PRD §6)", () => {
  const toys = ([1, 2, 3] as const).map((id) => {
    const project = projectForStation(id);
    return { project, paint: Object.fromEntries(project.paintParts.map((p) => [p.id, null])) };
  });

  it("each made item is held by the villager who asked; items not made are simply not shown", () => {
    render(<FestivalScreen toys={toys} handedOver={["top", "yoyo"]} canFinish={false} onFinish={() => undefined} />);
    expect(screen.getByTestId("handed-top")).toBeTruthy();
    expect(screen.getByTestId("handed-yoyo")).toBeTruthy();
    expect(screen.queryByTestId("handed-whistle")).toBeNull();
  });

  it("no words for anyone, and a villager whose item was not made looks exactly like one never asked", () => {
    const none = render(<FestivalScreen toys={toys} handedOver={[]} canFinish={false} onFinish={() => undefined} />);
    const noneHtml = none.container.innerHTML;
    none.unmount();
    const some = render(<FestivalScreen toys={toys} handedOver={["whistle"]} canFinish={false} onFinish={() => undefined} />);
    expect(some.container.textContent).toBe("");
    // removing the handed-over item gives back exactly the scene with nothing handed over
    const clone = some.container.cloneNode(true) as HTMLElement;
    clone.querySelector(".festival-item")!.remove();
    clone.querySelector("[data-testid='handed-whistle']")!.removeAttribute("data-testid");
    expect(clone.innerHTML).toBe(noneHtml);
  });
});
