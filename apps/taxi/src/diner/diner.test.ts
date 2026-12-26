import { mulberry32 } from "@little-worlds/measurement";
import { RADIO_STATIONS } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { startedSession } from "../../test/fixtures.ts";
import { DINER_DATA, NEWSPAPER } from "../data.ts";
import { counterbalance } from "../measurement/assign.ts";
import { createBreak, type Screen } from "./break.ts";
import { FEEDBACK } from "./feedback.ts";
import { isOpen, press, solution, startCells } from "./puzzles.ts";

function sitDown(n: number, puzzleMaxMs = 45_000) {
  const { session, time, events } = startedSession();
  const sounds: string[] = [];
  const b = createBreak({
    n,
    seed: session.seed,
    logger: session.logger,
    opportunities: session.opportunities,
    activity: session.activity,
    now: () => session.now(),
    timers: session.clockTimers,
    balance: counterbalance(session.seed),
    puzzleMaxMs,
    timeScale: 1,
    sounds: {
      tick: () => sounds.push("tick"),
      open: () => sounds.push("open"),
      jukebox: (f) => sounds.push(f ? "song" : "quiet"),
    },
  });
  b.open();
  const screen = () => b.store.getState().screen;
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
  return { b, time, events: (type: string) => events().filter((e) => e.type === type), all: events, sounds, screen, wait };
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
    expect(a.end).toBe("done");
    expect(a.path[0]).toEqual(["eating", FEEDBACK.eatMs]);
  });

  it("gives everyone the same first meal, without a choice", () => {
    const { t } = wholeBreak(1, true);
    expect(t.events("dish_offer")).toHaveLength(0);
    expect(t.events("dish_choice")).toHaveLength(0);
    expect(t.events("puzzle_choice")).toHaveLength(0);
  });

  it("logs every offer and choice with its position, preset or highlight and latency", () => {
    const t = sitDown(2);
    const bal = counterbalance(startedSession().session.seed);
    t.time.advance(1500);
    t.b.chooseDish("berry_pancakes");
    expect(t.events("dish_choice")[0]!.payload).toEqual({
      break: 2,
      knownDish: "eggs_on_toast",
      newDish: "berry_pancakes",
      highlighted: bal.dishHighlight[0],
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
        .map((e) => e.payload),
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

  it.each(["simple", "intricate"] as const)("the %s box opens by itself after 45 s", (box) => {
    const t = sitDown(3);
    t.b.chooseDish("eggs_on_toast");
    t.wait();
    t.b.chooseSong("complex");
    t.wait();
    t.b.choosePage("light");
    t.wait();
    t.b.chooseBox(box);
    expect(t.wait()).toBe(45_000);
    expect(t.screen()).toBe("opened");
    expect(t.events("puzzle_end")[0]!.payload).toEqual({ break: 3, solved: false, ms: 45_000, end: "opened_itself" });
  });

  it("can be solved or put down at any time", () => {
    for (const how of ["solve", "putDown"] as const) {
      const t = sitDown(4);
      t.b.chooseDish("cheese_omelet");
      t.wait();
      t.b.chooseSong("complex");
      t.wait();
      t.b.choosePage("ideas");
      t.wait();
      t.b.chooseBox("intricate");
      if (how === "solve") {
        const { type, intricate } = t.b.data.boxes!;
        for (const i of solution(type, intricate, t.b.store.getState().cells)) t.b.press(i);
      } else t.b.putDown();
      expect(t.events("puzzle_end")[0]!.payload).toMatchObject({
        solved: how === "solve",
        end: how === "solve" ? "solved" : "put_down",
      });
      expect(t.screen()).toBe(how === "solve" ? "opened" : "done");
      t.time.advance(70_000);
      expect(t.events("puzzle_end")).toHaveLength(1);
    }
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
