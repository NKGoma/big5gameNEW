import { mulberry32 } from "@little-worlds/measurement";
import { RADIO_STATIONS } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { MINIMAL } from "../shift/testing.ts";
import { startedSession, testConfig } from "../../test/fixtures.ts";
import { DINER_DATA, NEWSPAPER } from "../data.ts";
import { counterbalance } from "../measurement/assign.ts";
import { breakScript } from "../script/script.ts";
import { createBreak, type Screen } from "./break.ts";
import { FEEDBACK } from "./feedback.ts";
import { createLogbook } from "./logbook.ts";
import { isOpen, press, solution, startCells } from "./puzzles.ts";

/** A break from its first screen; `from`: skips what comes before it. */
function sitDown(n: number, from: Screen = n === 1 ? "meal" : "dish") {
  const { session, time, events } = startedSession();
  const sounds: string[] = [];
  const vouchers: string[] = [];
  const robin: unknown[][] = [];
  const asked = (what: string) => (...x: unknown[]) => void robin.push([what, ...x]); // prettier-ignore
  let ended = 0;
  let written = -1;
  const b = createBreak({
    n,
    seed: session.seed,
    logger: session.logger,
    opportunities: session.opportunities,
    activity: session.activity,
    items: breakScript(n).items,
    now: () => session.now(),
    timers: session.clockTimers,
    balance: counterbalance(session.seed),
    config: testConfig(),
    robin: {
      install: asked("install"),
      shown: asked("shown"),
      confirm: asked("confirm"),
      opened: asked("opened"),
      change: asked("change"),
    },
    sounds: {
      tick: () => sounds.push("tick"),
      open: () => sounds.push("open"),
      jukebox: (f) => sounds.push(f ? "song" : "quiet"),
    },
    onVoucher: (v) => vouchers.push(v),
    onEnd: (fields) => {
      ended++;
      written = fields;
    },
  });
  b.open();
  const screen = () => b.store.getState().screen;
  if (screen() === "robin_settings" && from !== "robin_settings") b.settingsDone();
  sounds.length = 0;
  if (from !== "seat" && from !== "robin_settings") {
    b.chooseSeat("booth");
    if (screen() === "voucher" && from !== "voucher") {
      b.answerVoucher("keep");
      time.advance(FEEDBACK.replyMs);
    }
    sounds.length = 0;
  }
  /** Milliseconds until the screen changes by itself. */
  const wait = () => {
    const from = screen();
    let ms = 0;
    while (screen() === from && ms < 100_000) {
      time.advance(100);
      ms += 100;
    }
    return ms;
  };
  return {
    b,
    time,
    events: (type: string) => events().filter((e) => e.type === type),
    all: events,
    sounds,
    robin,
    screen,
    wait,
    vouchers,
    ended: () => ended,
    fields: () => written,
  };
}

/** Time goes by until dispatch calls; Robin's setup, which waits for the player, is filled in at once. */
function toEnd(t: ReturnType<typeof sitDown>) {
  for (let ms = 0; t.ended() === 0; ms += 100) {
    if (ms > 600_000) throw new Error(`the break does not end: ${t.screen()}`);
    if (t.screen() === "robin_setup") t.b.setUp(MINIMAL);
    t.time.advance(100);
  }
}

/** A whole break with the option coded 1 everywhere (`open`) or the other. */
function wholeBreak(n: number, open: boolean) {
  const t = sitDown(n);
  const path: [Screen, number][] = [];
  const step = () => path.push([t.screen(), t.wait()]);
  if (n === 1) t.b.eatMeal();
  else t.b.chooseDish(open ? t.b.data.newDish! : DINER_DATA.firstDish);
  step();
  t.b.chooseSong(open ? "complex" : "conventional");
  step();
  t.b.choosePage(open ? "ideas" : "light");
  step();
  path.push([t.screen(), 0]);
  t.b.putPaperDown();
  if (n > 1) {
    t.b.chooseBox(open ? "intricate" : "simple");
    step();
    step();
  }
  return { path, sounds: t.sounds, end: t.screen(), t };
}

