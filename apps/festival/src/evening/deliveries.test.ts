import {
  DeliveryMenusFileSchema,
  GameEventSchema,
  type AnyGameEvent,
  type DockId,
  type FestivalConfig,
} from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import raw from "../../data/delivery-menus.json";
import { startedSession } from "../../test/fixtures.ts";
import { DELIVERED_NOTE_MS, PARADE_MS, PARADE_SIGNATURE, REST_MS, createDeliveries } from "./deliveries.ts";
import { socialOrderFor } from "../measurement/counterbalance.ts";
import { DELIVERY_MENUS, TRADING_DOCK, cratesShown, menuAt, tripMs, tripSeconds } from "./menus.ts";

function setup(over: Partial<FestivalConfig> = {}, participantId = "p1") {
  const { session, time, platform, events } = startedSession(over, participantId);
  session.enterPhase("delivery");
  const d = createDeliveries({
    logger: session.logger,
    now: () => session.now(),
    timers: time,
    watch: () => session.activity.watch(),
    activeMsBetween: (x, y) => session.activity.activeMsBetween(x, y),
    seed: session.seed,
    config: session.config,
    enterPhase: (phase) => session.enterPhase(phase),
  });
  d.start();
  /** `ms` of session time with input every second (the player stays active). */
  const play = (ms: number) => {
    for (let t = 0; t < ms; t += 1_000) {
      time.advance(Math.min(1_000, ms - t));
      platform.input();
    }
  };
  const of = (type: string) => events().filter((e) => e.type === type) as AnyGameEvent[];
  const st = () => d.store.getState();
  /** Sails to a dock and waits for the arrival. */
  const sail = (dock: DockId) => {
    d.boat.getState().sailTo({ dock }, "tap");
    play(d.boat.getState().voyage!.travelMs + 100);
  };
  return { session, time, platform, events, d, play, of, st, sail };
}

describe("delivery menus (PRD §6.4)", () => {
  it("the schedule file is valid: one crate per distance, both beneficiaries, balanced blocks", () => {
    const file = DeliveryMenusFileSchema.parse(raw);
    expect(file.tradingDock).toBe("railway");
    expect(DELIVERY_MENUS.length % 6).toBe(0);
    for (let b = 0; b < DELIVERY_MENUS.length / 6; b++) {
      const kinds = DELIVERY_MENUS.slice(b * 6, b * 6 + 6).flatMap((m) =>
        m.crates.map((c) => `${c.beneficiary}:${c.distance}:${c.tokens}`),
      );
      expect(new Set(kinds).size).toBe(18);
    }
  });

  it("destinations are existing docks chosen by path length: about 20, 35–40 and 50 s with the cargo boat", () => {
    const f = 0.208;
    const byDistance = { near: new Set<number>(), canal: new Set<number>(), far: new Set<number>() };
    for (const m of DELIVERY_MENUS) for (const c of m.crates) byDistance[c.distance].add(tripMs(c.dockId, f));
    // every dock of a class is the same trip
    for (const set of Object.values(byDistance)) expect(set.size).toBe(1);
    const [near, canal, far] = (["near", "canal", "far"] as const).map((k) => [...byDistance[k]][0]!);
    expect(near).toBeGreaterThan(17_000);
    expect(near).toBeLessThan(22_000);
    expect(canal).toBeGreaterThan(33_000);
    expect(canal).toBeLessThan(40_000);
    expect(far).toBeGreaterThan(47_000);
    expect(far).toBeLessThan(53_000);
    expect(tripSeconds("lanterns", f)).toBe(20);
    expect(tripSeconds("lily_pond", f)).toBe(50);
  });

  it("crate positions are seeded per participant and menu, and the same on every showing", () => {
    const m = menuAt(0);
    expect(cratesShown(m, 7)).toEqual(cratesShown(m, 7));
    const orders = new Set(
      Array.from({ length: 30 }, (_, s) =>
        cratesShown(m, s)
          .map((c) => c.distance)
          .join(","),
      ),
    );
    expect(orders.size).toBeGreaterThan(1);
    expect(menuAt(DELIVERY_MENUS.length)).toBe(menuAt(0)); // the schedule starts again if a player gets that far
  });
});

