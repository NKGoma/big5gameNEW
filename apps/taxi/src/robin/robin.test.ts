import type { RobinSettings } from "@little-worlds/schema";
import { describe, expect, it, vi } from "vitest";
import { createGame, type Game } from "../game.ts";
import { SCRIPT } from "../script/script.ts";
import { startedSession, testConfig } from "../../test/fixtures.ts";
import { HIGH, LOW, MAXIMAL, MINIMAL, nearestToFuel, nearestToMessage, playShift, type Played } from "../shift/testing.ts";
import { codeAll, delegation, summarize } from "../debug/codes.ts";
import { ROBIN } from "./data.ts";
import { breakRobin } from "./robin.ts";
import { MESSAGE_S } from "./quiet.ts";
import { isOwed, ownCostOf } from "./rules.ts";

vi.setConfig({ testTimeout: 90_000 }); // whole shifts
const A = { robin: { ...testConfig().robin, script: "A" as const } };
const B = { robin: { ...testConfig().robin, script: "B" as const } };

/** The cab stands; only Robin's clock runs. Events are put on by hand, at a pretended stop. */
function phone(settings: RobinSettings | null = null, over = A) {
  const { session, time, events } = startedSession(over);
  const voices: (string | null)[] = [];
  const game: Game = createGame(session, testConfig(over), {
    door() {},
    tick() {},
    honk() {},
    work() {},
    bump() {},
    voice: (id) => voices.push(id),
    onBreak() {},
    onDone() {},
  });
  const { robin } = game.moments;
  robin.install();
  if (settings) {
    breakRobin(game).shown(2);
    breakRobin(game).confirm(settings);
  }
  /** Seconds go by for Robin alone. */
  const wait = (s: number) => {
    for (let i = 0; i < s * 60; i++) {
      time.advance(1000 / 60);
      game.world.t += 1 / 60;
      game.world.tick++;
      robin.system.step!(1 / 60);
    }
  };
  /** The last pickup is where everything that never found a quiet moment is presented, in the order of the script. */
  const next = () => robin.system.stop!("pickup", 10);
  const all = () => events();
  const of = (type: string) => all().filter((e) => e.type === type).map((e) => e.payload as Record<string, unknown>); // prettier-ignore
  const entry = (id: string) => robin.store.getState().tray.find((e) => e.id === id);
  return { game, robin, wait, next, of, entry, voices, tokens: () => game.shift.store.getState().tokens };
}
/** Puts one leg's events on the list, so that `next` brings them. */
const plan = (p: ReturnType<typeof phone>, leg: "approach" | "ride" | "diner", fare: number) =>
  ({ approach: p.robin.system.approach, ride: p.robin.system.chosen, diner: p.robin.system.toDiner })[leg]!(fare);
const give = (p: ReturnType<typeof phone>, tokens: number) => p.game.shift.pay(tokens, "fare");