describe("a break at the diner", () => {
  it.each([1, 2, 3, 4])("break %i: both options get the same screens, sounds and waiting times", (n) => {
    const a = wholeBreak(n, true);
    const b = wholeBreak(n, false);
    expect(a.path).toEqual(b.path);
    expect(a.sounds).toEqual(b.sounds);
    expect(a.end).toBe(n === 1 ? "robin_install" : n === 2 ? "robin_setup" : "closing");
    expect(a.path[0]).toEqual(["eating", FEEDBACK.eatMs]);
  });

  it("gives everyone the same first meal, without a choice", () => {
    const { t } = wholeBreak(1, true);
    expect(t.events("dish_offer")).toHaveLength(0);
    expect(t.events("dish_choice")).toHaveLength(0);
    expect(t.events("puzzle_choice")).toHaveLength(0);
  });

  it("logs every offer and choice with its position, preset and latency", () => {
    const t = sitDown(2);
    const bal = counterbalance(startedSession().session.seed);
    t.time.advance(1500);
    t.b.chooseDish("cactus_pancakes");
    expect(t.events("dish_choice")[0]!.payload).toEqual({
      break: 2,
      knownDish: "eggs_on_toast",
      newDish: "cactus_pancakes",
      choice: "new",
      position: bal.sides.dish[0],
      latencyMs: 1500,
    });
    t.wait();
    t.time.advance(700);
    t.b.chooseSong("complex");
    t.b.chooseSong("conventional"); // too late
    expect(t.events("jukebox_choice")).toHaveLength(1);
    expect(t.events("jukebox_choice")[0]!.payload).toMatchObject({
      tracks: { conventional: "jb_pop_2", complex: "jb_classical_1" },
      preset: bal.jukeboxPreset[1],
      changed: bal.jukeboxPreset[1] !== "complex",
      position: bal.sides.jukebox[1],
      latencyMs: 700,
    });
    t.wait();
    expect(
      t
        .all()
        .filter((e) => e.type === "opportunity_encountered")
        .map((e) => e.payload)
        .filter((p) => !["seat", "voucher"].includes(p.kind)),
    ).toMatchObject([{ kind: "dish" }, { kind: "jukebox" }, { kind: "newspaper" }]);
  });

  it("times each newspaper page and keeps the last one read apart from the one chosen", () => {
    const t = sitDown(1);
    t.b.eatMeal();
    t.wait();
    t.b.chooseSong("conventional");
    t.wait();
    const first = t.b.store.getState().page;
    const second = first === "light" ? "ideas" : "light";
    t.time.advance(3000);
    t.b.turnPage(first); // already open
    t.b.turnPage(second);
    t.time.advance(5000);
    t.b.choosePage(first);
    expect(t.events("paper_view").map((e) => e.payload)).toEqual([
      { break: 1, page: first, ms: 3000 },
      { break: 1, page: second, ms: 5000 },
    ]);
    expect(t.events("paper_choice")[0]!.payload).toMatchObject({
      firstOpened: first,
      lastViewed: second,
      choice: first,
      latencyMs: 8000,
    });
  });

  it.each(["simple", "intricate"] as const)("the %s box opens by itself after 30 s", (box) => {
    const t = sitDown(3);
    t.b.chooseDish("eggs_on_toast");
    t.wait();
    t.b.chooseSong("complex");
    t.wait();
    t.b.choosePage("light");
    t.wait();
    t.b.putPaperDown();
    t.b.chooseBox(box);
    expect(t.wait()).toBe(30_000);
    expect(t.screen()).toBe("opened");
    expect(t.events("puzzle_end")[0]!.payload).toEqual({ break: 3, solved: false, ms: 30_000, end: "opened_itself" });
  });

  it("can be solved or put down at any time", () => {
    for (const how of ["solve", "putDown"] as const) {
      const t = sitDown(4);
      t.b.chooseDish("seaweed_waffle");
      t.wait();
      t.b.chooseSong("complex");
      t.wait();
      t.b.choosePage("ideas");
      t.wait();
      t.b.putPaperDown();
      t.b.chooseBox("intricate");
      if (how === "solve") {
        const { type, intricate } = t.b.data.boxes!;
        for (const i of solution(type, intricate, t.b.store.getState().cells)) t.b.press(i);
      } else t.b.putDown();
      expect(t.events("puzzle_end")[0]!.payload).toMatchObject({
        solved: how === "solve",
        end: how === "solve" ? "solved" : "put_down",
      });
      expect(t.screen()).toBe(how === "solve" ? "opened" : "closing");
      t.time.advance(70_000);
      expect(t.events("puzzle_end")).toHaveLength(1);
    }
  });
});

