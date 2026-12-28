import { describe, expect, it, vi } from "vitest";
import { EDGES, FARES, NEIGHBORS, OFFICES, edgeId, farePlan, placeAt } from "../city/plan.ts";
import { BIN } from "./shift.ts";
import { HIGH, LOW, playShift } from "./testing.ts";

/** At most this long; the third one with the player's 2 s look at Robin's settings on top (v3 PRD §2). */
const BREAKS = [90_000, 135_000, 107_000, 95_000];
const WINDOWS = [30_000, 25_000, 25_000, 25_000];
const LONG = { timeout: 60_000 };
vi.setConfig({ testTimeout: 60_000 }); // whole shifts

const low = playShift(LOW); // on the known streets
const high = playShift(HIGH); // on the new ones

describe("the shift", () => {
  it.each(["known", "new"] as const)("runs from the depot to the end on the %s streets", LONG, (side) => {
    const r = side === "known" ? low : high;
    expect(r.done).toBe(true);
    expect(r.breakMs).toHaveLength(4);
    for (const [i, ms] of r.breakMs.entries()) expect(ms > WINDOWS[i]! && ms <= BREAKS[i]!, `break ${i + 1}: ${ms}`).toBe(true);
    expect(r.of("route_choice").map((p) => p.choice)).toEqual(Array(9).fill(side));
    expect(
      r
        .of("tokens_update")
        .filter((p) => p.reason === "fare")
        .map((p) => p.fare),
    ).toEqual(FARES.map((f) => f.fare));
    expect(r.of("route_offer").every((p) => p.knownDriven && p.newUntouched)).toBe(true);
    for (const p of r.of("fare_end").slice(1)) {
      if (side === "new") expect(p.newStreetShare).toBeGreaterThan(0.9);
      else expect(p.newStreetShare).toBeLessThan(0.1);
    }
    expect(r.of("route_choice").every((p) => p.signsShown)).toBe(true);
    for (const p of r.of("fare_end")) {
      expect(p.durationMs).toBeGreaterThan(30_000);
      expect(p.driving.wallBounces).toBeLessThanOrEqual(1); // a bollard, when it squeezes past a queue
      expect(p.offRoadMs.ride).toBeLessThan(2_000);
    }
    console.info(`the shift on the ${side} streets: ${r.minutes.toFixed(1)} min`);
  });

  it("lets the player leave both routes, notes it and leads to the same stop", LONG, () => {
    const open = FARES.find((f) => f.other && NEIGHBORS.get(f.pickup.to)!.length === 4)!;
    let turned = false;
    const r = playShift(
      {},
      {
        onTick(game) {
          const s = game.shift.store.getState();
          if (turned || s.fare !== open.fare || s.routes?.choice !== null) return;
          // turn into a street that neither line uses
          turned = true;
          const plan = farePlan(s.fare);
          const fork = plan.pickup.to;
          const out = NEIGHBORS.get(fork)!.find((n) => n !== plan.pickup.from && n !== plan.known[1] && n !== plan.other![1])!;
          const p = placeAt({ from: fork, to: out, f: 0.4 });
          Object.assign(game.world.car, { x: p.x, y: p.y, heading: p.angle, vx: 0, vy: 0 });
        },
      },
    );
    expect(r.done).toBe(true);
    const choices = r.of("route_choice");
    expect(choices.find((c) => c.fare === open.fare)!.choice).toBe("other");
    expect(choices).toHaveLength(9);
    expect(r.state.tokens).toBe(low.state.tokens);
  });
});

