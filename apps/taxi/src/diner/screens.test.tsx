import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { startedSession } from "../../test/fixtures.ts";
import { COPY } from "../copy.ts";
import { counterbalance } from "../measurement/assign.ts";
import { createBreak } from "./break.ts";
import { Diner } from "./Diner.tsx";
import { solution } from "./puzzles.ts";

afterEach(cleanup);

it("walks through a whole break with labels that only name the content", async () => {
  const { session, time, events } = startedSession();
  const at = createBreak({
    n: 2,
    seed: session.seed,
    logger: session.logger,
    opportunities: session.opportunities,
    activity: session.activity,
    now: () => session.now(),
    timers: session.clockTimers,
    balance: counterbalance(session.seed),
    puzzleMaxMs: 45_000,
    timeScale: 1,
    sounds: { tick() {}, open() {}, jukebox() {} },
  });
  at.open();
  const leave = vi.fn();
  render(<Diner at={at} onLeave={leave} />);
  expect(screen.getAllByText(COPY.todaysPick)).toHaveLength(1);
  await userEvent.click(screen.getByRole("radio", { name: /Tomato|Berry/ }));
  await userEvent.click(screen.getByRole("button", { name: COPY.choose }));
  act(() => time.advance(5000));
  expect(screen.getAllByText(COPY.queued)).toHaveLength(1);
  await userEvent.click(screen.getByRole("button", { name: COPY.change }));
  act(() => time.advance(1000));
  expect(screen.getAllByRole("button", { name: COPY.paperRead })).toHaveLength(2);
  await userEvent.click(screen.getByRole("button", { name: COPY.paperTurn }));
  await userEvent.click(screen.getAllByRole("button", { name: COPY.paperRead })[0]!);
  act(() => time.advance(1000));
  await userEvent.click(screen.getByRole("radio", { name: COPY.box.rotation.simple }));
  await userEvent.click(screen.getByRole("button", { name: COPY.choose }));
  const { type, simple } = at.data.boxes!;
  for (const i of solution(type, simple, at.store.getState().cells)) await userEvent.click(screen.getByTestId(`part-${i}`));
  expect(screen.getByText(COPY.opened)).toBeInTheDocument();
  act(() => time.advance(3000));
  await userEvent.click(screen.getByRole("button", { name: COPY.backToWork }));
  expect(leave).toHaveBeenCalledOnce();
  expect(events().find((e) => e.type === "jukebox_choice")!.payload).toMatchObject({ changed: true });
});
