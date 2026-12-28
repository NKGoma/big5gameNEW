import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startedSession } from "../../test/fixtures.ts";
import { COPY } from "../copy.ts";
import { CarLot } from "./CarLot.tsx";

afterEach(cleanup);

describe("the car lot", () => {
  it.each(["left", "right"] as const)("puts the painted cab on the %s, selects nothing, and logs both choices", async (side) => {
    const { session, events, time } = startedSession();
    const onCab = vi.fn();
    const onDash = vi.fn();
    render(<CarLot session={session} sides={{ cab: side, dash: side }} onCab={onCab} onDash={onDash} />);
    expect(screen.getByTestId("option-mural").dataset.side).toBe(side);
    for (const r of screen.getAllByRole("radio")) expect(r).not.toBeChecked();
    expect(screen.getByRole("button", { name: COPY.choose })).toBeDisabled();
    time.advance(2000);
    await userEvent.click(screen.getByRole("radio", { name: COPY.cab.mural }));
    await userEvent.click(screen.getByRole("button", { name: COPY.choose }));
    expect(onCab).toHaveBeenCalledWith("mural");
    // the keyboard alone: tab to the options, arrow to one, Enter
    expect(screen.getByRole("button", { name: COPY.choose })).toBeDisabled();
    time.advance(1000);
    await userEvent.tab();
    await userEvent.keyboard(" {Enter}");
    expect(onDash).toHaveBeenCalledTimes(1);
    const cab = events().find((e) => e.type === "cab_choice")!;
    expect(cab.payload).toEqual({ choice: "mural", position: side, latencyMs: 2000 });
    const dash = events().find((e) => e.type === "dash_choice")!;
    expect(dash.payload).toMatchObject({ position: "left", latencyMs: 1000 });
  });
});
