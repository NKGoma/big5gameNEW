import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App.tsx";
import { DEFAULT_CONSENT, makeAppData } from "../src/config/AppContext.tsx";
import { ADVANCE_DELAY_MS } from "../src/rating/RatingSequence.tsx";
import { makeTestSession, testManifest } from "./fixtures.ts";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const consent = {
  ...DEFAULT_CONSENT,
  placeholder: false,
  title: "Study information",
  paragraphs: ["Paragraph one.", "Paragraph two."],
  agreeLabel: "Yes, continue",
  declineLabel: "Leave",
  debrief: ["Debrief text."],
};

describe("consent.json wording", () => {
  it("shows the configured consent text, hides the placeholder note, and shows the debrief only at the end", async () => {
    const t = makeTestSession("A");
    t.session.start();
    t.session.logArchiveOrder();
    const data = makeAppData({ config: t.session.config, manifest: testManifest(), session: t.session, debug: false, consent });
    render(<App data={data} initialStep="consent" />);
    expect(screen.getByRole("heading", { name: "Study information" })).toBeInTheDocument();
    expect(screen.getByText("Paragraph two.")).toBeInTheDocument();
    expect(screen.queryByText(/TO VERIFY/)).toBeNull();
    expect(screen.queryByText("Debrief text.")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Yes, continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Begin" }));
    for (let i = 0; i < 24; i++) {
      expect(screen.queryByText("Debrief text.")).toBeNull();
      fireEvent.load(screen.getByTestId("zoombox").querySelector("img")!);
      fireEvent.click(document.querySelector('.rating-btn[data-value="4"]')!);
      act(() => vi.advanceTimersByTime(ADVANCE_DELAY_MS));
    }
    await act(async () => {
      await vi.runOnlyPendingTimersAsync();
    });
    expect(screen.getByTestId("end")).toBeInTheDocument();
    expect(screen.getByText("Debrief text.")).toBeInTheDocument();
  });
});