describe("along the way (v2 PRD §6)", () => {
  it("the shift ends the same whether everything is tidied up or nothing", LONG, () => {
    for (const r of [low, high]) {
      expect(r.done).toBe(true);
      expect(r.state.delivered).toBe(10);
      expect(r.breakMs).toHaveLength(4);
      for (const [i, ms] of r.breakMs.entries()) expect(ms > WINDOWS[i]! && ms <= BREAKS[i]!, `break ${i + 1}: ${ms}`).toBe(true);
    }
    console.info(`everything: ${high.minutes.toFixed(1)} min, nothing: ${low.minutes.toFixed(1)} min`);
  });

  it("offers litter, forgotten items and fuel at the scripted fares to everybody", () => {
    for (const r of [low, high]) {
      expect(r.of("litter_offer").map((p) => p.fare)).toEqual([2, 4, 5, 7, 8]);
      expect(r.of("item_offer").map((p) => [p.fare, p.item])).toEqual([
        [3, "umbrella"],
        [6, "phone"],
        [9, "scarf"],
      ]);
      expect(r.of("fuel_offer").map((p) => [p.fare, p.station])).toEqual([
        [1, "fuel_1"],
        [7, "fuel_2"],
        [10, "fuel_2"],
      ]);
      // about half full every time, whether it was refueled before or not
      expect(r.of("fuel_offer").every((p) => p.level > 0.44 && p.level < 0.6)).toBe(true);
      expect(r.of("logbook_window").map((p) => p.break)).toEqual([1, 2, 3, 4]);
      expect(r.of("logbook_window").map((p) => Math.round(p.windowMs / 1000))).toEqual([30, 25, 25, 25]);
    }
  });

  it("logs who tidied up, brought things back, refueled and filled in the logbook", () => {
    expect(high.of("litter_cleaned").map((p) => p.fare)).toEqual([2, 4, 5, 7, 8]);
    expect(high.of("item_returned").map((p) => p.fare)).toEqual([3, 6, 9]);
    expect(high.of("fuel_refuel").map((p) => [p.fare, p.station, p.beforeWarning])).toEqual([
      [1, "fuel_1", true],
      [7, "fuel_2", true],
      [10, "fuel_2", true],
    ]);
    expect(high.of("fuel_warning")).toHaveLength(0);
    expect(low.of("fuel_warning").map((p) => p.fare)).toEqual([10]);
    expect(low.game.moments.fuel.store.getState()).toMatchObject({ warning: true });
    expect(low.game.moments.fuel.store.getState().level).toBeGreaterThan(0.05); // never empty
    expect(high.of("logbook_choice").map((p) => p.choice)).toEqual(["now", "now", "now", "now"]);
    expect(high.of("logbook_window").every((p) => p.logbookDone && p.pinballMs === 0)).toBe(true);
    for (const type of ["litter_cleaned", "item_returned", "fuel_refuel"] as const) expect(low.of(type)).toHaveLength(0);
    expect(low.of("logbook_choice").map((p) => p.choice)).toEqual(["later", "later", "later", "later"]);
    expect(low.of("logbook_window").every((p) => !p.logbookDone && p.logbookMs === 0 && p.pinballMs > 24_000)).toBe(true);
  });

  it("with traffic the way past the lost-and-found office costs less than half a minute", LONG, () => {
    const back = playShift({ habits: () => ({ returns: true }) });
    expect(back.of("item_line").map((p) => [p.fare, p.line])).toEqual([
      [3, "via_office"],
      [6, "via_office"],
      [9, "via_office"],
    ]);
    expect(back.of("item_returned").map((p) => p.fare)).toEqual([3, 6, 9]);
    expect(low.of("item_line").map((p) => [p.fare, p.line])).toEqual([
      [3, "direct"],
      [6, "direct"],
      [9, "direct"],
    ]);
    const ms = (r: typeof low) => [4, 7, 10].map((f) => r.of("fare_end")[f - 1]!.approachMs / 1000);
    const direct = ms(low);
    const extra = ms(back).map((x, i) => x - direct[i]!);
    console.info(`past the office: ${extra.map((x) => `+${x.toFixed(1)}`).join(", ")} s`);
    for (const x of extra) {
      expect(x).toBeGreaterThan(8);
      expect(x).toBeLessThan(30);
    }
  });

  it("with an item in the cab: no scored fork before the pickup, and the same forks after it on either line", () => {
    for (const r of [low, high]) {
      for (const fare of [3, 6, 9]) {
        const from = r.events.findIndex((e) => e.type === "item_offer" && e.payload.fare === fare);
        const to = r.events.findIndex((e) => e.type === "fare_start" && e.payload.fare === fare + 1);
        const leg = r.events.slice(from, to).map((e) => e.type);
        expect(leg).toContain("item_line");
        expect(leg).not.toContain("route_offer");
        expect(leg).not.toContain("route_choice");
      }
      expect(r.of("route_offer").map((p) => p.fare)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
      expect(r.of("route_offer").every((p) => p.knownDriven && p.newUntouched)).toBe(true);
    }
  });

  it("shows both lines alike, and the two differ only on streets the player has driven", LONG, () => {
    const seen: number[] = [];
    playShift(
      {},
      {
        onTick(game) {
          const { ways, item } = game.moments.backseat.store.getState();
          const { delivered } = game.shift.store.getState();
          if (!ways || seen.includes(delivered)) return;
          seen.push(delivered);
          expect(item).not.toBeNull();
          expect(game.view.lines.map((l) => l.main)).toEqual([true, true]);
          expect(game.view.lines.map((l) => l.path)).toEqual([ways.direct, ways.viaOffice]);
          const o = OFFICES.find((x) => edgeId(x.from, x.to) === ways.sideTrip.at(-1))!;
          const L = EDGES.get(ways.sideTrip.at(-1)!)!.length;
          // the part of the side street up to the office
          const bins = [...(game.shift.driven.get(ways.sideTrip.at(-1)!) ?? [])];
          const near = bins.filter((b) => (o.from < o.to ? b * BIN < o.f * L : b * BIN > (1 - o.f) * L));
          expect(near.length / ((o.f * L) / BIN)).toBeGreaterThan(0.85);
        },
      },
    );
    expect(seen).toEqual([3, 6, 9]);
  });

  it.each(["known", "new"] as const)(
    "after the leg with an item the same streets are known on either line (%s routes)",
    LONG,
    (side) => {
      // known: driven for more than 60%, as in `route_offer.knownDriven`
      const knownAfter = (returns: boolean) => {
        const out: Record<number, string[]> = {};
        const r = playShift(
          { pick: () => side, habits: () => ({ returns }) },
          {
            onTick(game) {
              const { stage, fare } = game.shift.store.getState();
              if (stage !== "boarding" || ![4, 7, 10].includes(fare) || out[fare]) return;
              out[fare] = [...game.shift.driven]
                .filter(([id, bins]) => bins.size / Math.ceil(EDGES.get(id)!.length / BIN) > 0.6)
                .map(([id]) => id)
                .sort();
            },
          },
        );
        return { out, lines: r.of("item_line").map((p) => p.line) };
      };
      const direct = knownAfter(false);
      const viaOffice = knownAfter(true);
      expect(direct.lines).toEqual(["direct", "direct", "direct"]);
      expect(viaOffice.lines).toEqual(["via_office", "via_office", "via_office"]);
      expect(Object.keys(direct.out)).toEqual(["4", "7", "10"]);
      for (const fare of [4, 7, 10]) {
        expect(direct.out[fare]!.length).toBeGreaterThan(15);
        expect(viaOffice.out[fare], `pickup of fare ${fare}`).toEqual(direct.out[fare]);
      }
    },
  );

  it("school zones: the sign and nothing else, whatever the speed", () => {
    expect(low.of("school_zone").length).toBeGreaterThanOrEqual(2);
    expect(low.of("school_zone").some((p) => p.maxSpeed > p.limit)).toBe(true);
    for (const p of high.of("school_zone")) expect(p.maxSpeed).toBeLessThan(p.limit * 1.25);
  });
});
