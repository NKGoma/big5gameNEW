import { GameEventSchema, type PayloadFor } from "@tiny-museum/schema";
import { describe, expect, it, vi } from "vitest";
import { FakeTime } from "../../test/fakes.ts";
import { Logger, toNdjson } from "./logger.ts";

function makeLogger(validation: "throw" | "warn") {
  const time = new FakeTime();
  const logger = new Logger({
    studyId: "study",
    participantId: "p1",
    sessionId: "00000000-0000-4000-8000-000000000001",
    mode: "C",
    clock: time.clock,
    validation,
  });
  return { logger, time };
}

describe("Logger", () => {
  it("builds valid envelopes with strictly increasing seq and t", () => {
    const { logger, time } = makeLogger("throw");
    logger.log("phase_enter", { phase: "intro" });
    time.advance(120.4);
    logger.log("archive_toggle", { open: true });
    time.advance(10);
    logger.log("idle_start", {});
    const evs = logger.events();
    expect(evs.map((e) => e.seq)).toEqual([0, 1, 2]);
    expect(evs.map((e) => e.t)).toEqual([0, 120, 130]);
    for (const e of evs) expect(GameEventSchema.safeParse(e).success).toBe(true);
    expect(evs[0]).toMatchObject({ v: 1, studyId: "study", participantId: "p1", mode: "C", type: "phase_enter" });
  });

  it("throws on invalid events in dev/test mode", () => {
    const { logger } = makeLogger("throw");
    expect(() => logger.log("slot_place", { artworkId: "aw_01", slot: 9, source: "drag", replacedArtworkId: null })).toThrow(
      /invalid/,
    );
    expect(() =>
      logger.log("rating_given", { artworkId: "aw_01", index: 0, value: 8 } as unknown as PayloadFor<"rating_given">),
    ).toThrow();
  });

  it("drops invalid events with a warning in production mode, without a seq gap", () => {
    const { logger } = makeLogger("warn");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    logger.log("archive_toggle", { open: true });
    expect(logger.log("archive_toggle", { open: "yes" } as unknown as PayloadFor<"archive_toggle">)).toBeNull();
    logger.log("archive_toggle", { open: false });
    expect(logger.events().map((e) => e.seq)).toEqual([0, 1]);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("rejects extra payload keys (strict payloads)", () => {
    const { logger } = makeLogger("throw");
    expect(() => logger.log("save_image", { score: 3 } as unknown as PayloadFor<"save_image">)).toThrow();
  });

  it("notifies subscribers and survives a failing listener", () => {
    const { logger } = makeLogger("throw");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const seen: string[] = [];
    logger.subscribe(() => {
      throw new Error("boom");
    });
    logger.subscribe((e) => seen.push(e.type));
    logger.log("save_image", {});
    expect(seen).toEqual(["save_image"]);
    warn.mockRestore();
  });

  it("stops logging after close()", () => {
    const { logger } = makeLogger("throw");
    logger.close();
    expect(logger.log("save_image", {})).toBeNull();
    expect(logger.events()).toHaveLength(0);
  });

  it("serializes to NDJSON", () => {
    const { logger } = makeLogger("throw");
    logger.log("save_image", {});
    logger.log("revisit_customize", {});
    const lines = toNdjson(logger.events()).trim().split("\n");
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[1] as string).type).toBe("revisit_customize");
  });
});