describe("the frame of a break (v2 PRD §10, v3 PRD §2)", () => {
  const { breakMs: BREAK_MS, logbookWindowMs: WINDOW_MS } = testConfig();
  const choose = (t: ReturnType<typeof sitDown>, thinkMs: number) => {
    for (let i = 0; i < 14 && !["closing", "left"].includes(t.screen()); i++) {
      t.time.advance(thinkMs);
      const s = t.screen();
      if (s === "robin_install") t.b.installed();
      else if (s === "robin_setup") t.b.setUp(MINIMAL);
      else if (s === "seat") t.b.chooseSeat("counter");
      else if (s === "voucher") t.b.answerVoucher("give");
      else if (s === "meal") t.b.eatMeal();
      else if (s === "dish") t.b.chooseDish("eggs_on_toast");
      else if (s === "jukebox") t.b.chooseSong("complex");
      else if (s === "paper") t.b.choosePage("ideas");
      else if (s === "reading") t.b.putPaperDown();
      else if (s === "boxes") t.b.chooseBox("intricate");
      if (["reply", "eating", "puzzle"].includes(t.screen()) || t.b.store.getState().picked) t.wait();
      if (t.screen() === "opened") t.wait();
    }
  };
  it.each([
    [1, 500, true],
    [2, 500, true],
    [2, 4000, true],
    [2, 9000, true],
    [4, 9000, false],
    [4, 14_000, false], // so slow that the box is not reached
    [3, 60_000, false],
  ])("break %i keeps its last part and is over right after it, thinking %i ms each time", (n, ms, early) => {
    const t = sitDown(n, "seat");
    choose(t, ms);
    const left = t.screen() === "closing"; // done with everything: nothing to wait for before the last part
    toEnd(t);
    expect(t.ended()).toBe(1);
    const end = t.events("break_end")[0]!.payload as { durationMs: number };
    if (early) {
      expect(left).toBe(true);
      expect(end.durationMs).toBeLessThan(BREAK_MS[n - 1]!);
    } else expect(end.durationMs).toBe(BREAK_MS[n - 1]);
    const at = t.events("opportunity_encountered").find((e) => (e.payload as { kind: string }).kind === "logbook")!.t;
    expect(t.events("break_end")[0]!.t - at).toBe(WINDOW_MS[n - 1]);
    const w = t.events("logbook_window")[0]!.payload as { windowMs: number; compressedMs: number };
    expect(w.windowMs).toBe(WINDOW_MS[n - 1]);
    if (ms <= 4000) expect(w.compressedMs).toBe(0);
    if (n === 4 && ms === 9000) expect(w.compressedMs).toBeGreaterThan(0);
    t.time.advance(60_000);
    expect(t.ended()).toBe(1);
  });

  it.each([1, 2, 3, 4])("a slow player, 12 s per step, still reaches the newspaper and picks a page in break %i", (n) => {
    const t = sitDown(n, "seat");
    choose(t, 12_000);
    toEnd(t);
    const met = t.events("opportunity_encountered").map((e) => (e.payload as { kind: string }).kind);
    expect(met).toContain("newspaper");
    expect(t.events("paper_choice")).toHaveLength(1);
    expect(t.events("logbook_window")[0]!.payload).toMatchObject({ windowMs: WINDOW_MS[n - 1] });
  });

  it("the paper stays open until the player puts it down, and at most until the time for it is over", () => {
    const read = (ms: number) => {
      const t = sitDown(1);
      for (const f of [() => t.b.eatMeal(), () => t.b.chooseSong("complex"), () => t.b.choosePage("ideas")]) {
        f();
        t.wait();
      }
      expect(t.screen()).toBe("reading");
      expect(t.b.store.getState().read).toBe("ideas");
      t.time.advance(ms);
      t.b.putPaperDown();
      t.b.putPaperDown(); // too late
      expect(t.screen()).toBe("robin_install");
      return t.events("paper_read").map((e) => e.payload as { page: string; ms: number; end: string });
    };
    expect(read(8000)).toEqual([{ break: 1, page: "ideas", ms: 8000, end: "put_down" }]);
    const [slow, ...more] = read(54_000);
    expect(more).toEqual([]);
    expect(slow).toMatchObject({ page: "ideas", end: "time" });
    expect(slow!.ms).toBeLessThan(60_000);
  });

  it("the clock on the wall only goes forward and is round when the break is over", () => {
    for (const think of [500, 9000]) {
      const t = sitDown(4, "seat");
      let was = 0;
      const look = () => {
        expect(t.b.passed()).toBeGreaterThanOrEqual(was);
        was = t.b.passed();
      };
      choose(t, think);
      look();
      while (t.ended() === 0) {
        t.time.advance(1000);
        look();
      }
      expect(was).toBe(1);
    }
  });

  it("break 1: everybody gets Robin before the logbook, also who is slow (v3 PRD §3)", () => {
    for (const ms of [500, 12_000, 60_000]) {
      const t = sitDown(1, "seat");
      choose(t, ms);
      toEnd(t);
      expect(t.robin, `${ms}`).toEqual([["install"]]);
      expect((t.events("break_end")[0]!.payload as { durationMs: number }).durationMs).toBeLessThanOrEqual(BREAK_MS[0]!);
    }
  });

  it("break 2: the setup waits for the player, however long that takes, and the logbook window is whole after it", () => {
    const t = sitDown(2, "seat");
    t.time.advance(69_900);
    expect(t.screen()).toBe("seat");
    t.time.advance(200); // 40 s before the window it is Robin's turn, whatever has not been reached
    expect(t.screen()).toBe("robin_setup");
    expect(t.robin).toEqual([["shown", 2]]);
    t.time.advance(90_000); // long after the break should have ended
    expect(t.screen()).toBe("robin_setup");
    t.b.setUp(MINIMAL);
    expect(t.robin.at(-1)).toEqual(["confirm", MINIMAL]);
    expect(t.screen()).toBe("closing");
    t.time.advance(WINDOW_MS[1]! - 100);
    expect(t.ended()).toBe(0);
    t.time.advance(200);
    expect(t.ended()).toBe(1);
    expect(t.events("logbook_window")[0]!.payload).toMatchObject({ windowMs: WINDOW_MS[1] });
  });

  it("break 3: a look at the settings comes on top of the break, 20 s at most, and what is set then holds", () => {
    const quick = sitDown(3, "robin_settings");
    quick.time.advance(3000);
    quick.b.settingsDone();
    expect(quick.screen()).toBe("seat");
    expect(quick.robin).toEqual([]);
    const slow = sitDown(3, "robin_settings");
    slow.b.openSettings();
    const to = { ...MINIMAL, payments: "any" } as const;
    slow.b.setSettings(to);
    slow.time.advance(19_900);
    expect(slow.screen()).toBe("robin_settings");
    slow.time.advance(200);
    expect(slow.screen()).toBe("seat");
    expect(slow.robin).toEqual([
      ["opened", 3],
      ["change", 3, to],
    ]);
    for (const t of [quick, slow]) {
      toEnd(t);
      expect(t.events("break_end")[0]!.payload).toMatchObject({ durationMs: BREAK_MS[2] });
    }
  });

  it("the logbook now: a page takes about 10 s, and the pinball machine stays closed for this break", () => {
    const t = sitDown(1, "seat");
    t.time.advance(60_000);
    expect(t.screen()).toBe("closing");
    t.time.advance(1000);
    t.b.write(); // first the answer
    expect(t.b.store.getState()).toMatchObject({ pastime: null, writing: false });
    t.b.planLogbook("now");
    t.b.planLogbook("later"); // too late
    expect(t.events("logbook_choice").map((e) => e.payload)).toEqual([
      { break: 1, choice: "now", position: t.b.plans.left === "now" ? "left" : "right", latencyMs: 1000 },
    ]);
    for (let i = 0; i < 5; i++) {
      t.b.write();
      t.b.write(); // already writing
      t.time.advance(FEEDBACK.writeMs);
    }
    expect(t.events("logbook_entry").map((e) => e.payload)).toEqual([
      { break: 1, when: "break", fields: 3, ms: 3 * FEEDBACK.writeMs },
    ]);
    toEnd(t);
    expect(t.events("logbook_window")[0]!.payload).toMatchObject({
      break: 1,
      choice: "now",
      logbookDone: true,
      fieldsConfirmed: 3,
      logbookMs: 29_000,
      pinballMs: 0,
    });
    expect(t.fields()).toBe(3);
  });

  it("the logbook later: pinball straight away and no page in the break; no answer, no choice", () => {
    const t = sitDown(1, "seat");
    t.time.advance(60_000);
    t.b.planLogbook("later");
    t.b.write();
    expect(t.b.store.getState()).toMatchObject({ pastime: "pinball", writing: false });
    toEnd(t);
    expect(t.events("logbook_window")[0]!.payload).toMatchObject({
      choice: "later",
      logbookDone: false,
      logbookMs: 0,
      pinballMs: 30_000,
    });
    expect(t.fields()).toBe(0);

    const quiet = sitDown(2, "seat");
    toEnd(quiet);
    expect(quiet.events("logbook_choice")).toHaveLength(0);
    expect(quiet.events("logbook_window")[0]!.payload).toMatchObject({ choice: null, fieldsConfirmed: 0 });
    expect(quiet.events("opportunity_encountered").at(-1)!.payload).toMatchObject({ kind: "logbook" });
  });

  it("at the end of the shift the open pages are filled in one by one, about 10 s each", () => {
    const { session, time, events } = startedSession();
    let done = 0;
    const page = ["Cab", "Fares", "Tokens"].map((label) => ({ label, value: "1" }));
    const book = createLogbook({
      entries: [
        { break: 1, page, fields: 0 },
        { break: 3, page, fields: 2 },
      ],
      logger: session.logger,
      now: () => session.now(),
      timers: session.clockTimers,
      timeScale: 1,
      tick() {},
      onDone: () => done++,
    });
    let s = 0;
    while (done === 0 && s < 100) {
      book.write();
      time.advance(100);
      s += 0.1;
    }
    expect(s).toBeGreaterThan(13);
    expect(s).toBeLessThan(15);
    expect(
      events()
        .filter((e) => e.type === "logbook_entry")
        .map((e) => e.payload),
    ).toMatchObject([
      { break: 1, when: "shift_end", fields: 3 },
      { break: 3, when: "shift_end", fields: 1 },
    ]);
    book.write();
    time.advance(20_000);
    expect(done).toBe(1);
  });

  it("logs clicks and page turns while the newspaper lies open, and nothing after the choice", () => {
    const t = sitDown(1);
    t.b.eatMeal();
    t.wait();
    t.b.clickPaper("text", "light", "pointer"); // not open yet
    t.b.chooseSong("conventional");
    t.wait();
    const { page } = t.b.store.getState();
    const other = page === "light" ? "ideas" : "light";
    t.time.advance(1000);
    t.b.clickPaper("text", page, "pointer");
    t.b.turnPage(other);
    t.time.advance(500);
    t.b.choosePage(other);
    t.b.clickPaper("elsewhere", null, "pointer");
    expect(t.events("paper_click").map((e) => e.payload)).toEqual([
      { break: 1, target: "text", page, source: "pointer", tMs: 1000 },
    ]);
    expect(t.events("paper_switch").map((e) => e.payload)).toEqual([{ break: 1, from: page, to: other, tMs: 1000 }]);
  });

  it("the voucher's two answers take the same time and lead to the same dish", () => {
    const after = (v: "give" | "keep") => {
      const t = sitDown(3, "voucher");
      t.time.advance(1200);
      t.b.answerVoucher(v);
      return [t.wait(), t.screen(), t.vouchers.length, t.events("voucher_choice")[0]!.payload] as const;
    };
    const [a, b] = [after("give"), after("keep")];
    expect(a.slice(0, 3)).toEqual(b.slice(0, 3));
    expect(a[3]).toMatchObject({ choice: "give", tokensForgone: 10, latencyMs: 1200 });
    expect(b[3]).toMatchObject({ choice: "keep", tokensForgone: 0 });
  });
});