describe("deliveries", () => {
  it("starts at the trading dock with the first menu of the schedule", () => {
    const { of, st, d, session } = setup();
    expect(d.boat.getState().docked).toBe(TRADING_DOCK);
    expect(of("dock_arrive").at(-1)!.payload).toEqual({ dockId: "railway" });
    const shown = of("delivery_menu_shown");
    expect(shown).toHaveLength(1);
    expect(shown[0]!.payload).toEqual({ menuId: 1, crates: cratesShown(menuAt(0), session.seed) });
    expect(st().menu?.menuId).toBe(1);
  });

  it("a crate: loaded, sailed at cargo speed, unloaded on arrival, then the next menu back at the dock", () => {
    const { of, st, play, sail, events } = setup();
    play(3_000);
    const crate = st().menu!.crates[1]!;
    st().choose(crate.crateId);
    expect(of("delivery_choice").at(-1)!.payload).toEqual({ menuId: 1, choice: crate.crateId, position: 1, latencyMs: 3_000 });
    expect(st().menu).toBeNull();
    expect(st().cargo?.crate).toEqual(crate);
    // a second choice does nothing while a crate is aboard
    st().choose("rest");
    expect(of("delivery_choice")).toHaveLength(1);

    sail(crate.dockId);
    expect(of("sail_to").at(-1)!.payload).toMatchObject({ destinationId: crate.dockId, travelMs: tripMs(crate.dockId, 0.208) });
    const done = of("delivery_complete");
    expect(done).toHaveLength(1);
    expect(done[0]!.payload).toMatchObject({ crateId: crate.crateId, menuId: 1, beneficiary: crate.beneficiary, auto: false });
    expect(Math.abs((done[0]!.payload as { tripMs: number }).tripMs - tripMs(crate.dockId, 0.208))).toBeLessThan(200);
    expect(st().tokens[crate.beneficiary]).toBe(crate.tokens);
    expect(st().delivered).toBe(crate.crateId);
    play(DELIVERED_NOTE_MS);
    expect(st().delivered).toBeNull();

    sail(TRADING_DOCK);
    expect(st().menu?.menuId).toBe(2);
    expect(of("delivery_menu_shown").map((e) => (e.payload as { menuId: number }).menuId)).toEqual([1, 2]);
    for (const e of events()) expect(GameEventSchema.safeParse(e).success).toBe(true);
  });

  it("self and other crates sail, unload and read the same (PRD §6.7 guardrail 4)", () => {
    const self = setup({}, "p-self");
    const other = setup({}, "p-other");
    // the same menu: one player takes a self crate, the other an other crate
    const s = self.st().menu!.crates.find((c) => c.beneficiary === "self")!;
    const o = other.st().menu!.crates.find((c) => c.beneficiary === "other")!;
    for (const [x, c] of [
      [self, s],
      [other, o],
    ] as const) {
      x.st().choose(c.crateId);
      x.sail(c.dockId);
      const trip = x.of("sail_to").at(-1)!.payload as { travelMs: number };
      expect(trip.travelMs).toBe(tripMs(c.dockId, 0.208)); // depends on the dock only
      expect(x.st().delivered).toBe(c.crateId);
      expect(x.st().cargo).toBeNull();
    }
    // the store's state after a delivery differs only in which token count went up
    const shape = (x: ReturnType<typeof setup>) => Object.keys(x.st()).sort();
    expect(shape(self)).toEqual(shape(other));
  });

  it("the menu is not modal: sailing away hides it, coming back shows the same menu again", () => {
    const { of, st, sail, play, session } = setup();
    const setupNow = () => session.now();
    sail("square");
    expect(st().menu?.menuId).toBe(1); // still waiting at the trading dock
    sail(TRADING_DOCK);
    const shown = of("delivery_menu_shown");
    expect(shown.map((e) => (e.payload as { menuId: number }).menuId)).toEqual([1, 1]);
    play(2_000);
    const shownAt = st().menu!.shownAt;
    st().choose(st().menu!.crates[0]!.crateId);
    // latency counts from the latest showing
    expect((of("delivery_choice")[0]!.payload as { latencyMs: number }).latencyMs).toBe(Math.round(setupNow() - shownAt));
  });

  it("choices only at the trading dock", () => {
    const { of, st, d } = setup();
    d.boat.getState().sailTo({ dock: "square" }, "tap");
    st().choose(st().menu!.crates[0]!.crateId);
    expect(of("delivery_choice")).toHaveLength(0);
  });

  it("rest by the water: 30 s watched, no tokens, then the next menu", () => {
    const { of, st, time, session } = setup();
    st().choose("rest");
    expect(of("delivery_choice")[0]!.payload).toMatchObject({ choice: "rest", position: null });
    expect(st().resting).not.toBeNull();
    const t0 = session.now();
    time.advance(REST_MS); // no input: resting is watched, the player stays active
    expect(of("delivery_rest_end")[0]!.payload).toEqual({ menuId: 1, durationMs: REST_MS, bySunset: false });
    expect(session.activity.activeMsBetween(t0, session.now())).toBe(REST_MS);
    expect(st().menu?.menuId).toBe(2);
    expect(st().tokens).toEqual({ self: 0, other: 0 });
  });

  it("sunset after deliveryMs of active time: a crate aboard is delivered and counted, then the parade", () => {
    const { of, st, play, d, session } = setup({ deliveryMs: 60_000 });
    play(50_000);
    const crate = st().menu!.crates.find((c) => c.distance === "far")!;
    st().choose(crate.crateId);
    d.boat.getState().sailTo({ dock: crate.dockId }, "tap");
    play(11_000);
    const done = of("delivery_complete");
    expect(done).toHaveLength(1);
    expect(done[0]!.payload).toMatchObject({ crateId: crate.crateId, auto: true });
    expect(st().phase).toBe("finale");
    expect(st().tokens[crate.beneficiary]).toBe(crate.tokens);
    expect(d.boat.getState().voyage).toBeNull();
    expect(session.currentPhase).toBe("parade");
    // no arrival after sunset
    play(5_000);
    st().answerFinale("flotilla");
    play(60_000);
    expect(of("dock_arrive").filter((e) => (e.payload as { dockId: string }).dockId === crate.dockId)).toHaveLength(0);
    expect(st().phase).toBe("done");
  });

  it("sunset ends a rest; the parade lasts PARADE_MS and is the same for everyone", () => {
    const a = setup({ deliveryMs: 20_000 });
    a.st().choose("rest");
    a.time.advance(20_100);
    expect(a.of("delivery_rest_end")[0]!.payload).toMatchObject({ bySunset: true });
    expect(a.st().phase).toBe("finale");
    a.st().answerFinale("flotilla");
    expect(a.st().phase).toBe("parade");
    a.time.advance(a.st().paradeStartedAt + PARADE_MS - 1 - a.session.now());
    expect(a.st().phase).toBe("parade");
    a.time.advance(1);
    expect(a.st().phase).toBe("done");
    // everyone's parade: the same villager boats at the same places, the player in slot 0
    const b = setup({ deliveryMs: 20_000 }, "p2");
    b.st().endNow();
    expect(b.st().phase).toBe("finale");
    b.st().answerFinale("quiet_bank");
    b.st().endNow();
    expect(b.st().phase).toBe("done");
    expect(a.st().others()).toEqual(b.st().others());
    expect(PARADE_SIGNATURE).toMatch(/^aki@/);
    expect(b.st().paradeBoat(true)).toEqual(a.st().paradeBoat(true));
  });

  it("the clock runs on active time: idle at the menu, sunset waits", () => {
    const { st, time } = setup({ deliveryMs: 30_000 });
    time.advance(120_000); // no input: idle after the threshold
    expect(st().phase).toBe("deliveries");
  });
});

