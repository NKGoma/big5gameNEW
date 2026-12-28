import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { NO_ROBIN, startedSession, testConfig } from "../../test/fixtures.ts";
import { COPY } from "../copy.ts";
import { counterbalance } from "../measurement/assign.ts";
import { breakScript } from "../script/script.ts";
import { createBreak } from "./break.ts";
import { Diner } from "./Diner.tsx";
import { solution } from "./puzzles.ts";

afterEach(cleanup);
const PAGE = [
  { label: "Cab", value: "Cab 12" },
  { label: "Fares", value: "2 to 4" },
  { label: "Tokens", value: "80" },
];

it("walks through a whole break with labels that only name the content", async () => {
  const { session, time, events } = startedSession();
  const leave = vi.fn();
  const confirmed = vi.fn();
  const at = createBreak({
    n: 2,
    seed: session.seed,
    logger: session.logger,
    opportunities: session.opportunities,
    activity: session.activity,
    now: () => session.now(),
    timers: session.clockTimers,
    balance: counterbalance(session.seed),
    items: breakScript(2).items,
    config: testConfig(),
    robin: { ...NO_ROBIN, confirm: confirmed },
    sounds: { tick() {}, open() {}, jukebox() {} },
    onVoucher: () => {},
    onEnd: leave,
  });
  at.open();
  const { optionOrder } = counterbalance(session.seed).robin;
  render(<Diner at={at} page={PAGE} robin={{ order: optionOrder, settings: null }} />);
  await userEvent.click(screen.getByRole("radio", { name: COPY.seat.booth }));
  await userEvent.click(screen.getByRole("button", { name: COPY.choose }));
  expect(document.querySelector(".option-tag")).toBeNull();
  await userEvent.click(screen.getByRole("radio", { name: /Cactus/ }));
  await userEvent.click(screen.getByRole("button", { name: COPY.choose }));
  act(() => time.advance(5000));
  expect(screen.getAllByText(COPY.queued)).toHaveLength(1);
  await userEvent.click(screen.getByRole("button", { name: COPY.change }));
  act(() => time.advance(1000));
  expect(screen.getAllByRole("button", { name: COPY.paperRead })).toHaveLength(2);
  await userEvent.click(screen.getByText(/\w+/, { selector: ".paper-page p" }));
  await userEvent.click(screen.getByRole("button", { name: COPY.paperTurn }));
  await userEvent.click(screen.getAllByRole("button", { name: COPY.paperRead })[0]!);
  act(() => time.advance(1000));
  // the page that was picked, until the paper is put down; the other one is gone
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(at.data.paper[at.store.getState().read!].headline);
  act(() => time.advance(10_000));
  await userEvent.click(screen.getByRole("button", { name: COPY.paperDown }));
  await userEvent.click(screen.getByRole("radio", { name: COPY.box.rotation.simple }));
  await userEvent.click(screen.getByRole("button", { name: COPY.choose }));
  const { type, simple } = at.data.boxes!;
  for (const i of solution(type, simple, at.store.getState().cells)) await userEvent.click(screen.getByTestId(`part-${i}`));
  expect(screen.getByText(COPY.opened)).toBeInTheDocument();
  act(() => time.advance(3000));
  // Robin's setup: five settings, none preset, and Confirm waits for all of them (v3 PRD §4)
  expect(screen.getByRole("heading", { name: COPY.robin.setupTitle })).toBeInTheDocument();
  expect(screen.getAllByRole("group")).toHaveLength(5);
  const radios = screen.getAllByRole<HTMLInputElement>("radio");
  expect(radios.filter((r) => r.checked)).toHaveLength(0);
  const confirm = screen.getByRole("button", { name: COPY.robin.confirm });
  for (const id of ["payments-any", "messages-work", "reports-breaks", "undo-next_stop", "noAnswer-wait"]) {
    expect(confirm).toBeDisabled();
    await userEvent.click(screen.getByTestId(`setting-${id}`));
  }
  await userEvent.click(confirm);
  expect(confirmed).toHaveBeenCalledWith({ payments: "any", messages: "work", reports: "breaks", undo: "next_stop", noAnswer: "wait" }); // prettier-ignore
  // nothing is left to do: the last part begins at once
  await userEvent.click(screen.getByRole("radio", { name: COPY.logbookWhen.now }));
  await userEvent.click(screen.getByRole("button", { name: COPY.choose }));
  expect(screen.queryByTestId("pinball")).toBeNull();
  expect(screen.getAllByRole("button", { name: COPY.confirm }).length).toBeGreaterThan(0);
  for (let i = 0; i < 3; i++) {
    await userEvent.click(screen.getAllByRole("button", { name: COPY.confirm })[0]!);
    act(() => time.advance(6000));
  }
  expect(screen.getByText(COPY.logbookFull)).toBeInTheDocument();
  act(() => time.advance(20_000));
  expect(leave).toHaveBeenCalledOnce();
  expect(
    events()
      .filter((e) => e.type === "paper_click")
      .map((e) => (e.payload as { target: string }).target),
  ).toEqual(["text", "turn", "read"]);
  expect(events().find((e) => e.type === "jukebox_choice")!.payload).toMatchObject({ changed: true });
});
