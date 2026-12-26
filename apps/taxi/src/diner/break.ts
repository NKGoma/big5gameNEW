import type { KnownNew, Side } from "@little-worlds/schema";
import {
  hashString,
  mulberry32,
  type ActivityTracker,
  type Logger,
  type OpportunityTracker,
  type TimerApi,
} from "@little-worlds/measurement";
import { createStore } from "zustand/vanilla";
import { DINER_DATA, NEWSPAPER, type Song } from "../data.ts";
import type { Counterbalance } from "../measurement/assign.ts";
import { FEEDBACK } from "./feedback.ts";
import { isOpen, press, startCells } from "./puzzles.ts";

/** One break at the diner (PRD §4.4): dish → jukebox → newspaper → puzzle box, always in this order. */
export type Screen = "meal" | "dish" | "eating" | "jukebox" | "paper" | "boxes" | "puzzle" | "opened" | "done";
export type SongKind = "conventional" | "complex";
export type PageKind = "light" | "ideas";
export type BoxKind = "simple" | "intricate";

export interface Two<T extends string> {
  left: T;
  right: T;
}
/** `open`: the option coded 1, on its seeded side. */
export const twoSides = <T extends string>(open: T, other: T, side: Side): Two<T> =>
  side === "left" ? { left: open, right: other } : { left: other, right: open };
export const sideOf = <T extends string>(two: Two<T>, x: T): Side => (two.left === x ? "left" : "right");

export interface BreakState {
  screen: Screen;
  dish: string | null;
  page: PageKind;
  /** The song or page just confirmed, during the short beat after it. */
  picked: string | null;
  box: BoxKind | null;
  /** The parts of the box in hand. */
  cells: number[];
}

export interface BreakDeps {
  n: number;
  seed: number;
  logger: Pick<Logger, "log">;
  opportunities: Pick<OpportunityTracker, "encounter">;
  activity: Pick<ActivityTracker, "watch">;
  now: () => number;
  timers: TimerApi;
  balance: Counterbalance;
  puzzleMaxMs: number;
  /** Development only (`?speed=`). */
  timeScale: number;
  sounds: { tick(): void; open(): void; jukebox(file: string | null): void };
}

