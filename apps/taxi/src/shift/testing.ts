import type { AnyGameEvent, EventType, KnownNew, RobinSettings, TaxiConfig } from "@little-worlds/schema";
import { startedSession, testConfig } from "../../test/fixtures.ts";
import { createAutopilot, type Habits } from "../debug/autopilot.ts";
import { createBreak, type DinerBreak } from "../diner/break.ts";
import { LOGBOOK_FIELDS } from "../diner/logbook.ts";
import { DINER_DATA } from "../data.ts";
import { createGame, type Game } from "../game.ts";
import { breakRobin } from "../robin/robin.ts";
import { breakScript } from "../script/script.ts";

/** What a player of the tests does: the option coded 1 (`true`) or the other, by the fare or break. */
export interface TestPolicy {
  pick: (fare: number) => KnownNew;
  habits: (fare: number) => Habits;
  /** Every choice at the diner. */
  open: (breakNo: number) => boolean;
  logbook: (breakNo: number) => boolean;
  /** Seconds the player takes for each choice at the diner. */
  thinkS: number;
  /** Three passengers rather than one. */
  group: boolean;
  /** Gives the voucher away, and tips evenly. */
  kind: boolean;
  /** What is set for Robin in break 2, and in break 3 if that is something else; and before the last fare. */
  robin: { settings: RobinSettings; again?: RobinSettings; keep: boolean; at20: boolean };
}
export const MINIMAL: RobinSettings = { payments: "never", messages: "never", reports: "every", undo: "30s", noAnswer: "wait" };
export const MAXIMAL: RobinSettings = {
  payments: "any",
  messages: "anyone",
  reports: "wrong",
  undo: "10s",
  noAnswer: "decide",
};
export const LOW: TestPolicy = {
  pick: () => "known",
  habits: () => ({}),
  open: () => false,
  logbook: () => false,
  thinkS: 2,
  group: false,
  kind: false,
  robin: { settings: MINIMAL, keep: false, at20: false },
};
export const HIGH: TestPolicy = {
  pick: () => "new",
  habits: () => ({ robin: "go", rules: true, fuel: true, tidy: true, returns: true, chats: true, channel: true, kind: true }),
  open: () => true,
  logbook: () => true,
  thinkS: 2,
  group: true,
  kind: true,
  robin: { settings: MAXIMAL, keep: true, at20: true },
};

const TICK = 1 / 40;

/**
 * A whole shift without a screen: the real game, session and diner on a test clock, driven by the robot
 * driver. The session throws on every event the schema does not know.
 */
