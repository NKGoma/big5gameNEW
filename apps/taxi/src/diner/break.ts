import type { BreakItem, PayloadFor, RobinSettings, Side, TaxiConfig } from "@little-worlds/schema";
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
import { LOGBOOK_FIELDS } from "./logbook.ts";
import { isOpen, press, startCells } from "./puzzles.ts";

/**
 * One break at the diner (v2 PRD §10, v3 PRD §2). The script says what lies on the counter, one thing at
 * a time: seat, [voucher], dish, jukebox, newspaper, [puzzle box]. As soon as they are done, the last part
 * begins, and it always has its full `logbookWindowMs`: fill in the logbook now, or play pinball now and fill
 * it in at the end of the shift. So a break is as long as the player takes, and `breakMs` at most: whoever is
 * slow gets a shorter puzzle first, and whatever is not reached by then is left out.
 *
 * Robin (v3 PRD §2–§4) is on nobody's list of choices: installed in break 1 and set up in break 2 before the
 * window, by everyone. The setup waits for the player, so the window may begin later there. Break 3 starts
 * with a look at the settings, on top of the break's own time.
 */
export type Screen =
  | "seat"
  | "voucher"
  | "reply"
  | "meal"
  | "dish"
  | "eating"
  | "jukebox"
  | "paper"
  | "reading"
  | "boxes"
  | "puzzle"
  | "opened"
  | "robin_install"
  | "robin_setup"
  | "robin_settings"
  | "closing"
  | "left";
export type SongKind = "conventional" | "complex";
export type PageKind = "light" | "ideas";
export type BoxKind = "simple" | "intricate";
export type Seat = "counter" | "booth";
export type VoucherReply = "give" | "keep";
export type Pastime = "logbook" | "pinball";
/** When the logbook page of this break is filled in. */
export type LogbookPlan = "now" | "later";
export type PaperTarget = PayloadFor<"paper_click">["target"];

export interface Two<T extends string> {
  left: T;
  right: T;
}
/** `open`: the option coded 1, on its seeded side. */
export const twoSides = <T extends string>(open: T, other: T, side: Side): Two<T> =>
  side === "left" ? { left: open, right: other } : { left: other, right: open };
/** The same two as cards. */
export const twoOptions = <T extends string, O>(two: Two<T>, card: (id: T) => O) => ({
  left: card(two.left),
  right: card(two.right),
});
export const sideOf = <T extends string>(two: Two<T>, x: T): Side => (two.left === x ? "left" : "right");

export interface BreakState {
  screen: Screen;
  seat: Seat | null;
  dish: string | null;
  page: PageKind;
  /** The newspaper page picked in this break. */
  read: PageKind | null;
  /** The song or page just confirmed, during the short beat after it. */
  picked: string | null;
  box: BoxKind | null;
  /** The parts of the box in hand. */
  cells: number[];
  voucher: VoucherReply | null;
  /** In the last window: the answer, what the player has in hand, the fields written, the field being written. */
  plan: LogbookPlan | null;
  pastime: Pastime | null;
  fields: number;
  writing: boolean;
  /** Break 3: the settings are open. */
  settingsOpen: boolean;
}

/** What a break asks of Robin (src/robin/robin.ts). */
export interface BreakRobin {
  install(): void;
  shown(n: number): void;
  confirm(settings: RobinSettings): void;
  opened(n: number): void;
  change(n: number, after: RobinSettings): void;
}

export interface BreakDeps {
  n: number;
  items: readonly BreakItem[];
  seed: number;
  logger: Pick<Logger, "log">;
  opportunities: Pick<OpportunityTracker, "encounter">;
  activity: Pick<ActivityTracker, "watch">;
  /** The game's own time and timers: they stand still in a pause. */
  now: () => number;
  timers: TimerApi;
  balance: Counterbalance;
  config: Pick<TaxiConfig, "breakMs" | "logbookWindowMs" | "puzzleMaxMs" | "robin" | "timeScale" | "voucherTokens">;
  sounds: { tick(): void; open(): void; jukebox(file: string | null): void };
  robin: BreakRobin;
  onVoucher(reply: VoucherReply): void;
  /** Dispatch calls: back on the road. `fields`: how much of the logbook page is filled in. */
  onEnd(fields: number): void;
}

const FIRST_SCREEN: Record<BreakItem, Screen> = {
  seat: "seat",
  voucher: "voucher",
  meal: "meal",
  dish: "dish",
  jukebox: "jukebox",
  newspaper: "paper",
  puzzle: "boxes",
  robin_install: "robin_install",
  robin_setup: "robin_setup",
  robin_settings: "robin_settings",
  closing: "closing",
};