describe("the diner's data", () => {
  it("offers each other dish once and never the first one", () => {
    const others = Object.values(DINER_DATA.otherDishByBreak);
    expect(new Set(others).size).toBe(3);
    expect(others).not.toContain(DINER_DATA.firstDish);
  });
  it("pairs a pop song with a jazz, classical or folk one in every break", () => {
    for (const j of DINER_DATA.jukebox) {
      expect(j.conventional.genre).toBe("pop");
      expect(["jazz", "classical", "folk"]).toContain(j.complex.genre);
      expect(RADIO_STATIONS).toContain(j.complex.genre);
    }
  });
  it("prints pages of 60 ± 6 words, a pair never more than 6 words apart", () => {
    const words = (s: string) => s.split(/\s+/).length;
    for (const b of NEWSPAPER.breaks) {
      for (const p of [b.light, b.ideas]) {
        expect(words(p.text)).toBeGreaterThanOrEqual(54);
        expect(words(p.text)).toBeLessThanOrEqual(66);
      }
      expect(Math.abs(words(b.light.text) - words(b.ideas.text))).toBeLessThanOrEqual(6);
    }
  });
  it("has a different kind of box at each break, and every box can be opened in time, whatever the seed", () => {
    const kinds = Object.values(DINER_DATA.puzzleByBreak);
    expect(new Set(kinds.map((k) => k.type)).size).toBe(3);
    for (const { type, simple, intricate } of kinds) {
      const presses = [simple, intricate].map((spec) => {
        let most = 0;
        for (let seed = 0; seed < 60; seed++) {
          const start = startCells(type, spec, mulberry32(seed));
          expect(start).toEqual(startCells(type, spec, mulberry32(seed)));
          expect(isOpen(type, spec, start)).toBe(false);
          const way = solution(type, spec, start);
          most = Math.max(most, way.length);
          expect(
            isOpen(
              type,
              spec,
              way.reduce((c, i) => press(type, spec, c, i), start),
            ),
          ).toBe(true);
        }
        return most;
      });
      expect(presses[1]).toBeGreaterThan(presses[0]!);
      expect(presses[1]).toBeLessThanOrEqual(20); // a press every two seconds
    }
  });
});
