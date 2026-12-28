import { GameEventSchema } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { makeTestSession } from "../../test/fixtures.ts";

describe("MuseumSession", () => {
  it("two page loads of the same participant get the same archive order", () => {
    const a = makeTestSession("C", {}, "participant-x", "00000000-0000-4000-8000-00000000000a").session;
    const b = makeTestSession("C", {}, "participant-x", "00000000-0000-4000-8000-00000000000b").session;
    expect(a.sessionId).not.toBe(b.sessionId);
    expect(a.archiveOrder).toEqual(b.archiveOrder);
    const c = makeTestSession("C", {}, "participant-y").session;
    expect(c.archiveOrder).not.toEqual(a.archiveOrder);
  });

  it("logs session_start, device_info and archive_order with the seed and full order", () => {
    const { session } = makeTestSession("C");
    session.start();
    session.logArchiveOrder();
    const [start, device, order] = session.logger.events();
    expect(start?.type).toBe("session_start");
    expect(start?.type === "session_start" && start.payload.seed).toBe(session.seed);
    expect(device?.type).toBe("device_info");
    expect(order?.type === "archive_order" && order.payload.order).toEqual(session.archiveOrder);
    expect(session.archiveOrder).toHaveLength(24);
  });

  it("thumb_visible is logged once per artwork, however often the thumbnail comes into view", () => {
    const { session } = makeTestSession("C");
    session.start();
    const [first, second] = session.archiveOrder;
    expect(session.thumbVisible(first!)).toBe(true);
    expect(session.thumbVisible(first!)).toBe(false);
    expect(session.thumbVisible(second!)).toBe(true);
    expect(session.thumbVisible("not-an-artwork")).toBe(false);
    const seen = session.logger.events().filter((e) => e.type === "thumb_visible");
    expect(seen.map((e) => e.type === "thumb_visible" && e.payload.artworkId)).toEqual([first, second]);
    for (const e of seen) expect(GameEventSchema.safeParse(e).success).toBe(true);
  });

  it("phase transitions log exit then enter", () => {
    const { session } = makeTestSession("C");
    session.start();
    session.enterPhase("intro");
    session.enterPhase("museum");
    session.enterPhase("museum"); // no-op
    const phases = session.logger.events().filter((e) => e.type === "phase_enter" || e.type === "phase_exit");
    expect(phases.map((e) => `${e.type}:${(e.payload as { phase: string }).phase}`)).toEqual([
      "phase_enter:intro",
      "phase_exit:intro",
      "phase_enter:museum",
    ]);
  });

  it("session_end reports total and active time, closes an open view, and logs nothing afterwards", () => {
    const { session, time } = makeTestSession("C");
    session.start();
    session.viewing.open("aw_01", "thumb");
    time.advance(40_000);
    session.end("finish");
    session.logger.log("save_image", {});
    const evs = session.logger.events();
    expect(evs.at(-2)?.type).toBe("artwork_close");
    const end = evs.at(-1);
    expect(end?.type).toBe("session_end");
    expect(end?.payload).toEqual({ reason: "finish", totalMs: 40_000, activeMs: 15_000 });
  });

  it("a pagehide end can be resumed (back/forward cache) and seq continues", () => {
    const { session, time } = makeTestSession("C");
    session.start();
    session.end("pagehide");
    session.resume();
    time.advance(10);
    session.logger.log("save_image", {});
    const seqs = session.logger.events().map((e) => e.seq);
    expect(seqs).toEqual(seqs.map((_, i) => i));
    expect(session.logger.events().at(-1)?.type).toBe("save_image");
  });

  it("every event of a busy session is valid and seq has no gaps", () => {
    const { session, time, platform } = makeTestSession("B");
    session.start();
    session.consent();
    session.logArchiveOrder();
    session.enterPhase("intro");
    session.enterPhase("rating");
    session.logger.log("rating_shown", { artworkId: "aw_01", index: 0 });
    session.viewing.open("aw_01", "thumb");
    session.viewing.zoom("aw_01", 1, 2, "pinch");
    time.advance(20_000);
    platform.input();
    session.logger.log("rating_given", { artworkId: "aw_01", index: 0, value: 5, latencyMs: 1200, changedWithin300ms: false });
    session.viewing.close();
    platform.setVisible(false);
    platform.setVisible(true);
    platform.input();
    session.enterPhase("museum");
    session.logger.log("slot_place", { artworkId: "aw_02", slot: 3, source: "tap", replacedArtworkId: null });
    session.logger.log("customize", { target: "frame", value: "gilded", slot: 3 });
    session.logger.log("museum_open", {
      wall: ["aw_01", null, null, "aw_02", null, null],
      favorites: [],
      settings: { wall: "sage", lighting: "daylight", frames: Array(6).fill("thin-black"), furniture: ["bench"] },
    });
    session.end("finish");
    const evs = session.logger.events();
    evs.forEach((e, i) => {
      expect(e.seq).toBe(i);
      const r = GameEventSchema.safeParse(e);
      if (!r.success) throw new Error(`${e.type}: ${r.error.message}`);
    });
    for (let i = 1; i < evs.length; i++) expect(evs[i]!.t).toBeGreaterThanOrEqual(evs[i - 1]!.t);
  });

  it("declining consent discards the queue and stops logging", () => {
    const { session } = makeTestSession("C", { logEndpoint: "https://x.example/events" });
    session.start();
    session.declineConsent();
    expect(session.transport.pending).toHaveLength(0);
    expect(session.logger.log("save_image", {})).toBeNull();
  });
});