describe("lighting the canal (Lantern Night spec §4)", () => {
  it("every crate lights its dock the same way, whoever it is for and however far", () => {
    const runs = (["self", "other"] as const).map((who) => {
      const x = setup({}, `p-${who}`);
      const crate = x.st().menu!.crates.find((c) => c.beneficiary === who)!;
      x.st().choose(crate.crateId);
      x.sail(crate.dockId);
      return { x, crate };
    });
    for (const { x, crate } of runs) {
      expect(x.of("canal_lit").map((e) => e.payload)).toEqual([{ dockId: crate.dockId, crateId: crate.crateId }]);
      expect(x.st().lit).toEqual([crate.dockId]);
      expect(x.st().litDocks()).toEqual([crate.dockId]);
    }
    // the same dock lit by a self crate and an other crate: the same state apart from the tokens
    const strip = (x: ReturnType<typeof setup>) => ({
      lit: x.st().lit,
      litDocks: x.st().litDocks(),
      delivered: !!x.st().delivered,
    });
    const [a, b] = runs.map(({ x }) => x);
    if (runs[0]!.crate.dockId === runs[1]!.crate.dockId) expect(strip(a!)).toEqual(strip(b!));
  });

  it("a second crate for a lit dock logs again; the dock stays lit once", () => {
    const { st, sail, of } = setup();
    for (let k = 0; k < 2; k++) {
      const crate = st().menu!.crates.find((c) => c.distance === "near")!;
      st().choose(crate.crateId);
      sail(crate.dockId);
      sail(TRADING_DOCK);
    }
    const lit = of("canal_lit").map((e) => (e.payload as { dockId: DockId }).dockId);
    expect(lit).toHaveLength(2);
    expect(st().lit).toEqual([...new Set(lit)]);
  });

  it("at the end the villagers light every remaining dock: the same route for every player", () => {
    const a = setup({ deliveryMs: 60_000 }, "pa");
    const crate = a.st().menu!.crates[0]!;
    a.st().choose(crate.crateId);
    a.sail(crate.dockId);
    const b = setup({ deliveryMs: 60_000 }, "pb"); // delivers nothing
    for (const x of [a, b]) {
      x.play(61_000);
      expect(x.st().phase).toBe("finale");
      expect(x.st().allLit).toBe(true);
    }
    expect(a.st().litDocks()).toEqual(b.st().litDocks());
    expect(b.of("canal_lit")).toHaveLength(0); // the villagers' lights are not the player's
  });
});

