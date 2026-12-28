import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import consent from "../public/consent.json";
import { App } from "../src/App.tsx";
import { COPY } from "../src/copy.ts";
import { makeTestSession, testConfig } from "./fixtures.ts";

describe("First Shift boots", () => {
  it("consent, then the sound check, then the intro line; session_start names the module and the start station", async () => {
    const { session } = makeTestSession();
    session.start();
    render(<App data={{ config: testConfig(), session, consent, debug: false }} initialStep="consent" />);
    await userEvent.click(screen.getByRole("button", { name: "I agree, start" }));
    expect(screen.getByText("This game has music. Please turn your sound on.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: COPY.soundcheckOk }));
    expect(screen.getByText(COPY.intro)).toBeInTheDocument();
    const events = session.logger.events();
    expect(events[0]).toMatchObject({
      type: "session_start",
      mode: "T",
      payload: { module: "taxi", startStation: session.startStation },
    });
    expect(events.filter((e) => e.type === "phase_enter").map((e) => e.payload)).toEqual([
      { phase: "soundcheck" },
      { phase: "intro" },
    ]);
  });
});
