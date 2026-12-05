import { describe, expect, it } from "vitest";
import { makeTestSession } from "../../test/fixtures.ts";

function types(session: ReturnType<typeof makeTestSession>["session"]) {
  return session.logger.events().map((e) => e.type);
}

describe("ViewingTracker", () => {
  it("logs open/close with wall-clock and active durations and max zoom", () => {
    const { session, time, platform } = makeTestSession();
    session.start();
    session.viewing.open("aw_03", "thumb");
    time.advance(5_000);
    platform.input();
    session.viewing.zoom("aw_03", 1, 2.5, "wheel");
    time.advance(300);
    session.viewing.zoom("aw_03", 2.5, 1.5, "button");
    time.advance(40_000); // idle after 15 s
    session.viewing.close();
    const close = session.logger.events().find((e) => e.type === "artwork_close");
    expect(close?.payload).toEqual({ artworkId: "aw_03", openMs: 45_300, activeMs: 20_000, maxZoom: 2.5 });
  });

  it("debounces zoom: one event per 250 ms quiet period, merged from first to last scale", () => {
    const { session, time } = makeTestSession();
    session.start();
    session.viewing.open("aw_01", "thumb");
    session.viewing.zoom("aw_01", 1, 1.2, "wheel");
    time.advance(100);
    session.viewing.zoom("aw_01", 1.2, 1.6, "wheel");
    time.advance(100);
    session.viewing.zoom("aw_01", 1.6, 2, "wheel");
    time.advance(249);
    expect(types(session).filter((t) => t === "zoom")).toHaveLength(0);
    time.advance(1);
    const zooms = session.logger.events().filter((e) => e.type === "zoom");
    expect(zooms.map((z) => z.payload)).toEqual([{ artworkId: "aw_01", fromScale: 1, toScale: 2, input: "wheel" }]);
  });

  it("flushes a pending zoom when the input type changes or the view closes", () => {
    const { session } = makeTestSession();
    session.start();
    session.viewing.open("aw_01", "thumb");
    session.viewing.zoom("aw_01", 1, 2, "pinch");
    session.viewing.zoom("aw_01", 2, 3, "button");
    session.viewing.close();
    const zooms = session.logger.events().filter((e) => e.type === "zoom");
    expect(zooms.map((z) => z.payload.input)).toEqual(["pinch", "button"]);
    expect(types(session).slice(-1)).toEqual(["artwork_close"]);
  });

  it("clamps scales to 1–4 and ignores no-op zooms", () => {
    const { session, time } = makeTestSession();
    session.start();
    session.viewing.open("aw_01", "thumb");
    session.viewing.zoom("aw_01", 1, 0.5, "wheel");
    session.viewing.zoom("aw_01", 3.9, 9, "wheel");
    time.advance(300);
    session.viewing.close();
    const zoom = session.logger.events().find((e) => e.type === "zoom");
    expect(zoom?.payload).toMatchObject({ fromScale: 3.9, toScale: 4 });
    const close = session.logger.events().find((e) => e.type === "artwork_close");
    expect(close?.payload.maxZoom).toBe(4);
  });

  it("logs one pan per continuous pan", () => {
    const { session, time } = makeTestSession();
    session.start();
    session.viewing.open("aw_02", "thumb");
    session.viewing.startPan("aw_02");
    time.advance(800);
    session.viewing.startPan("aw_02"); // ignored while panning
    time.advance(200);
    session.viewing.endPan();
    session.viewing.endPan(); // no-op
    const pans = session.logger.events().filter((e) => e.type === "pan");
    expect(pans.map((p) => p.payload)).toEqual([{ artworkId: "aw_02", durationMs: 1000 }]);
  });

  it("opening another artwork closes the current one (arrow navigation)", () => {
    const { session } = makeTestSession();
    session.start();
    session.viewing.open("aw_01", "thumb");
    session.viewing.open("aw_02", "arrow");
    expect(types(session).slice(-3)).toEqual(["artwork_open", "artwork_close", "artwork_open"]);
    expect(session.viewing.openArtworkId).toBe("aw_02");
  });
});
