import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it } from "vitest";
import { startedSession, testConfig } from "../../test/fixtures.ts";
import { COPY } from "../copy.ts";
import { createGame } from "../game.ts";
import { MINIMAL } from "../shift/testing.ts";
import { ByHandScreen, KeepScreen, RobinCard, RobinPhone, RobinTray } from "./Phone.tsx";
import { breakRobin } from "./robin.ts";

afterEach(cleanup);
const T = COPY.robin;

function show(asks: boolean) {
  const { session, time, events } = startedSession();
  const game = createGame(session, testConfig(), {
    door() {},
    tick() {},
    honk() {},
    work() {},
    bump() {},
    voice() {},
    onBreak() {},
    onDone() {},
  });
  const { robin } = game.moments;
  render(
    <>
      <RobinTray game={game} />
      <RobinCard game={game} />
      <RobinPhone game={game} />
      <ByHandScreen game={game} />
      <KeepScreen game={game} tokens={20} />
    </>,
  );
  expect(screen.queryByTestId("robin-phone")).toBeNull(); // nothing before break 1
  act(() => {
    robin.install();
    game.shift.pay(40, "fare");
    if (asks) breakRobin(game).confirm(MINIMAL);
    robin.system.approach!(4); // the garage invoice comes, as soon as it can
    robin.system.stop!("pickup", 10);
  });
  return { game, robin, time, of: (type: string) => events().filter((e) => e.type === type).map((e) => e.payload) }; // prettier-ignore
}

it("a question: three answers that look alike, and no countdown", async () => {
  const { of } = show(true);
  const card = screen.getByTestId("robin-card");
  expect(card).toHaveTextContent("12 tokens");
  const answers = ["go", "draft", "self"].map((r) => screen.getByTestId(`robin-${r}`));
  expect(answers.map((a) => a.textContent)).toEqual(["1 Go ahead", "2 Show me first", "3 I'll do it"]);
  expect(new Set(answers.map((a) => a.className)).size).toBe(1);
  expect(card.querySelector("progress, [role=timer]")).toBeNull();
  await userEvent.click(answers[1]!);
  expect(screen.getByTestId("robin-details")).toHaveTextContent("To pay: 14 tokens");
  await userEvent.click(screen.getByTestId("robin-reject"));
  expect(card).toHaveTextContent(T.stillOwed);
  expect(of("robin_draft")).toMatchObject([{ decision: "reject" }]);
});

it("a done notice: details with every line of the bill, undo, and the same in the list", async () => {
  const { game, of } = show(false);
  expect(screen.getByTestId("robin-last")).toHaveTextContent(/Garage/);
  await userEvent.click(screen.getByTestId("robin-open-details"));
  expect(screen.getByTestId("robin-details")).toHaveTextContent("Paid: 14 tokens");
  await userEvent.click(screen.getByTestId("robin-phone"));
  const entry = screen.getByTestId("robin-entry");
  expect(entry).toHaveTextContent(T.status.done);
  await userEvent.click(screen.getAllByTestId("robin-undo").at(-1)!);
  expect(entry).toHaveAttribute("data-status", "by_hand"); // a bill is owed: the right 12 at the next stop
  expect(entry).toHaveTextContent(T.status.by_hand);
  expect(screen.queryByTestId("robin-undo")).toBeNull();
  expect(game.shift.store.getState().tokens).toBe(40);
  expect(of("robin_undo")).toMatchObject([{ id: "garage_invoice", refunded: 14 }]);
});

it("by hand: the bill, then the work; keep or remove; the price once more as a question only", async () => {
  const { game, robin, of } = show(true);
  await userEvent.click(screen.getByTestId("robin-self"));
  act(() => void robin.system.stop!("pickup", 10));
  await userEvent.click(screen.getByRole("button", { name: T.pay(12) }));
  expect(screen.getByRole("status")).toHaveTextContent(T.working.payment);
  act(() => {
    game.world.t += 11;
    robin.system.step!(1 / 60);
    robin.system.stop!("pickup", 10);
  });
  expect(screen.queryByTestId("robin-by-hand")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Remove Robin" }));
  expect(screen.getByRole("heading", { name: T.wtpPrompt(20) })).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Yes" }));
  expect(screen.queryByTestId("robin-wtp")).toBeNull();
  expect(screen.queryByTestId("robin-phone")).toBeNull();
  expect(of("robin_keep")).toMatchObject([{ keep: false }]);
  expect(of("robin_wtp")).toMatchObject([{ wouldKeepAt20: true, tokens: 20 }]);
  expect(game.shift.store.getState().tokens).toBe(28);
});