export function createBreak(d: BreakDeps) {
  const { n, balance: b } = d;
  const data = {
    jukebox: DINER_DATA.jukebox.find((j) => j.break === n)! as { conventional: Song; complex: Song },
    paper: NEWSPAPER.breaks.find((p) => p.break === n)!,
    newDish: n === 1 ? null : DINER_DATA.otherDishByBreak[String(n) as "2" | "3" | "4"],
    boxes: n === 1 ? null : DINER_DATA.puzzleByBreak[String(n) as "2" | "3" | "4"]!,
  };
  const knownDish = DINER_DATA.firstDish;
  const dishes = data.newDish ? twoSides(data.newDish, knownDish, b.sides.dish[n - 2]!) : null;
  const songs = twoSides<SongKind>("complex", "conventional", b.sides.jukebox[n - 1]!);
  const pages = twoSides<PageKind>("ideas", "light", b.sides.paper[n - 1]!);
  const boxes = data.boxes ? twoSides<BoxKind>("intricate", "simple", b.sides.puzzle[n - 2]!) : null;
  const preset = b.jukeboxPreset[n - 1]!;
  const firstPage = b.paperFirst[n - 1]!;
  const dishHighlight: KnownNew | null = n === 1 ? null : b.dishHighlight[n - 2]!;

  const store = createStore<BreakState>()(() => ({
    screen: n === 1 ? "meal" : "dish",
    dish: n === 1 ? knownDish : null,
    page: firstPage,
    picked: null,
    box: null,
    cells: [],
  }));
  const set = store.setState;
  const get = store.getState;
  let shownAt = d.now();
  let pageAt = 0;
  let timer: unknown = null;
  let endHold: (() => void) | null = null;
  const latency = () => Math.round(d.now() - shownAt);
  const after = (ms: number, fn: () => void) => {
    timer = d.timers.setTimeout(() => {
      timer = null;
      fn();
    }, ms / d.timeScale);
  };
  const tracks = { conventional: data.jukebox.conventional.id, complex: data.jukebox.complex.id };

  function show(screen: Screen) {
    shownAt = d.now();
    set({ screen, picked: null });
    switch (screen) {
      case "dish":
        d.logger.log("dish_offer", {
          break: n,
          knownDish,
          newDish: data.newDish!,
          highlighted: dishHighlight!,
          newPosition: b.sides.dish[n - 2]!,
        });
        d.opportunities.encounter({
          opportunityId: `dish:${n}`,
          kind: "dish",
          context: { break: n, highlighted: dishHighlight! },
        });
        break;
      case "jukebox":
        d.logger.log("jukebox_offer", { break: n, tracks, preset, complexPosition: b.sides.jukebox[n - 1]! });
        d.opportunities.encounter({ opportunityId: `jukebox:${n}`, kind: "jukebox", context: { break: n, preset } });
        break;
      case "paper":
        pageAt = shownAt;
        d.opportunities.encounter({
          opportunityId: `newspaper:${n}`,
          kind: "newspaper",
          context: { break: n, firstOpened: firstPage },
        });
        break;
      case "boxes":
        d.opportunities.encounter({ opportunityId: `puzzle:${n}`, kind: "puzzle", context: { break: n } });
        break;
      default:
        break;
    }
  }

  function eat() {
    show("eating");
    endHold = d.activity.watch();
    after(FEEDBACK.eatMs, () => {
      endHold?.();
      endHold = null;
      show("jukebox");
    });
  }
  function leavePage() {
    d.logger.log("paper_view", { break: n, page: get().page, ms: Math.round(d.now() - pageAt) });
    pageAt = d.now();
  }
  function endPuzzle(end: "solved" | "opened_itself" | "put_down") {
    if (get().screen !== "puzzle") return;
    if (timer !== null) d.timers.clearTimeout(timer);
    timer = null;
    d.logger.log("puzzle_end", { break: n, solved: end === "solved", ms: latency(), end });
    if (end === "put_down") return show("done");
    d.sounds.open();
    show("opened");
    after(FEEDBACK.openedMs, () => show("done"));
  }

  return {
    n,
    store,
    data,
    dishes,
    songs,
    pages,
    boxes,
    preset,
    dishHighlight,
    /** The player sits down. */
    open() {
      if (n > 1) show("dish");
      else shownAt = d.now();
    },
    /** Break 1: the meal on the house, no choice. */
    eatMeal() {
      if (get().screen !== "meal") return;
      d.sounds.tick();
      eat();
    },
    chooseDish(dish: string) {
      if (get().screen !== "dish" || !dishes) return;
      d.logger.log("dish_choice", {
        break: n,
        knownDish,
        newDish: data.newDish!,
        highlighted: dishHighlight!,
        choice: dish === knownDish ? "known" : "new",
        position: dishes.left === dish ? "left" : "right",
        latencyMs: latency(),
      });
      d.sounds.tick();
      set({ dish });
      eat();
    },
    chooseSong(choice: SongKind) {
      if (get().screen !== "jukebox" || get().picked) return;
      d.logger.log("jukebox_choice", {
        break: n,
        tracks,
        preset,
        choice,
        changed: choice !== preset,
        position: sideOf(songs, choice),
        latencyMs: latency(),
      });
      d.sounds.tick();
      d.sounds.jukebox(data.jukebox[choice].file);
      set({ picked: choice });
      after(FEEDBACK.settleMs, () => show("paper"));
    },
    turnPage(page: PageKind) {
      if (get().screen !== "paper" || get().picked || get().page === page) return;
      leavePage();
      set({ page });
    },
    choosePage(choice: PageKind) {
      if (get().screen !== "paper" || get().picked) return;
      leavePage();
      d.logger.log("paper_choice", {
        break: n,
        firstOpened: firstPage,
        lastViewed: get().page,
        choice,
        position: sideOf(pages, choice),
        latencyMs: latency(),
      });
      d.sounds.tick();
      set({ picked: choice });
      after(FEEDBACK.settleMs, () => show(n === 1 ? "done" : "boxes"));
    },
    chooseBox(choice: BoxKind) {
      if (get().screen !== "boxes" || !boxes) return;
      d.logger.log("puzzle_choice", {
        break: n,
        puzzle: data.boxes!.type,
        choice,
        position: sideOf(boxes, choice),
        latencyMs: latency(),
      });
      d.sounds.tick();
      const rnd = mulberry32(hashString(`taxi-puzzle:${n}:${choice}:${d.seed}`));
      set({ box: choice, cells: startCells(data.boxes!.type, data.boxes![choice], rnd) });
      show("puzzle");
      after(d.puzzleMaxMs, () => endPuzzle("opened_itself"));
    },
    press(i: number) {
      const { screen, box } = get();
      if (screen !== "puzzle" || !box) return;
      const { type } = data.boxes!;
      const cells = press(type, data.boxes![box], get().cells, i);
      set({ cells });
      d.sounds.tick();
      if (isOpen(type, data.boxes![box], cells)) endPuzzle("solved");
    },
    putDown: () => endPuzzle("put_down"),
    /** Back to the cab: the jukebox stays behind. */
    close() {
      if (timer !== null) d.timers.clearTimeout(timer);
      timer = null;
      endHold?.();
      endHold = null;
      d.sounds.jukebox(null);
    },
  };
}
export type DinerBreak = ReturnType<typeof createBreak>;