describe("the parade finale (Lantern Night spec §5)", () => {
  it("two answers in a seeded order, logged with the latency; the parade is the same either way", () => {
    const orders = new Set<string>();
    const results = (["flotilla", "quiet_bank"] as const).map((position, k) => {
      const x = setup({ deliveryMs: 10_000 }, `pf${k}`);
      x.play(10_500);
      expect(x.st().phase).toBe("finale");
      const finale = x.st().finale!;
      orders.add(finale.order);
      expect(finale.order).toBe(socialOrderFor(x.session.seed, "finale"));
      x.time.advance(1_500);
      const latencyMs = Math.round(x.session.now() - finale.shownAt);
      x.st().answerFinale(position);
      expect(x.of("finale_position")[0]!.payload).toEqual({ position, latencyMs, buttonOrder: finale.order });
      x.st().answerFinale(position === "flotilla" ? "quiet_bank" : "flotilla"); // once only
      expect(x.of("finale_position")).toHaveLength(1);
      const at = x.st().paradeStartedAt;
      x.time.advance(PARADE_MS / 2);
      const mid = { others: x.st().others(), boat: x.st().paradeBoat(false), lit: x.st().litDocks() };
      x.time.advance(PARADE_MS / 2);
      return { mid, ms: x.st().paradeStartedAt - at, phase: x.st().phase };
    });
    expect(results[0]).toEqual(results[1]);
    expect(results[0]!.phase).toBe("done");
    // the seeded order differs between participants
    for (let i = 0; i < 12 && orders.size < 2; i++) {
      const { session } = startedSession({}, `po${i}`);
      orders.add(socialOrderFor(session.seed, "finale"));
    }
    expect(orders).toEqual(new Set(["social_first", "solo_first"]));
  });

  it("the finale is asked once the deliveries end; nothing else is chosen meanwhile", () => {
    const x = setup({ deliveryMs: 5_000 });
    x.play(6_000);
    const crate = x.st().menu?.crates[0];
    expect(x.st().menu).toBeNull();
    if (crate) x.st().choose(crate.crateId);
    expect(x.of("delivery_choice")).toHaveLength(0);
    expect(x.session.currentPhase).toBe("parade");
  });
});