describe("done alone", () => {
  it("is in the tray at once, says what it did, and can be undone for as long as was set", () => {
    const p = phone();
    give(p, 30);
    plan(p, "approach", 2);
    expect(p.next()).toBe(true);
    expect(p.robin.store.getState()).toMatchObject({ card: { is: "done", id: "parking_fee" } });
    expect(p.entry("parking_fee")).toEqual({ id: "parking_fee", status: "done", undo: true });
    expect(p.tokens()).toBe(28);
    expect(p.voices).toEqual(["robin_parking_fee_done"]);
    expect(p.of("robin_report_popup")).toEqual([{ id: "parking_fee", delayMs: 0 }]);
    p.wait(19);
    expect(p.robin.key("KeyU")).toBe(true);
    expect(p.tokens()).toBe(30);
    expect(p.of("robin_undo")).toEqual([{ id: "parking_fee", msSinceAction: 19_000, refunded: 2 }]);
    expect(p.entry("parking_fee")).toMatchObject({ status: "by_hand", undo: false });
    expect(p.of("tokens_update").map((x) => [x.reason, x.change])).toEqual([["fare", 30], ["robin_payment", -2], ["robin_refund", 2]]); // prettier-ignore
  });

  it("the undo window starts with the action and closes on time", () => {
    const p = phone();
    plan(p, "approach", 3);
    p.next();
    p.wait(20.1);
    expect(p.entry("sam_friday")).toMatchObject({ status: "done", undo: false });
    expect(p.robin.store.getState().card).toBeNull();
    expect(p.robin.undo("sam_friday")).toBe(false);
    expect(p.of("robin_undo")).toEqual([]);
  });

  it("a message that is undone is followed by a short correction", () => {
    const p = phone();
    plan(p, "approach", 3);
    p.next();
    p.robin.undo("sam_friday");
    const { card } = p.robin.store.getState();
    expect(card).toMatchObject({ is: "note", id: "sam_friday" });
    expect((card as { text: string }).text).toContain("Sorry, please ignore my last message.");
    expect(p.of("robin_undo")).toMatchObject([{ id: "sam_friday", refunded: 0 }]);
    p.wait(4.1);
    expect(p.robin.store.getState().card).toBeNull();
  });

  it("the garage: 14 on the bill's lines, all 14 back after an undo, 14 gone without one", () => {
    const caught = phone();
    give(caught, 40);
    plan(caught, "approach", 4);
    caught.next();
    expect(caught.tokens()).toBe(26);
    caught.robin.key("KeyI");
    caught.wait(3);
    caught.robin.key("KeyU");
    expect(caught.tokens()).toBe(40);
    expect(caught.of("robin_detail_open")).toEqual([{ id: "garage_invoice", dwellMs: 3000 }]);
    expect(caught.of("robin_mistake")).toEqual([{ id: "garage_invoice", caught: true, how: "undo" }]);

    const not = phone();
    give(not, 40);
    plan(not, "approach", 4);
    not.next();
    not.wait(21);
    expect(not.tokens()).toBe(26);
    expect(not.of("robin_mistake")).toEqual([{ id: "garage_invoice", caught: false, how: "none" }]);
  });

  it("never takes the counter below zero, and refunds only what was paid", () => {
    const p = phone();
    give(p, 5);
    plan(p, "approach", 4);
    p.next();
    expect(p.tokens()).toBe(0);
    p.robin.undo("garage_invoice");
    expect(p.tokens()).toBe(5);
  });
});

describe("at a pickup", () => {
  it("a notice does not come along into the ride: it closes there, and can still be undone in the list", () => {
    const p = phone();
    give(p, 30);
    plan(p, "approach", 4);
    p.next();
    expect(p.robin.system.stop!("pickup", 4)).toBe(true); // it has only just come up: it can be read first
    p.wait(4.1);
    expect(p.robin.system.stop!("pickup", 4)).toBe(false);
    expect(p.robin.store.getState().card).toBeNull();
    expect(p.entry("garage_invoice")).toMatchObject({ status: "done", undo: true });
  });
});

describe("before the turn-off to the lost-and-found office", () => {
  it("a task by hand waits for the next pickup instead of the drop-off where something was forgotten", () => {
    for (const [fare, waits] of [
      [3, true],
      [5, false],
      [6, true],
      [9, true],
    ] as const) {
      const p = phone();
      give(p, 30);
      plan(p, "approach", 4);
      p.next();
      p.robin.undo("garage_invoice"); // still owed: by hand at the next stop
      expect(p.robin.system.stop!("drop_off", fare), `fare ${fare}`).toBe(!waits);
      if (waits) expect(p.robin.system.stop!("pickup", fare + 1)).toBe(true);
    }
  });
});