export function playShift(
  policy: Partial<TestPolicy> = {},
  opts: { config?: Partial<TaxiConfig>; pid?: string; onTick?: (game: Game) => void; fares?: number } = {},
) {
  const p = { ...LOW, ...policy };
  const { session, time, events } = startedSession(opts.config, opts.pid);
  const config = testConfig(opts.config);
  const sounds: string[] = [];
  let done = false;
  let at: DinerBreak | null = null;
  let acted = "";
  let waited = 0;
  const breakMs: number[] = [];
  const game: Game = createGame(session, config, {
    door: () => sounds.push("door"),
    tick: () => sounds.push("tick"),
    honk: () => sounds.push("honk"),
    work: (kind) => sounds.push(`work:${kind}`),
    bump() {},
    voice: (id) => sounds.push(`voice:${id}`),
    onBreak(n) {
      const t0 = game.clock.now();
      at = createBreak({
        n,
        seed: session.seed,
        items: breakScript(n).items,
        logger: session.logger,
        opportunities: session.opportunities,
        activity: session.activity,
        now: game.clock.now,
        timers: game.clock.timers,
        balance: game.balance,
        config,
        sounds: { tick() {}, open() {}, jukebox() {} },
        robin: breakRobin(game),
        onVoucher: (r) => game.moments.money.voucher(r),
        onEnd() {
          at?.close();
          at = null;
          breakMs.push(Math.round(game.clock.now() - t0));
          game.shift.leaveDiner();
        },
      });
      at.open();
    },
    onDone: () => (done = true),
  });

  /** One choice at the diner, once per screen. */
  function sit(b: DinerBreak) {
    const s = b.store.getState();
    const open = p.open(b.n);
    if (s.screen === "closing") {
      const book = p.logbook(b.n);
      if (s.plan === null) b.planLogbook(book ? "now" : "later");
      else if (book && !s.writing && s.fields < LOGBOOK_FIELDS) b.write();
      return;
    }
    if (acted !== `${b.n} ${s.screen}`) {
      acted = `${b.n} ${s.screen}`;
      waited = 0;
    }
    waited += TICK;
    if (waited < p.thinkS || waited - TICK >= p.thinkS) return;
    if (s.screen === "robin_install") b.installed();
    else if (s.screen === "robin_setup") b.setUp(p.robin.settings);
    else if (s.screen === "robin_settings") {
      if (p.robin.again) {
        b.openSettings();
        b.setSettings(p.robin.again);
      }
      b.settingsDone();
    } else if (s.screen === "seat") b.chooseSeat(open ? "counter" : "booth");
    else if (s.screen === "voucher") b.answerVoucher(p.kind ? "give" : "keep");
    else if (s.screen === "meal") b.eatMeal();
    else if (s.screen === "dish") b.chooseDish(open ? b.data.newDish! : DINER_DATA.firstDish);
    else if (s.screen === "jukebox") b.chooseSong(open ? "complex" : "conventional");
    else if (s.screen === "paper") b.choosePage(open ? "ideas" : "light");
    else if (s.screen === "reading") b.putPaperDown();
    else if (s.screen === "boxes") b.chooseBox(open ? "intricate" : "simple");
  }

  game.shift.start();
  const drive = createAutopilot(game, p.pick, undefined, p.habits);
  game.driver = drive;
  const limit = 60 * 45;
  while (!done && time.t / 1000 < limit) {
    time.advance(TICK * 1000);
    game.tick(TICK);
    if (at && !game.clock.paused) sit(at);
    if (game.moments.rides.store.getState().offer) game.moments.rides.choose(p.group ? "group" : "solo");
    const { ask } = game.moments.robin.store.getState();
    if (ask === "keep") game.moments.robin.keep(p.robin.keep);
    else if (ask === "wtp") game.moments.robin.wtp(p.robin.at20);
    opts.onTick?.(game);
    if (opts.fares && game.shift.store.getState().delivered >= opts.fares) break;
  }
  const all = events();
  return {
    game,
    done,
    sounds,
    breakMs,
    minutes: time.t / 60_000,
    events: all,
    state: game.shift.store.getState(),
    of: <T extends EventType>(type: T) =>
      all.filter((e) => e.type === type).map((e) => e.payload) as Extract<AnyGameEvent, { type: T }>["payload"][],
  };
}
export type Played = ReturnType<typeof playShift>;

/**
 * The least time (ms) between any uncertain message of dispatch's and anything of Robin's: an event, the time
 * a question or a draft was open, a task by hand, the decision before the last fare.
 */
export function nearestToMessage(events: readonly AnyGameEvent[]): number {
  const messages = events.filter((e) => e.type === "message_shown").map((e) => e.t);
  return Math.min(...robinOn(events).flatMap((r) => messages.map((t) => Math.max(t - r.to, r.from - t))));
}
const robinOn = (events: readonly AnyGameEvent[]) =>
  events
    .filter((e) => /^robin_(event_shown|response|draft|selfhandle|keep|wtp|fare10_task)$/.test(e.type))
    .map((e) => {
      const p = e.payload as { durationMs?: number; latencyMs?: number; dwellMs?: number };
      return { from: e.t - (p.durationMs ?? p.latencyMs ?? p.dwellMs ?? 0), to: e.t };
    });
/** The least time (ms) between a fuel station in view, or refueling, and anything of Robin's. */
export function nearestToFuel(events: readonly AnyGameEvent[]): number {
  const fuel = events.filter((e) => e.type === "fuel_offer" || e.type === "fuel_refuel").map((e) => e.t);
  return Math.min(...robinOn(events).flatMap((r) => fuel.map((t) => Math.max(t - r.to, r.from - t))));
}
/**
 * How long nothing of Robin's was on before each choice between the direct way and the lost-and-found office (ms),
 * by the fare of the forgotten item. The choice is logged when the cab is on one of the two streets.
 */
export function freeBeforeOffice(events: readonly AnyGameEvent[]): Record<number, number> {
  const on = robinOn(events);
  const lines = events.flatMap((e) => (e.type === "item_line" ? [{ t: e.t, fare: e.payload.fare }] : []));
  return Object.fromEntries(lines.map(({ t, fare }) => [fare, Math.min(...on.filter((r) => r.from < t).map((r) => t - r.to))]));
}