export function createBreak(d: BreakDeps) {
  const { n, balance: b } = d;
  const k = String(n) as "2" | "3" | "4";
  const hasDish = d.items.includes("dish");
  const hasBox = d.items.includes("puzzle");
  const data = {
    jukebox: DINER_DATA.jukebox.find((j) => j.break === n)! as { conventional: Song; complex: Song },
    paper: NEWSPAPER.breaks.find((p) => p.break === n)!,
    newDish: hasDish ? DINER_DATA.otherDishByBreak[k] : null,
    boxes: hasBox ? DINER_DATA.puzzleByBreak[k]! : null,
  };
  const knownDish = DINER_DATA.firstDish;
  const seats = twoSides<Seat>("counter", "booth", b.sides.seat[n - 1]!);
  const vouchers = twoSides<VoucherReply>("give", "keep", b.sides.voucher);
  const dishes = data.newDish ? twoSides(data.newDish, knownDish, b.sides.dish[n - 2]!) : null;
  const songs = twoSides<SongKind>("complex", "conventional", b.sides.jukebox[n - 1]!);
  const pages = twoSides<PageKind>("ideas", "light", b.sides.paper[n - 1]!);
  const boxes = data.boxes ? twoSides<BoxKind>("intricate", "simple", b.sides.puzzle[n - 2]!) : null;
  const plans = twoSides<LogbookPlan>("now", "later", b.sides.logbook[n - 1]!);
  const preset = b.jukeboxPreset[n - 1]!;
  const firstPage = b.paperFirst[n - 1]!;

  const store = createStore<BreakState>()(() => ({
    screen: "seat",
    seat: null,
    dish: null,
    page: firstPage,
    read: null,
    picked: null,
    box: null,
    cells: [],
    voucher: null,
    plan: null,
    pastime: null,
    fields: 0,
    writing: false,
    settingsOpen: false,
  }));
  const set = store.setState;
  const get = store.getState;
  const real = (ms: number) => ms / d.config.timeScale;
  const breakMs = d.config.breakMs[n - 1]!;
  const windowMs = d.config.logbookWindowMs[n - 1]!;
  /** Robin's part starts this long before the window at the latest. */
  const reserveMs = d.items.includes("robin_setup")
    ? d.config.robin.setupReserveMs
    : d.items.includes("robin_install")
      ? d.config.robin.installReserveMs
      : 0;
  let draft: RobinSettings | null = null; // break 3: what is set on the open screen
  let index = -1;
  let openedAt: number | null = null;
  let windowAt: number | null = null;
  let shownAt = 0;
  let pageAt = 0;
  let puzzleMs = 0; // what the box in hand may take at most
  let compressed = 0; // by how much that is less than usual
  let timer: unknown = null;
  let pen: unknown = null;
  const clocks: unknown[] = []; // the window and the end
  let endHold: (() => void) | null = null;
  let since = 0; // since when the pastime is in hand
  const spent: Record<Pastime, number> = { logbook: 0, pinball: 0 };
  const latency = () => Math.round(d.now() - shownAt);
  const after = (ms: number, fn: () => void) => {
    timer = d.timers.setTimeout(() => {
      timer = null;
      fn();
    }, real(ms));
  };
  const cancel = () => {
    if (timer !== null) d.timers.clearTimeout(timer);
    timer = null;
    endHold?.();
    endHold = null;
  };
  const tracks = { conventional: data.jukebox.conventional.id, complex: data.jukebox.complex.id };

  function next() {
    index++;
    const item = d.items[index];
    if (!item || item === "closing") return openWindow();
    show(FIRST_SCREEN[item]);
  }

  function show(screen: Screen) {
    shownAt = d.now();
    set({ screen, picked: null });
    switch (screen) {
      case "seat":
        d.opportunities.encounter({ opportunityId: `seat:${n}`, kind: "seat", context: { break: n } });
        break;
      case "voucher":
        d.logger.log("voucher_offer", { break: n, tokens: d.config.voucherTokens, givePosition: b.sides.voucher });
        d.opportunities.encounter({
          opportunityId: `voucher:${n}`,
          kind: "voucher",
          context: { break: n, tokens: d.config.voucherTokens },
        });
        break;
      case "dish":
        d.logger.log("dish_offer", {
          break: n,
          knownDish,
          newDish: data.newDish!,
          newPosition: b.sides.dish[n - 2]!,
        });
        d.opportunities.encounter({
          opportunityId: `dish:${n}`,
          kind: "dish",
          context: { break: n },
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
      case "robin_install":
        d.robin.install();
        break;
      case "robin_setup":
        d.robin.shown(n);
        break;
      case "boxes":
        d.opportunities.encounter({ opportunityId: `puzzle:${n}`, kind: "puzzle", context: { break: n } });
        break;
      case "closing":
        d.opportunities.encounter({ opportunityId: `logbook:${n}`, kind: "logbook", context: { break: n } });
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
      next();
    });
  }
  function leavePage() {
    d.logger.log("paper_view", { break: n, page: get().page, ms: Math.round(d.now() - pageAt) });
    pageAt = d.now();
  }
  function endPuzzle(end: "solved" | "opened_itself" | "put_down", then = true) {
    if (get().screen !== "puzzle") return;
    cancel();
    d.logger.log("puzzle_end", { break: n, solved: end === "solved", ms: latency(), end });
    if (!then) return;
    if (end === "put_down") return next();
    d.sounds.open();
    show("opened");
    after(FEEDBACK.openedMs, next);
  }

  // ---- the last window: the logbook now or later, and the pinball machine
  function putAside() {
    const { pastime } = get();
    if (pastime) spent[pastime] += d.now() - since;
    if (pen !== null) d.timers.clearTimeout(pen);
    pen = null;
    since = d.now();
  }
  /** The page that was picked is put away: by the player, or because the time for it is over. */
  function putPaperDown(end: "put_down" | "time") {
    d.logger.log("paper_read", { break: n, page: get().read!, ms: latency(), end });
  }
  /** Whatever is on the counter goes away. */
  function clearCounter() {
    const { screen } = get();
    if (screen === "paper" && !get().picked) leavePage();
    if (screen === "reading") putPaperDown("time");
    endPuzzle("opened_itself", false);
    cancel();
  }
  /** The items are done, or their time is over: the last part, with its full time. */
  function openWindow() {
    if (windowAt !== null) return;
    show("closing");
    windowAt = d.now();
    clocks.push(d.timers.setTimeout(finish, real(windowMs)));
  }
  function itemsOver() {
    // the setup waits for the player
    if (windowAt !== null || get().screen === "robin_setup") return;
    clearCounter();
    openWindow();
  }
  const left = () => breakMs - windowMs - (d.now() - openedAt!) * d.config.timeScale;
  /** Robin's part is next now, whatever has not been reached yet. */
  function robinNow() {
    const at = d.items.findIndex((x) => x === "robin_install" || x === "robin_setup");
    if (index >= at) return;
    clearCounter();
    index = at - 1;
    next();
  }
  function startClock() {
    openedAt = d.now();
    clocks.push(d.timers.setTimeout(itemsOver, real(breakMs - windowMs)));
    if (reserveMs > 0) clocks.push(d.timers.setTimeout(robinNow, real(breakMs - windowMs - reserveMs)));
    next();
  }
  function settingsDone() {
    if (get().screen !== "robin_settings") return;
    cancel();
    if (draft) d.robin.change(n, draft);
    set({ settingsOpen: false });
    startClock();
  }
  function finish() {
    const { fields, screen, plan } = get();
    if (screen === "left") return;
    putAside();
    const window = Math.round(d.now() - shownAt);
    d.logger.log("logbook_window", {
      break: n,
      choice: plan,
      logbookDone: fields === LOGBOOK_FIELDS,
      fieldsConfirmed: fields,
      logbookMs: Math.round(spent.logbook),
      pinballMs: Math.round(spent.pinball),
      nowPosition: b.sides.logbook[n - 1]!,
      windowMs: window,
      compressedMs: Math.round(compressed),
    });
    const reached = d.items[Math.min(index, d.items.length - 1)]!;
    d.logger.log("break_end", { break: n, durationMs: Math.round(d.now() - openedAt!), reached });
    set({ screen: "left", pastime: null, writing: false });
    d.onEnd(fields);
  }

  return {
    n,
    store,
    data,
    seats,
    vouchers,
    dishes,
    songs,
    pages,
    boxes,
    plans,
    preset,
    /** Which part of the break has passed, 0 to 1 (the clock on the wall): in the last part, always on to the full hour. */
    passed() {
      if (openedAt === null) return 0;
      const at = Math.min(1, ((windowAt ?? d.now()) - openedAt) / real(breakMs));
      return windowAt === null ? at : Math.min(1, at + ((1 - at) * (d.now() - windowAt)) / real(windowMs));
    },
    /** The player comes in. */
    open() {
      if (d.items[0] !== "robin_settings") return startClock();
      index = 0;
      show("robin_settings");
      after(d.config.robin.settingsMaxMs, settingsDone);
    },
    /** Break 1: seen. */
    installed() {
      if (get().screen !== "robin_install") return;
      d.sounds.tick();
      next();
    },
    /** Break 2: all five are set. */
    setUp(settings: RobinSettings) {
      if (get().screen !== "robin_setup") return;
      d.sounds.tick();
      d.robin.confirm(settings);
      if (left() > 0) next();
      else openWindow();
    },
    /** Break 3: a look at the settings, or not. */
    openSettings() {
      if (get().screen !== "robin_settings" || get().settingsOpen) return;
      d.sounds.tick();
      d.robin.opened(n);
      set({ settingsOpen: true });
    },
    /** What is set on the open screen; it holds when the screen closes, also when its time is up. */
    setSettings: (settings: RobinSettings) => void (draft = settings),
    settingsDone() {
      d.sounds.tick();
      settingsDone();
    },
    chooseSeat(seat: Seat) {
      if (get().screen !== "seat") return;
      d.logger.log("seat_choice", { break: n, choice: seat, position: sideOf(seats, seat), latencyMs: latency() });
      d.sounds.tick();
      set({ seat });
      next();
    },
    answerVoucher(choice: VoucherReply) {
      if (get().screen !== "voucher") return;
      d.logger.log("voucher_choice", {
        break: n,
        choice,
        tokensForgone: choice === "give" ? d.config.voucherTokens : 0,
        position: sideOf(vouchers, choice),
        latencyMs: latency(),
      });
      d.sounds.tick();
      d.onVoucher(choice);
      set({ voucher: choice });
      show("reply");
      after(FEEDBACK.replyMs, next);
    },
    /** Break 1: the meal on the house, no choice. */
    eatMeal() {
      if (get().screen !== "meal") return;
      d.sounds.tick();
      set({ dish: knownDish });
      eat();
    },
    chooseDish(dish: string) {
      if (get().screen !== "dish" || !dishes) return;
      d.logger.log("dish_choice", {
        break: n,
        knownDish,
        newDish: data.newDish!,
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
      after(FEEDBACK.settleMs, next);
    },
    turnPage(page: PageKind) {
      if (get().screen !== "paper" || get().picked || get().page === page) return;
      d.logger.log("paper_switch", { break: n, from: get().page, to: page, tMs: latency() });
      leavePage();
      set({ page });
    },
    /** A side measure: what was clicked while the newspaper lay open. */
    clickPaper(target: PaperTarget, page: PageKind | null, source: "pointer" | "key") {
      if (get().screen !== "paper" || get().picked) return;
      d.logger.log("paper_click", { break: n, target, page, source, tMs: latency() });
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
      set({ picked: choice, read: choice });
      after(FEEDBACK.settleMs, () => show("reading"));
    },
    /** The page that was picked has been read. */
    putPaperDown() {
      if (get().screen !== "reading") return;
      d.sounds.tick();
      putPaperDown("put_down");
      next();
    },
    chooseBox(choice: BoxKind) {
      if (get().screen !== "boxes" || !boxes) return;
      const { type } = data.boxes!;
      d.logger.log("puzzle_choice", {
        break: n,
        puzzle: type,
        choice,
        position: sideOf(boxes, choice),
        latencyMs: latency(),
      });
      d.sounds.tick();
      const rnd = mulberry32(hashString(`taxi-puzzle:${n}:${choice}:${d.seed}`));
      set({ box: choice, cells: startCells(type, data.boxes![choice], rnd) });
      show("puzzle");
      // the window keeps its full time: a late start shortens the puzzle, and that is logged
      puzzleMs = Math.max(0, Math.min(d.config.puzzleMaxMs, left() - reserveMs - FEEDBACK.openedMs));
      compressed = d.config.puzzleMaxMs - puzzleMs;
      after(puzzleMs, () => {
        endPuzzle("opened_itself");
      });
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
    /** In the window: this break's logbook page now, or at the end of the shift. */
    planLogbook(choice: LogbookPlan) {
      if (get().screen !== "closing" || get().plan !== null) return;
      d.logger.log("logbook_choice", { break: n, choice, position: sideOf(plans, choice), latencyMs: latency() });
      d.sounds.tick();
      since = d.now();
      set({ plan: choice, pastime: choice === "now" ? "logbook" : "pinball" });
    },
    /** The pinball hit something. */
    bump: () => d.sounds.tick(),
    /** Confirms the open field of the logbook: it takes a while to write. */
    write() {
      const s = get();
      if (s.screen !== "closing" || s.pastime !== "logbook" || s.writing || s.fields >= LOGBOOK_FIELDS) return;
      d.sounds.tick();
      set({ writing: true });
      pen = d.timers.setTimeout(() => {
        pen = null;
        set({ writing: false, fields: get().fields + 1 });
        if (get().fields < LOGBOOK_FIELDS) return;
        const ms = Math.round(spent.logbook + d.now() - since);
        d.logger.log("logbook_entry", { break: n, when: "break", fields: LOGBOOK_FIELDS, ms });
      }, real(FEEDBACK.writeMs));
    },
    /** Off the counter: the jukebox stays behind. Also when the player stops in the middle of a break. */
    close() {
      cancel();
      if (pen !== null) d.timers.clearTimeout(pen);
      for (const c of clocks.splice(0)) d.timers.clearTimeout(c);
      d.sounds.jukebox(null);
    },
  };
}
export type DinerBreak = ReturnType<typeof createBreak>;