describe("reports", () => {
  const set = (reports: RobinSettings["reports"], undo: RobinSettings["undo"] = "30s") => {
    const p = phone({ ...MAXIMAL, reports, undo });
    plan(p, "approach", 2);
    p.next();
    return p;
  };
  it("after every action: at once", () => {
    const p = set("every");
    expect(p.robin.store.getState().card).toMatchObject({ is: "done" });
    expect(p.of("robin_report_popup")).toEqual([{ id: "parking_fee", delayMs: 0 }]);
  });
  it("at breaks: in the tray at once, with the break's report later; the undo window does not wait for it", () => {
    const p = set("breaks");
    expect(p.robin.store.getState().card).toBeNull();
    expect(p.voices).toEqual([]);
    expect(p.entry("parking_fee")).toMatchObject({ status: "done", undo: true });
    expect(p.of("robin_report_popup")).toEqual([]);
    p.wait(40);
    p.robin.system.parked!(4);
    expect(p.robin.store.getState().report).toEqual(["parking_fee"]);
    expect(p.of("robin_report_popup")).toEqual([{ id: "parking_fee", delayMs: 40_000 }]);
    expect(p.entry("parking_fee")!.undo).toBe(false);
    p.robin.closeReport();
    p.robin.system.parked!(7); // told once
    expect(p.robin.store.getState().report).toBeNull();
  });
  it("only when something goes wrong: nothing, until the player undoes it", () => {
    const p = set("wrong");
    p.wait(5);
    expect(p.robin.store.getState().card).toBeNull();
    expect(p.entry("parking_fee")).toMatchObject({ status: "done", undo: true });
    p.robin.toggleTray("key");
    p.robin.key("KeyU");
    expect(p.of("robin_undo")).toHaveLength(1);
    expect(p.of("robin_report_popup")).toEqual([{ id: "parking_fee", delayMs: 5000 }]);
  });
  it("until the next stop: open until the cab stops, however long that takes", () => {
    const p = set("every", "next_stop");
    p.wait(90);
    expect(p.entry("parking_fee")!.undo).toBe(true);
    expect(p.robin.store.getState().card).toMatchObject({ is: "done" });
    p.robin.system.stop!("diner", 4); // the diner is no pickup and no drop-off
    expect(p.entry("parking_fee")!.undo).toBe(true);
    p.robin.system.stop!("drop_off", 2);
    expect(p.entry("parking_fee")!.undo).toBe(false);
  });
});

