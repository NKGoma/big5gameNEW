import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eventsOf, renderWithApp } from "../../test/render.tsx";
import { ADVANCE_DELAY_MS, RatingSequence } from "./RatingSequence.tsx";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function loadImage() {
  const img = screen.getByTestId("zoombox").querySelector("img")!;
  fireEvent.load(img);
}

function choose(v: number) {
  fireEvent.click(document.querySelector(`.rating-btn[data-value="${v}"]`)!);
}

describe("RatingSequence", () => {
  it("shows artworks in the participant's archive order and logs each rating", () => {
    const onComplete = vi.fn();
    const { session } = renderWithApp(<RatingSequence variant="plain" onComplete={onComplete} />, { mode: "A" });
    for (let i = 0; i < 24; i++) {
      expect(screen.getByTestId("rating-counter")).toHaveTextContent(`${i + 1} / 24`);
      loadImage();
      choose(((i * 3) % 7) + 1);
      act(() => vi.advanceTimersByTime(ADVANCE_DELAY_MS));
    }
    expect(onComplete).toHaveBeenCalledOnce();
    const given = eventsOf(session, "rating_given");
    expect(given.map((e) => e.payload.artworkId)).toEqual(session.archiveOrder);
    expect(given.map((e) => e.payload.index)).toEqual(session.archiveOrder.map((_, i) => i));
    expect(eventsOf(session, "rating_shown").map((e) => e.payload.artworkId)).toEqual(session.archiveOrder);
    expect(eventsOf(session, "artwork_open")).toHaveLength(24);
    expect(eventsOf(session, "artwork_close")).toHaveLength(24);
  });

  it("disables the scale until the image has loaded, and measures latency from load", () => {
    const { session, time } = renderWithApp(<RatingSequence variant="plain" onComplete={() => undefined} />, { mode: "A" });
    expect(document.querySelector('.rating-btn[data-value="4"]')).toBeDisabled();
    time.advance(700); // loading time is excluded
    loadImage();
    time.advance(1234);
    choose(4);
    act(() => vi.advanceTimersByTime(ADVANCE_DELAY_MS));
    expect(eventsOf(session, "rating_given")[0]?.payload).toMatchObject({ value: 4, latencyMs: 1234, changedWithin300ms: false });
  });

  it("allows a change within 300 ms, logs the final value and flags the change", () => {
    const { session } = renderWithApp(<RatingSequence variant="plain" onComplete={() => undefined} />, { mode: "A" });
    loadImage();
    choose(2);
    act(() => vi.advanceTimersByTime(200));
    expect(eventsOf(session, "rating_given")).toHaveLength(0);
    choose(6);
    act(() => vi.advanceTimersByTime(ADVANCE_DELAY_MS - 1));
    expect(eventsOf(session, "rating_given")).toHaveLength(0);
    act(() => vi.advanceTimersByTime(1));
    expect(eventsOf(session, "rating_given")).toHaveLength(1);
    expect(eventsOf(session, "rating_given")[0]?.payload).toMatchObject({ value: 6, changedWithin300ms: true });
    expect(screen.getByTestId("rating-counter")).toHaveTextContent("2 / 24");
  });

  it("has no back or skip controls", () => {
    renderWithApp(<RatingSequence variant="plain" onComplete={() => undefined} />, { mode: "A" });
    const names = screen.getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent);
    expect(names.some((n) => /back|skip|previous|next/i.test(n ?? ""))).toBe(false);
  });

  it("hides the counter when showCounter is false", () => {
    renderWithApp(<RatingSequence variant="plain" onComplete={() => undefined} />, {
      mode: "A",
      config: {
        ratingScale: {
          points: 7,
          question: "How much do you like this painting?",
          anchors: { "1": "Dislike very much", "4": "Neither like nor dislike", "7": "Like very much" },
          showCounter: false,
        },
      },
    });
    expect(screen.queryByTestId("rating-counter")).toBeNull();
  });

  it("labels the artwork 'Artwork N', never with title, artist or style", () => {
    const { session } = renderWithApp(<RatingSequence variant="plain" onComplete={() => undefined} />, { mode: "A" });
    const img = screen.getByTestId("zoombox").querySelector("img")!;
    expect(img).toHaveAttribute("alt", "Artwork 1");
    expect(document.body.textContent).not.toMatch(/Title|Artist|renaissance|impressionism|cubism|japanese/);
    expect(session.archiveOrder[0]).toBeTruthy();
  });
});
