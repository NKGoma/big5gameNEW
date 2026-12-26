import { describe, expect, it } from "vitest";
import { startedSession } from "../../test/fixtures.ts";
import { codeOf, summarize } from "./codes.ts";

describe("the researcher view", () => {
  it("codes the more open option 1, the other 0, and a third street neither", () => {
    const { session, events } = startedSession();
    const route = (fare: number, choice: "known" | "new" | "other") =>
      session.logger.log("route_choice", { fare, choice, signsShown: true, latencyMs: 100 });
    route(4, "new");
    route(5, "known");
    route(6, "other");
    session.logger.log("puzzle_choice", { break: 2, puzzle: "slider", choice: "intricate", position: "left", latencyMs: 100 });
    const rows = events()
      .map(codeOf)
      .filter((c) => c !== null);
    expect(rows.map((c) => `${c.where}: ${c.what} → ${c.facet} ${c.code}`)).toEqual([
      "Route F4: other route → Adv 1",
      "Route F5: known route → Adv 0",
      "Route F6: neither route → Adv null",
      "Puzzle B2: intricate box → Intellect 1",
    ]);
  });

  it("counts radio time only on the air, with the sound on and the player there; none is missing, not zero", () => {
    const { session, time, events } = startedSession();
    const { logger } = session;
    logger.log("sound_state", { muted: false, volume: 0.7, audible: true });
    expect(summarize(events()).radio.complex).toBeNull();
    logger.log("radio_start", { station: "jazz" });
    logger.log("radio_air", { on: true, station: "jazz" });
    time.advance(6_000); // jazz
    logger.log("radio_change", { from: "jazz", to: "pop", source: "key" });
    time.advance(3_000); // pop
    logger.log("sound_state", { muted: true, volume: 0.7, audible: true });
    time.advance(5_000); // muted
    logger.log("sound_state", { muted: false, volume: 0.7, audible: null });
    logger.log("radio_air", { on: false, station: "pop" });
    time.advance(4_000); // in the diner
    logger.log("phase_start", { phase: "end", index: 1 });
    time.advance(5_000);
    logger.log("radio_change", { from: "pop", to: "rock", source: "key" });
    const s = summarize(events());
    expect(s.radio.complex).toBeCloseTo(6 / 9);
    expect(s.radio).toMatchObject({ musicSeconds: 9, rock: 0, talk: 0, stations: 2, start: "jazz" });
    expect(s.covariates[0]).toEqual(["Sound on during the shift", "72%"]);
    expect(s.facets.every((f) => f.mean === null)).toBe(true);
  });
});