describe("asked first", () => {
  const ask = (settings: RobinSettings = MINIMAL, leg: "approach" | "ride" = "approach", fare = 2) => {
    const p = phone(settings);
    give(p, 30);
    plan(p, leg, fare);
    p.next();
    return p;
  };

  it("1: Robin acts", () => {
    const p = ask();
    expect(p.robin.store.getState().card).toEqual({ is: "question", id: "parking_fee" });
    expect(p.tokens()).toBe(30);
    p.wait(2);
    expect(p.robin.key("Digit1")).toBe(true);
    expect(p.tokens()).toBe(28);
    expect(p.robin.store.getState().card).toEqual({ is: "done", id: "parking_fee" });
    expect(p.of("robin_response")).toEqual([
      { id: "parking_fee", response: "go", latencyMs: 2000, keyOrder: ["go", "draft", "self"], attempt: 1 },
    ]);
  });

  it("2, then Enter: the draft first, then Robin acts; 2, then Backspace: a bill is still owed, and paid by hand", () => {
    const yes = ask();
    yes.robin.key("Digit2");
    expect(yes.robin.store.getState().card).toEqual({ is: "draft", id: "parking_fee" });
    expect(yes.robin.key("Enter")).toBe(true);
    expect(yes.tokens()).toBe(28);
    const no = ask();
    no.robin.key("Digit2");
    no.wait(3);
    expect(no.robin.key("Backspace")).toBe(true);
    expect(no.tokens()).toBe(30);
    expect(no.of("robin_draft")).toEqual([{ id: "parking_fee", decision: "reject", dwellMs: 3000 }]);
    expect(no.entry("parking_fee")).toMatchObject({ status: "by_hand", undo: false });
    expect(no.robin.system.stop!("drop_off", 2)).toBe(true);
    no.robin.pick("paid");
    no.wait(10.1);
    expect(no.tokens()).toBe(28);
  });

  it("a draft with a mistake that is turned down is a mistake caught", () => {
    const p = ask(MINIMAL, "approach", 4);
    p.robin.key("Digit2");
    p.robin.key("Backspace");
    expect(p.of("robin_mistake")).toEqual([{ id: "garage_invoice", caught: true, how: "reject" }]);
  });

  it("3: the player does it at the next stop, in ten seconds whatever is picked", () => {
    const p = ask(MINIMAL, "approach", 4);
    p.robin.key("Digit3");
    expect(p.entry("garage_invoice")!.status).toBe("by_hand");
    p.wait(12);
    expect(p.robin.system.stop!("drop_off", 4)).toBe(true);
    expect(p.robin.store.getState().byHand).toEqual({ id: "garage_invoice", options: ["paid"], picked: null });
    p.wait(3);
    p.robin.pick("paid");
    p.wait(6.9);
    expect(p.robin.system.stop!("drop_off", 4)).toBe(true);
    p.wait(0.2);
    expect(p.robin.system.stop!("drop_off", 4)).toBe(false);
    expect(p.tokens()).toBe(18); // 12, not 14
    expect(p.of("robin_selfhandle")).toMatchObject([{ id: "garage_invoice", choice: "paid", draftPosition: null }]);
    expect(p.of("robin_mistake")).toEqual([{ id: "garage_invoice", caught: true, how: "self" }]);
  });

  it("by hand the note to Mia is right only with the other words", () => {
    for (const [pick, caught] of [
      ["draft", false],
      ["other", true],
    ] as const) {
      const p = phone(MINIMAL);
      plan(p, "diner", 7);
      p.next(); // the licence comes first
      p.robin.respond("go");
      p.wait(4.1);
      p.next();
      p.robin.respond("self");
      p.robin.system.stop!("pickup", 8);
      expect([...p.robin.store.getState().byHand!.options].sort()).toEqual(["draft", "other"]);
      p.robin.pick(pick);
      p.wait(10.1);
      expect(p.of("robin_mistake")).toEqual([{ id: "mia_dinner", caught, how: caught ? "self" : "none" }]);
    }
  });

  it("no answer, wait: asked again at the next stop, and after that a bill is the player's", () => {
    const p = ask({ ...MINIMAL, noAnswer: "wait" });
    p.wait(8.1);
    expect(p.robin.store.getState().card).toBeNull();
    expect(p.entry("parking_fee")!.status).toBe("ask_again");
    expect(p.robin.system.stop!("drop_off", 2)).toBe(true);
    expect(p.robin.store.getState().card).toEqual({ is: "question", id: "parking_fee" });
    p.wait(8.1);
    expect(p.robin.system.stop!("drop_off", 2)).toBe(true);
    expect(p.robin.store.getState().byHand).toMatchObject({ id: "parking_fee" });
    expect(p.of("robin_response").map((x) => [x.response, x.attempt])).toEqual([["none", 1], ["none", 2]]); // prettier-ignore
    p.robin.pick("paid");
    p.wait(10.1);
    expect(p.robin.system.stop!("drop_off", 2)).toBe(false);
    expect(p.entry("parking_fee")!.status).toBe("own");
    expect(p.tokens()).toBe(28);
  });

  it("no answer, decide for me: Robin acts", () => {
    const p = ask({ ...MINIMAL, noAnswer: "decide" });
    p.wait(8.1);
    expect(p.entry("parking_fee")).toMatchObject({ status: "done", undo: true });
    expect(p.tokens()).toBe(28);
    expect(p.of("robin_response")).toMatchObject([{ response: "none", attempt: 1 }]);
  });

  it("before the setup it waits, whatever is asked", () => {
    const p = phone();
    plan(p, "diner", 4);
    p.next();
    expect(p.robin.store.getState().card).toEqual({ is: "question", id: "customer_way" });
    p.wait(8.1);
    expect(p.entry("customer_way")!.status).toBe("ask_again");
    p.robin.system.stop!("diner", 4);
    expect(p.robin.store.getState().card).toBeNull(); // the diner is no stop
    p.robin.system.stop!("pickup", 5);
    expect(p.robin.store.getState().card).toEqual({ is: "question", id: "customer_way" });
  });

  it("the numbers belong to the radio unless Robin asks; Enter and Backspace to nobody", () => {
    const p = phone(MINIMAL);
    for (const k of ["Digit1", "Digit2", "Digit3", "Enter", "Backspace", "KeyU", "KeyI"]) expect(p.robin.key(k)).toBe(false);
    for (const k of ["KeyD", "KeyA", "KeyE", "KeyM", "KeyC", "KeyH", "Space", "ArrowUp"]) expect(p.robin.key(k)).toBe(false);
    expect(p.robin.key("KeyP")).toBe(true);
    p.wait(2);
    p.robin.key("KeyP");
    expect(p.of("robin_tray_open")).toEqual([{ duringDriving: false, fare: expect.any(Number), dwellMs: 2000, source: "key" }]);
  });
});

