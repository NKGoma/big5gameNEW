import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startedSession, testConfig } from "../../test/fixtures.ts";
import { createGame } from "../game.ts";
import { NO_INPUT } from "../sim/car.ts";
import { Hud } from "./Hud.tsx";
import { attachDrivingKeys } from "./keys.ts";

afterEach(cleanup);

describe("driving keys", () => {
  it("drives with arrows or WASD and brakes with space, only while driving", () => {
    const input = { ...NO_INPUT };
    let driving = true;
    const number = vi.fn();
    const off = attachDrivingKeys(input, () => driving, number);
    fireEvent.keyDown(window, { code: "KeyW" });
    fireEvent.keyDown(window, { code: "ArrowLeft" });
    const space = fireEvent.keyDown(window, { code: "Space" });
    expect(space).toBe(false); // the page does not scroll, a focused button is not pressed
    expect(input).toEqual({ up: true, down: false, left: true, right: false, handbrake: true });
    fireEvent.keyUp(window, { code: "KeyW" });
    expect(input.up).toBe(false);
    fireEvent.keyDown(window, { code: "Digit3" });
    expect(number).toHaveBeenCalledWith(3);
    fireEvent.blur(window);
    expect(input).toEqual(NO_INPUT);
    driving = false;
    expect(fireEvent.keyDown(window, { code: "ArrowUp" })).toBe(true);
    expect(input.up).toBe(false);
    off();
  });
});

describe("the head-up display", () => {
  it("shows the task, a step per fare and the tokens apart from it", () => {
    const { session } = startedSession();
    const config = testConfig();
    const hooks = { door() {}, tick() {}, honk() {}, work() {}, bump() {}, voice() {}, onBreak() {}, onDone() {} };
    const game = createGame(session, config, hooks);
    render(<Hud game={game} onDraw={() => {}} />);
    expect(screen.queryByTestId("task")).toBeNull();
    act(() => game.shift.start());
    expect(screen.getByTestId("task").textContent).toContain("Mrs. Okafor");
    act(() => game.shift.store.setState({ delivered: 3, tokens: 57 }));
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("3");
    expect(screen.getByRole("progressbar").getAttribute("aria-valuemax")).toBe("10");
    expect(screen.getByTestId("tokens").textContent).toContain("57");
    // a plain number: neither gaining nor giving away is announced (GUARDRAILS.md, declared exception)
    const plain = screen.getByTestId("tokens").innerHTML;
    for (const tokens of [77, 74]) {
      act(() => game.shift.store.setState({ tokens }));
      expect(screen.getByTestId("tokens").innerHTML).toBe(plain.replace("57", String(tokens)));
    }
  });
});
