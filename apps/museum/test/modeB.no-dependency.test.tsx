import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App.tsx";
import { makeAppData } from "../src/config/AppContext.tsx";
import { mulberry32 } from "@little-worlds/measurement";
import { ADVANCE_DELAY_MS } from "../src/rating/RatingSequence.tsx";
import { makeTestSession, testManifest } from "./fixtures.ts";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/**
 * Plays Mode B with the given ratings, then performs a fixed script in the museum.
 * Returns everything observable about the museum phase.
 */
function playModeB(ratings: number[]) {
  const t = makeTestSession("B", {}, "same-participant");
  t.session.start();
  t.session.logArchiveOrder();
  const data = makeAppData({ config: t.session.config, manifest: testManifest(), session: t.session, debug: false });
  const view = render(<App data={data} initialStep="consent" />);
  fireEvent.click(screen.getByRole("button", { name: "I agree, start" }));
  fireEvent.click(screen.getByRole("button", { name: "Step inside" }));
  for (const r of ratings) {
    fireEvent.load(screen.getByTestId("zoombox").querySelector("img")!);
    fireEvent.click(document.querySelector(`.rating-btn[data-value="${r}"]`)!);
    act(() => vi.advanceTimersByTime(ADVANCE_DELAY_MS));
  }
  expect(screen.getByTestId("museum-builder")).toBeInTheDocument();

  const snapshot = (label: string) => ({
    label,
    wall: [...document.querySelectorAll("[data-testid=slot]")].map((s) => s.getAttribute("data-artwork")),
    archive: [...document.querySelectorAll("[data-testid=thumb]")].map((s) => s.getAttribute("data-artwork")),
    thumbs: [...document.querySelectorAll("[data-testid=thumb]")].map((s) => s.getAttribute("aria-label")),
    room: {
      wall: screen.getByTestId("museum-room").getAttribute("data-wall"),
      lighting: screen.getByTestId("museum-room").getAttribute("data-lighting"),
    },
    slotCount: document.querySelectorAll("[data-testid=slot]").length,
  });

  const initial = snapshot("initial");
  fireEvent.click(screen.getByTestId("customize"));
  const options = [...screen.getByTestId("customize-panel").querySelectorAll("button[data-value]")].map((b) =>
    b.getAttribute("data-value"),
  );
  fireEvent.click(screen.getByTestId("fill"));
  const filled = snapshot("filled");
  fireEvent.click(screen.getByTestId("open-museum"));
  fireEvent.click(screen.getByTestId("confirm-open"));
  act(() => vi.advanceTimersByTime(20_000));

  // all museum-phase events, without envelope fields that depend on time
  const events = t.session.logger.events();
  const start = events.findIndex((e) => e.type === "phase_enter" && e.payload.phase === "museum");
  const museumEvents = events.slice(start).map((e) => ({ type: e.type, payload: e.payload }));
  const ratingsLogged = events.filter((e) => e.type === "rating_given").map((e) => e.type === "rating_given" && e.payload.value);
  view.unmount();
  return { initial, filled, options, museumEvents, ratingsLogged };
}

describe("Mode B: ratings never affect the museum (guardrail 12)", () => {
  it("random rating vectors produce identical museum state, options, auto-fill and events", () => {
    const rng = mulberry32(2026);
    const runs = Array.from({ length: 6 }, (_, k) => {
      const ratings =
        k === 0 ? Array(24).fill(1) : k === 1 ? Array(24).fill(7) : Array.from({ length: 24 }, () => 1 + Math.floor(rng() * 7));
      return { ratings, out: playModeB(ratings) };
    });
    const [first, ...rest] = runs;
    for (const r of rest) {
      expect(r.out.ratingsLogged).toEqual(r.ratings); // ratings were really given and logged…
      expect(r.out.initial).toEqual(first!.out.initial); // …and changed nothing afterwards
      expect(r.out.filled).toEqual(first!.out.filled);
      expect(r.out.options).toEqual(first!.out.options);
      expect(r.out.museumEvents).toEqual(first!.out.museumEvents);
    }
    expect(first!.out.initial.slotCount).toBe(6);
    expect(first!.out.filled.wall.every((x) => x)).toBe(true);
  });
});