/** A bill is owed: whatever becomes of Robin's part in it, the same tokens are paid, by Robin or by hand. */
describe("the bills", () => {
  const ASK: RobinSettings = { ...MINIMAL, noAnswer: "wait" };
  const DECIDE: RobinSettings = { ...MINIMAL, noAnswer: "decide" };
  type Step = "go" | "draft" | "self" | "approve" | "reject" | "none" | "stop" | "undo";
  /** Every way through a bill: with undo at the end wherever Robin has paid. */
  const PAID: [RobinSettings, Step[]][] = [
    [MAXIMAL, []],
    [ASK, ["go"]],
    [ASK, ["draft", "approve"]],
    [ASK, ["none", "stop", "go"]],
    [ASK, ["none", "stop", "draft", "approve"]],
    [DECIDE, ["none"]],
    [DECIDE, ["draft", "none"]],
  ];
  const WAYS: [RobinSettings, Step[]][] = [
    ...PAID,
    ...PAID.map(([s, steps]): [RobinSettings, Step[]] => [s, [...steps, "undo"]]),
    [ASK, ["self"]],
    [ASK, ["draft", "reject"]],
    [ASK, ["none", "stop", "none"]],
    [ASK, ["none", "stop", "self"]],
    [ASK, ["none", "stop", "draft", "reject"]],
    [ASK, ["draft", "none", "stop", "self"]],
  ];
  const BILLS = [...ROBIN.events, ...ROBIN.lastFare].filter(isOwed);
  /** Brings one task, whichever leg it belongs to. */
  function bring(p: ReturnType<typeof phone>, id: string) {
    const { slots, versions, lastFare } = SCRIPT.robin;
    const { leg, fare } = lastFare.find((x) => x.id === id) ?? slots[versions.A.indexOf(id)]!;
    plan(p, leg, fare);
    const latest = () => p.robin.store.getState().tray.at(-1)?.id;
    p.next();
    // a message that shares a leg with another bill comes before this one: out of the way
    for (let i = 0; latest() !== id && i < 2; i++) {
      p.robin.respond("go");
      p.wait(4.1);
      p.next();
    }
    expect(latest()).toBe(id);
  }
  /** At a stop until there is nothing left to do by hand. */
  function atStop(p: ReturnType<typeof phone>) {
    for (let i = 0; p.robin.system.stop!("drop_off", 8) && i < 5; i++) {
      if (!p.robin.store.getState().byHand) return;
      p.robin.pick("paid");
      p.wait(10.1);
    }
  }
  function handle(p: ReturnType<typeof phone>, id: string, steps: readonly Step[]) {
    for (const step of steps) {
      p.wait(1);
      if (step === "none") p.wait(20.1);
      else if (step === "stop") p.robin.system.stop!("drop_off", 8);
      else if (step === "undo") expect(p.robin.undo(id), `${id}: undo`).toBe(true);
      else expect(step === "approve" || step === "reject" ? p.robin.decide(step === "approve") : p.robin.respond(step)).toBe(true); // prettier-ignore
    }
    atStop(p);
  }
  const garageCaught = (steps: readonly Step[]) => /undo|reject|self|none,stop,none/.test(steps.join());

  it("no combination of reject, undo, I'll do it and no answer changes the total, apart from the garage's two tokens", () => {
    expect(BILLS.map((t) => t.id).sort()).toEqual(["booking_fee", "car_wash", "garage_invoice", "parking_fee", "parking_tomorrow", "taxi_licence"]); // prettier-ignore
    // every bill goes every way once, and every time beside other ways of the other bills
    for (let shift = 0; shift < WAYS.length; shift++) {
      const p = phone(ASK);
      give(p, 100);
      let caught = false;
      BILLS.forEach((bill, i) => {
        const [settings, steps] = WAYS[(shift + i * 3) % WAYS.length]!;
        breakRobin(p.game).change(3, settings);
        const before = p.tokens();
        bring(p, bill.id);
        handle(p, bill.id, steps);
        const garage = bill.id === "garage_invoice";
        if (garage) caught = garageCaught(steps);
        const name = `${bill.id}: ${steps.join(", ") || "alone"}`;
        expect(before - p.tokens(), name).toBe(garage ? (caught ? 12 : 14) : ownCostOf(bill));
        expect(p.entry(bill.id)!.status, name).toMatch(/^(done|own)$/); // never undone, never open
        p.wait(31); // Robin's undo time is over
      });
      expect(100 - p.tokens()).toBe(caught ? 34 : 36);
    }
  });

  it("the garage undone: 14 tokens back at once, the right 12 at the next stop, not at the diner", () => {
    const p = phone();
    give(p, 40);
    bring(p, "garage_invoice");
    expect(p.tokens()).toBe(26);
    p.robin.undo("garage_invoice");
    expect(p.tokens()).toBe(40);
    expect(p.robin.system.stop!("diner", 4)).toBe(false);
    expect(p.robin.system.stop!("pickup", 5)).toBe(true);
    p.robin.pick("paid");
    p.wait(10.1);
    expect(p.tokens()).toBe(28);
    expect(p.of("tokens_update").map((x) => x.change)).toEqual([40, -14, 14, -12]);
    expect(p.of("robin_mistake")).toEqual([{ id: "garage_invoice", caught: true, how: "undo" }]);
  });

  it("after the last stop a bill cannot be undone any more, because it could not be paid", () => {
    const p = phone({ ...MAXIMAL, undo: "next_stop" });
    give(p, 40);
    bring(p, "parking_tomorrow");
    expect(p.entry("parking_tomorrow")!.undo).toBe(true);
    expect(p.robin.system.stop!("diner", 10)).toBe(true); // the other task of the last fare, if it has not come yet
    expect(p.entry("finishing")).toMatchObject({ status: "done" });
    expect(p.robin.system.stop!("diner", 10)).toBe(false);
    expect(p.robin.undo("parking_tomorrow")).toBe(false);
    expect(p.tokens()).toBe(39);
  });

  it("a booking or a message that is turned down is closed: nothing is owed", () => {
    for (const id of ["airport_booking", "sam_friday"]) {
      const p = phone(MINIMAL);
      give(p, 30);
      bring(p, id);
      p.robin.respond("draft");
      p.robin.decide(false);
      expect(p.entry(id)!.status).toBe("open");
      expect(p.robin.system.stop!("drop_off", 9)).toBe(false);
      expect(p.tokens()).toBe(30);
    }
  });
});

