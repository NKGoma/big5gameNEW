import { describe, expect, it } from "vitest";
import { startedSession } from "../../test/fixtures.ts";
import { codeAll, summarize, traitOf } from "./codes.ts";

describe("the researcher view", () => {
  it("codes the more open option 1, the other 0, and a third street neither", () => {
    const { session, events } = startedSession();
    const route = (fare: number, choice: "known" | "new" | "other") =>
      session.logger.log("route_choice", { fare, choice, signsShown: true, latencyMs: 100 });
    route(4, "new");
    route(5, "known");
    route(6, "other");
    session.logger.log("puzzle_choice", { break: 2, puzzle: "slider", choice: "intricate", position: "left", latencyMs: 100 });
    const rows = codeAll(events());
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

  it("counts what was left undone when its time is over, not before", () => {
    const { session, events } = startedSession();
    const { logger } = session;
    const said = () => codeAll(events()).map((c) => `${traitOf(c.facet)} ${c.where}: ${c.what} ${c.code}`);
    logger.log("litter_offer", { fare: 4 });
    logger.log("item_offer", { fare: 3, item: "umbrella", office: "office_1" });
    logger.log("item_line", { fare: 3, office: "office_1", line: "direct", latencyMs: 900 });
    expect(said()).toEqual([]);
    logger.log("fare_start", { fare: 4, type: "busy", passengerGroup: "solo", pickupId: "a", destinationId: "b" });
    expect(said()).toEqual(["C Litter F4: left 0", "C Item F3: kept in the cab (direct) 0"]);
    logger.log("fuel_offer", { fare: 7, station: "fuel_2", level: 0.5 });
    logger.log("fuel_refuel", { fare: 7, station: "fuel_2", beforeWarning: true });
    expect(said().slice(2)).toEqual(["C Fuel F7: refueled 1"]);
    logger.log("fuel_offer", { fare: 10, station: "fuel_2", level: 0.5 });
    logger.log("fare_start", { fare: 10, type: "calm", passengerGroup: "solo", pickupId: "a", destinationId: "b" });
    expect(said().slice(3)).toEqual(["C Fuel F10: drove on 0"]);
  });

  it("counts map openings 20 s before and after each message, threatening against hopeful", () => {
    const { session, time, events } = startedSession();
    const { logger } = session;
    const open = () => {
      logger.log("traffic_map_open", { fare: 2, source: "key" });
      logger.log("traffic_map_close", { fare: 2, source: "key", openMs: 0 });
    };
    const message = (fare: number, valence: "threat" | "hope") =>
      logger.log("message_shown", { fare, valence, pair: "pair_1", landmark: "airport", textId: `msg_f${fare}` });
    open(); // too early
    time.advance(25_000);
    open();
    time.advance(5_000);
    message(2, "threat");
    time.advance(1_000);
    open();
    open();
    time.advance(60_000);
    message(4, "hope");
    time.advance(20_000);
    open(); // too late
    const s = summarize(events());
    expect(s.windows).toEqual([
      { fare: 2, valence: "threat", before: 1, after: 2 },
      { fare: 4, valence: "hope", before: 0, after: 0 },
    ]);
    expect(s.checking).toBe(1);
  });

  it("gives the SVO angle once all six splits are made", () => {
    const { session, events } = startedSession();
    for (let item = 1; item <= 6; item++) {
      expect(summarize(events()).svoAngle).toBeNull();
      session.logger.log("svo_item_answer", {
        item,
        order: item,
        direction: "forward",
        optionIndex: 0,
        itemOptionIndex: 0,
        self: 85,
        other: 85,
        changes: 0,
        latencyMs: 1,
      });
    }
    expect(summarize(events()).svoAngle).toBeCloseTo(45);
  });
});