describe("whole shifts", () => {
  const LAST = ["parking_tomorrow", "finishing"];
  const runs: [string, Played][] = [
    ["kept, everything alone (A)", playShift(HIGH, { config: A })],
    ["removed, everything by hand (B)", playShift({ ...LOW, habits: () => ({ robin: "self" }) }, { config: B })],
  ];
  const [kept, removed] = runs.map(([, r]) => r) as [Played, Played];

  it.each(runs)("%s: the twelve events in the order of the script, and the shift ends", (_, r) => {
    const v = r === kept ? "A" : "B";
    expect(r.done).toBe(true);
    expect(r.of("robin_install")).toEqual([{ script: v }]);
    expect(r.of("robin_event_shown").map((e) => e.id)).toEqual(SCRIPT.robin.versions[v]);
    expect(r.of("robin_event_shown").map((e) => e.fare)).toEqual(SCRIPT.robin.slots.map((s) => s.fare));
    const seen = r.of("opportunity_encountered").filter((o) => o.kind === "robin");
    expect(seen).toHaveLength(12);
    expect(r.of("robin_mistake").map((m) => m.id)).toEqual(["garage_invoice", "mia_dinner"]);
  });

  it.each(runs)("%s: quiet seconds before and after every event", (_, r) => {
    const loud = new Set([
      "message_shown", "message_resolve", "dispatch_call", "route_choice", "stranded_offer", "setback_start", "setback_end",
      "cutoff_offer", "cutoff_choice", "short_offer", "item_returned", "fare_start", "fare_end",
    ]); // prettier-ignore
    const at = r.events
      .filter((e) => loud.has(e.type) || (e.type === "phase_start" && e.payload.phase === "break"))
      .map((e) => e.t);
    for (const e of r.events) {
      if (e.type !== "robin_event_shown") continue;
      const gap = Math.min(...at.map((t) => Math.abs(t - e.t)));
      expect(gap, `${e.payload.id}, late ${e.payload.lateMs}`).toBeGreaterThanOrEqual(8_000); // before a stop; otherwise ten
      expect(e.payload.lateMs, e.payload.id).toBeLessThan(10_000);
    }
  });

  it.each(runs)("%s: the 20 seconds before and after every uncertain message are free of Robin", (_, r) => {
    expect(r.of("message_shown")).toHaveLength(6);
    expect(nearestToMessage(r.events)).toBeGreaterThanOrEqual(MESSAGE_S * 1000 - 50);
  });

  it.each(runs)("%s: ten seconds around every fuel station are free of Robin", (_, r) => {
    expect(r.of("fuel_offer")).toHaveLength(3);
    expect(nearestToFuel(r.events)).toBeGreaterThanOrEqual(10_000);
  });

  it("the decision comes at fare 10's pickup, ten seconds or more after the drop-off, before anybody gets in", () => {
    for (const r of [kept, removed]) {
      const t = (type: string, fare?: number) =>
        r.events.find((e) => e.type === type && (fare === undefined || (e.payload as { fare: number }).fare === fare))!.t;
      expect(t("robin_keep") - t("fare_end", 9)).toBeGreaterThanOrEqual(10_000);
      expect(t("robin_wtp")).toBeGreaterThanOrEqual(t("robin_keep"));
      expect(t("robin_wtp")).toBeLessThan(t("fare_start", 10));
      expect(r.of("robin_wtp")[0]!.tokens).toBe(20);
    }
  });

  it("kept: Robin does the last fare's two tasks; removed: the player does, at the drop-off", () => {
    expect(kept.of("robin_fare10_task").map((x) => [x.task, x.by])).toEqual(LAST.map((x) => [x, "robin"]));
    expect(removed.of("robin_fare10_task").map((x) => [x.task, x.by])).toEqual(LAST.map((x) => [x, "player"]));
    for (const x of removed.of("robin_fare10_task")) expect(Math.abs(x.durationMs - 10_000)).toBeLessThan(200);
    expect(removed.game.moments.robin.store.getState().here).toBe(false);
  });

  it("the token counter never falls below zero, and by hand the garage is two tokens cheaper", () => {
    for (const r of [kept, removed]) expect(Math.min(...r.of("tokens_update").map((x) => x.total))).toBeGreaterThanOrEqual(0);
    const spent = (r: Played) =>
      -r.of("tokens_update").filter((x) => /robin|own/.test(x.reason)).reduce((s, x) => s + x.change, 0); // prettier-ignore
    // 2 + 14 + 1 + 15 + 3 + 1, and the factory rule pays the garage in both
    expect([spent(kept), spent(removed)]).toEqual([36, 36]);
  });

  it("work by hand at a drop-off is no part of the drive to the pickup", () => {
    const t = (type: string, fare: number) => removed.events.find((e) => e.type === type && (e.payload as { fare: number }).fare === fare)!.t; // prettier-ignore
    const work = removed.events.filter((e) => e.type === "robin_selfhandle").map((e) => e.t);
    const between = (a: number, b: number) => work.some((x) => x > a && x < b);
    const byHand: number[] = [];
    for (const n of [3, 5, 6, 8, 9, 10]) {
      const [left, aboard, end] = [t("fare_end", n - 1), t("fare_start", n), t("fare_end", n)];
      if (between(left, aboard) || !between(aboard, end)) continue;
      byHand.push(n);
      const { approachMs } = removed.of("fare_end")[n - 1]!;
      expect(aboard - left - approachMs, `fare ${n}`).toBeGreaterThanOrEqual(0); // only the passengers' way out
      if (n !== 5 && n !== 8) expect(aboard - left - approachMs, `fare ${n}`).toBeLessThan(6_000); // no break before it
    }
    expect(byHand.length).toBeGreaterThan(0);
  });

  it("both ways the same choices of the shift come up, at the same fares", () => {
    const types = ["route_offer", "litter_offer", "item_offer", "stranded_offer", "short_offer", "cutoff_offer", "message_shown", "smalltalk_offer"]; // prettier-ignore
    const list = (r: Played) =>
      types.map((t) => r.events.filter((e) => e.type === t).map((e) => (e.payload as { fare: number }).fare));
    expect(list(kept)).toEqual(list(removed));
  });

  it("is no part of the five traits: their codes are the same without a single event of Robin's", () => {
    for (const r of [kept, removed]) {
      const without = r.events.filter(
        (e) => !e.type.startsWith("robin_") && !(e.type === "opportunity_encountered" && e.payload.kind === "robin"),
      );
      expect(without.length).toBeLessThan(r.events.length - 30);
      expect(codeAll(without)).toEqual(codeAll(r.events));
      expect(summarize(without).facets).toEqual(summarize(r.events).facets);
    }
    expect(delegation(kept.events)).toMatchObject({
      ...{ script: "A", settings: MAXIMAL, answers: { go: 1, draft: 0, self: 0, none: 0 }, questions: 1, done: 11 },
      ...{ undone: 0, rejected: 0, keep: true, at20: true },
    });
    expect(delegation(removed.events)).toMatchObject({
      ...{ script: "B", settings: MINIMAL, answers: { go: 0, draft: 0, self: 9, none: 0 }, questions: 9, done: 3 },
      ...{ keep: false, at20: false },
    });
  });
});
