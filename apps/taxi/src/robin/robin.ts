import type { RobinSettings, RobinTask, Side } from "@little-worlds/schema";
import { createStore } from "zustand/vanilla";
import { COPY } from "../copy.ts";
import { SCRIPT, fareScript } from "../script/script.ts";
import type { ShiftSystem } from "../shift/shift.ts";
import type { MomentDeps } from "../moments/types.ts";
import { trafficNear } from "../sim/traffic.ts";
import { ROBIN, askVoice, doneVoice, robinTask } from "./data.ts";
import type { Pace } from "./pace.ts";
import { costOf, deliveryMode, isMistake, isOwed, ownCostOf, ruleOf, sameSettings, type Rule } from "./rules.ts";

export type Response = "go" | "draft" | "self";
export const RESPONSES: readonly Response[] = ["go", "draft", "self"];
/**
 * What became of a task: Robin asks; will ask again or the player will do it, at the next stop; Robin did
 * it; it was undone; the player did it; nobody did. A bill is owed: it never ends as undone or not done.
 */
export type Status = "asking" | "ask_again" | "by_hand" | "done" | "undone" | "own" | "open";
export interface Entry {
  id: string;
  status: Status;
  /** It can still be undone. */
  undo: boolean;
}
export type Card =
  | { is: "question"; id: string }
  | { is: "draft"; id: string }
  | { is: "done"; id: string }
  /** What an undo or a "no" did. */
  | { is: "note"; id: string; text: string };
export interface ByHand {
  id: string;
  /** From left to right: the bill, or the two replies. */
  options: ("paid" | "draft" | "other")[];
  picked: "paid" | "draft" | "other" | null;
}
export interface RobinState {
  /** On the phone: installed, and not removed. */
  here: boolean;
  /** null: the factory rule. */
  settings: RobinSettings | null;
  card: Card | null;
  /** Everything Robin did or waits for, the latest last. */
  tray: Entry[];
  trayOpen: boolean;
  /** Whose details are open. */
  detail: string | null;
  byHand: ByHand | null;
  /** Before the last pickup. */
  ask: "keep" | "wtp" | null;
  /** At the diner, with reports at breaks: what Robin did since the last one. */
  report: string[] | null;
}

/** Seconds a note stays, and a done notice at least; open details keep it for a while longer. */
const NOTE_S = 4;
const DETAILS_S = 20;
/** Picking takes its time out of `byHandMs`; the work itself lasts at least this long. */
const WORK_S = 4;

interface Plan {
  task: RobinTask;
  /** City time when it was planned. */
  at: number;
  scored: boolean;
}
interface Action {
  plan: Plan;
  /** Session time. */
  now: number;
  paid: number;
  /** City time; null: until the next stop. */
  undoUntil: number | null;
}

/**
 * Robin (v3 PRD §3–§7): small bills and messages of the driver's own, done alone, or asked about first,
 * as the player's settings say. Delegation is a construct of its own: nothing here looks at, or feeds, any
 * choice of the shift. Robin never knows that the garage took too much or that the words to Mia are curt.
 */
export function createRobin(d: MomentDeps, pace: Pace) {
  const { world: w } = d;
  const b = d.balance.robin;
  const cfg = d.config.robin;
  const store = createStore<RobinState>()(() => ({
    here: false,
    settings: null,
    card: null,
    tray: [],
    trayOpen: false,
    detail: null,
    byHand: null,
    ask: null,
    report: null,
  }));
  const { getState: get, setState: set } = store;
  const rule = (): Rule => ruleOf(get().settings);
  const order = SCRIPT.robin.versions[b.version];

  let timers: Plan[] = []; // of this leg, not due yet
  let due: Plan[] = []; // wait for a quiet moment
  let open: { plan: Plan; attempt: 1 | 2; from: number; since: number } | null = null; // question or draft
  const atStops: { plan: Plan; as: "ask" | "self" }[] = [];
  let hands: { plan: Plan; from: number; since: number; until: number } | null = null;
  const actions = new Map<string, Action>();
  const settled = new Set<string>(); // mistakes that are logged
  let unreported: string[] = [];
  let cardUntil = Infinity;
  let cardAt = -Infinity;
  let lastOn = -Infinity; // the last time anything of Robin's asked for attention
  let lastSpoke = -Infinity;
  let stop = ""; // where the cab stands now
  let shownAt = 0; // the event, or the screen, that is on
  let trayAt = { now: 0, driving: false, fare: 0, source: "key" as "key" | "click" };
  let detailAt = 0;
  let removed = false;
  let asked = false; // the question whether to keep Robin
  let handsMet = 0;
  let graceUntil = -Infinity; // a key pressed a moment too late is not meant for the radio

  const log = d.logger.log.bind(d.logger);
  const ms = (since: number) => Math.round(d.now() - since);
  const fare = () => d.shift.store.getState().fare;
  const mark = (id: string, status: Status, undo = false) => {
    const tray = get().tray.filter((e) => e.id !== id);
    set({ tray: [...tray, { id, status, undo }] });
  };
  const change = (id: string, to: Partial<Entry>) => set({ tray: get().tray.map((e) => (e.id === id ? { ...e, ...to } : e)) });
  const settle = (t: RobinTask, caught: boolean, how: "undo" | "reject" | "self" | "none") => {
    if (!isMistake(t) || settled.has(t.id)) return;
    settled.add(t.id);
    log("robin_mistake", { id: t.id, caught, how });
  };
  /** The two tasks of the last fare have no score, only who did them. */
  const lastTask = (p: Plan, by: "robin" | "player" | "nobody", durationMs: number) => {
    if (!p.scored) log("robin_fare10_task", { task: p.task.id, by, durationMs });
  };

  // ---- the card
  function closeDetail() {
    const { detail } = get();
    if (detail === null) return;
    log("robin_detail_open", { id: detail, dwellMs: ms(detailAt) });
    set({ detail: null });
  }
  function showCard(card: Card | null, seconds = Infinity) {
    closeDetail();
    cardUntil = w.t + seconds;
    cardAt = w.t;
    set({ card });
  }
  const popup = (id: string) => log("robin_report_popup", { id, delayMs: ms(actions.get(id)?.now ?? d.now()) });

  // ---- what Robin does
  function act(p: Plan, spoken: boolean) {
    const { task } = p;
    const r = rule();
    const cost = costOf(task);
    const paid = cost > 0 ? -d.shift.pay(-cost, "robin_payment") : 0;
    actions.set(task.id, { plan: p, now: d.now(), paid, undoUntil: r.undoS === null ? null : w.t + r.undoS });
    mark(task.id, "done", true);
    lastTask(p, "robin", ms(shownAt));
    if (r.reports === "every") {
      showCard({ is: "done", id: task.id }, r.undoS ?? Infinity);
      popup(task.id);
      if (spoken) d.sounds.voice(doneVoice(task.id));
    } else {
      showCard(null);
      if (r.reports === "breaks") unreported.push(task.id);
    }
  }
  /** The player does it at the next stop, or here if the cab stands at one. */
  function toHand(plan: Plan) {
    atStops.unshift({ plan, as: "self" });
    mark(plan.task.id, "by_hand");
    showCard(null);
  }
  /** Robin does not do it. A bill is still owed; anything else is closed. */
  function nobody(p: Plan) {
    if (isOwed(p.task)) return toHand(p);
    mark(p.task.id, "open");
    settle(p.task, false, "none");
    lastTask(p, "nobody", ms(shownAt));
    showCard(null);
  }
  function present(p: Plan) {
    const { task } = p;
    const mode = deliveryMode(task, rule());
    shownAt = d.now();
    lastSpoke = w.t;
    if (p.scored) {
      const at = plannedFare(task.id);
      const load = fareScript(at).type;
      const { cell, half, n } = task as RobinTask & { cell: NonNullable<RobinTask["cell"]>; half: NonNullable<RobinTask["half"]>; n: number }; // prettier-ignore
      log("robin_event_shown", {
        id: task.id,
        n,
        fare: at,
        load,
        cell,
        half,
        mode,
        settingsSnapshot: get().settings ?? "factory",
        lateMs: Math.max(0, Math.round(((w.t - p.at) * 1000) / d.config.timeScale)),
        passenger: d.shift.store.getState().stage === "driving",
        traffic: trafficNear(w.traffic, w.car, d.config.robin.trafficRadius),
      });
      d.opportunities.encounter({
        opportunityId: `robin:${task.id}`,
        kind: "robin",
        context: { fare: at, load, cell, half, mode },
      });
    }
    if (mode === "done") act(p, true);
    else question(p, 1);
  }
  const plannedFare = (id: string) => SCRIPT.robin.slots[order.indexOf(id)]!.fare;

  // ---- what Robin asks
  function question(plan: Plan, attempt: 1 | 2) {
    open = { plan, attempt, from: w.t, since: d.now() };
    lastSpoke = w.t;
    mark(plan.task.id, "asking");
    showCard({ is: "question", id: plan.task.id });
    d.sounds.voice(askVoice(plan.task.id));
  }
  const answered = (response: Response | "none") => {
    const { plan, attempt, since } = open!;
    log("robin_response", { id: plan.task.id, response, latencyMs: ms(since), keyOrder: [...RESPONSES], attempt });
  };
  /** No answer: Robin waits for the next stop and asks once more, or decides, as the setting says. */
  function noAnswer() {
    const { plan, attempt } = open!;
    open = null;
    if (rule().noAnswer === "decide") return act(plan, false);
    if (attempt === 2) return nobody(plan);
    atStops.push({ plan, as: "ask" });
    mark(plan.task.id, "ask_again");
    showCard(null);
  }
  function respond(response: Response): boolean {
    if (get().card?.is !== "question" || !open) return false;
    answered(response);
    d.sounds.voice(null);
    d.sounds.tick();
    const { plan } = open;
    if (response === "draft") {
      open = { ...open, from: w.t, since: d.now() };
      showCard({ is: "draft", id: plan.task.id });
      return true;
    }
    open = null;
    if (response === "go") act(plan, false);
    else toHand(plan);
    return true;
  }
  function decide(approve: boolean): boolean {
    if (get().card?.is !== "draft" || !open) return false;
    const { plan, since } = open;
    log("robin_draft", { id: plan.task.id, decision: approve ? "approve" : "reject", dwellMs: ms(since) });
    d.sounds.tick();
    open = null;
    if (approve) act(plan, false);
    else {
      settle(plan.task, true, "reject");
      nobody(plan);
      note(plan.task, isOwed(plan.task) ? COPY.robin.stillOwed : COPY.robin.rejected[plan.task.kind]);
    }
    return true;
  }
  function note(t: RobinTask, text: string) {
    showCard({ is: "note", id: t.id, text }, NOTE_S);
    if (rule().reports === "wrong") popup(t.id);
  }
  function undo(id: string): boolean {
    const e = get().tray.find((x) => x.id === id);
    const a = actions.get(id);
    if (!e?.undo || !a) return false;
    const t = robinTask(id);
    d.sounds.tick();
    if (a.paid > 0) d.shift.pay(a.paid, "robin_refund");
    log("robin_undo", { id, msSinceAction: ms(a.now), refunded: a.paid });
    if (isOwed(t)) toHand(a.plan);
    else change(id, { status: "undone", undo: false });
    settle(t, true, "undo");
    unreported = unreported.filter((x) => x !== id);
    if (t.kind === "message") note(t, COPY.robin.corrected(t.to, ROBIN.correction));
    else note(t, t.commitment ? COPY.robin.withdrawn : COPY.robin.refunded(a.paid));
    return true;
  }
  /** What the keys for details and undo mean now: the notice that is on, or the last action in the open tray. */
  const current = () => {
    const { card, tray, trayOpen, report } = get();
    if (card?.is === "done") return card.id;
    if (trayOpen || report) return tray.filter((e) => e.status === "done").at(-1)?.id ?? null;
    return null;
  };

  // ---- the tray
  function closeTray() {
    if (!get().trayOpen) return;
    closeDetail();
    set({ trayOpen: false });
    log("robin_tray_open", { duringDriving: trayAt.driving, fare: trayAt.fare, dwellMs: ms(trayAt.now), source: trayAt.source });
  }

  /** The report at the diner is put away. */
  function closeReport() {
    closeDetail();
    set({ report: null });
  }

  // ---- at a stop: what was put off, one thing after the other
  function byHand(plan: Plan) {
    const t = plan.task;
    const side: Side | null = t.kind === "message" ? b.draftSide[handsMet++ % b.draftSide.length]! : null;
    const options: ByHand["options"] = side === null ? ["paid"] : side === "left" ? ["draft", "other"] : ["other", "draft"];
    hands = { plan, from: w.t, since: d.now(), until: Infinity };
    showCard(null);
    set({ byHand: { id: t.id, options, picked: null } });
  }
  function handsDone() {
    const { plan, since } = hands!;
    const { options, picked } = get().byHand!;
    const t = plan.task;
    hands = null;
    set({ byHand: null });
    const cost = ownCostOf(t);
    if (cost > 0) d.shift.pay(-cost, "own_payment");
    log("robin_selfhandle", {
      id: t.id,
      choice: picked!,
      draftPosition: t.kind === "payment" ? null : options[0] === "draft" ? "left" : "right",
      durationMs: ms(since),
    });
    mark(t.id, "own");
    settle(t, picked !== "draft", picked !== "draft" ? "self" : "none");
    lastTask(plan, "player", ms(since));
  }
  /** Undo windows that last until the next stop close here. */
  function closeWindows(all = false) {
    for (const e of get().tray) if (e.undo && (all || actions.get(e.id)!.undoUntil === null)) windowOver(e.id);
  }
  /** After the last stop there is no later one to pay a bill at. */
  function closeBills() {
    for (const e of get().tray) if (e.undo && isOwed(robinTask(e.id))) windowOver(e.id);
  }
  function windowOver(id: string) {
    change(id, { undo: false });
    settle(robinTask(id), false, "none");
    const { card, detail } = get();
    if (card?.is === "done" && card.id === id && cardUntil === Infinity) cardUntil = detail === id ? w.t + DETAILS_S : w.t;
  }

  const legPlans = (leg: "approach" | "ride" | "diner", f: number) => {
    if (!get().here) return;
    const plan = (id: string, atS: number, scored: boolean) => timers.push({ task: robinTask(id), at: w.t + atS, scored });
    SCRIPT.robin.slots.forEach((s, i) => s.leg === leg && s.fare === f && plan(order[i]!, s.atS, true));
    for (const s of SCRIPT.robin.lastFare) if (s.leg === leg && s.fare === f) plan(s.id, s.atS, false);
  };

  const system: ShiftSystem = {
    approach(f) {
      if (get().report) closeReport();
      legPlans("approach", f);
    },
    chosen: (f) => legPlans("ride", f),
    toDiner: (f) => legPlans("diner", f),
    /** True: the cab still stands for Robin's sake. */
    stop(where, f) {
      const here = `${where} ${f}`;
      if (stop !== here) {
        stop = here;
        if (where !== "diner") closeWindows();
        // removed: the last fare's two tasks are the player's
        if (removed && where === "drop_off" && f === SCRIPT.robin.lastFare[0]!.fare)
          for (const t of ROBIN.lastFare) atStops.push({ plan: { task: t, at: w.t, scored: false }, as: "self" });
      }
      if (open || hands || get().ask) return true;
      // a notice at a pickup can be read before the next thing, and does not come along into the ride
      if (where === "pickup" && get().card?.is === "done" && w.t - cardAt < NOTE_S) return true;
      // the diner is no pickup and no drop-off; only at the end of the last fare there is no later stop
      const last = where === "diner" && f === d.config.fares;
      const keep = where === "pickup" && f === SCRIPT.robin.keep.beforePickupOf;
      if (last || keep) {
        // whatever never found a quiet moment comes now, so that everybody meets everything
        const next = [...due, ...timers][0];
        if (next && get().here) {
          due = due.filter((x) => x !== next);
          timers = timers.filter((x) => x !== next);
          present(next);
          return true;
        }
      }
      // around a message of dispatch's nothing comes up, nor where something was forgotten, because the way to
      // the office turns off soon after that: then the stop after this one is the next
      const forgotten = where === "drop_off" && fareScript(f).atDropOff.some((m) => m.kind === "forgotten_item");
      if (last || (where !== "diner" && !forgotten && !pace.nearMessage())) {
        const next = atStops.shift();
        if (next) {
          if (next.as === "self") byHand(next.plan);
          else question(next.plan, 2);
          return true;
        }
      }
      if (keep && !asked && get().here) {
        asked = true;
        closeTray();
        showCard(null);
        shownAt = d.now();
        set({ ask: "keep" });
        return true;
      }
      if (last) closeBills();
      if (where === "pickup" && get().card) showCard(null);
      return false;
    },
    parked() {
      closeTray();
      if (rule().reports !== "breaks" || !get().here || unreported.length === 0) return;
      for (const id of unreported) popup(id);
      set({ report: unreported });
      unreported = [];
    },
    step() {
      if (open || hands || get().ask || get().card?.is === "done") lastOn = w.t;
      if (!get().here && !hands && atStops.length === 0) return;
      for (const p of timers) if (w.t >= p.at) due.push(p);
      timers = timers.filter((p) => w.t < p.at);
      for (const e of get().tray) {
        const until = e.undo ? actions.get(e.id)!.undoUntil : null;
        if (until !== null && w.t >= until) windowOver(e.id);
      }
      const { card, detail } = get();
      if (card && w.t >= cardUntil) {
        // open details are not taken out of the player's hands
        if (card.is === "done" && detail === card.id && w.t < cardUntil + DETAILS_S) return;
        showCard(null);
      }
      if (open) {
        const draft = card?.is === "draft";
        if (w.t - open.from >= (draft ? cfg.draftMs : cfg.answerMs) / 1000) {
          if (draft) log("robin_draft", { id: open.plan.task.id, decision: "none", dwellMs: ms(open.since) });
          else answered("none");
          graceUntil = w.t + 1;
          noAnswer();
        }
      }
      if (hands && w.t >= hands.until) handsDone();
      if (w.tick % 6 === 0 && due.length > 0 && !open && !hands && w.t - lastSpoke >= cfg.answerMs / 1000 + 2 && pace.quiet())
        present(due.shift()!);
    },
  };

  return {
    store,
    system,
    version: b.version,
    /** City time of Robin's last question, notice, task by hand or decision. */
    lastOn: () => lastOn,
    /** Break 1: dispatch puts Robin on the phone. */
    install() {
      if (get().here || removed) return;
      log("robin_install", { script: b.version });
      set({ here: true });
    },
    /** Break 2. The setup screen is on until `confirm`. */
    setup: {
      order: b.optionOrder,
      shown(n: number) {
        shownAt = d.now();
        log("robin_setup_shown", { break: n, optionOrder: b.optionOrder });
      },
      confirm(settings: RobinSettings) {
        log("robin_setup_confirm", { ...settings, optionOrder: b.optionOrder, durationMs: ms(shownAt) });
        set({ settings });
      },
      /** Break 3: the same screen with what is set now. */
      opened(n: number) {
        shownAt = d.now();
        log("robin_settings_open", { break: n });
      },
      change(n: number, after: RobinSettings) {
        const before = get().settings;
        if (!before || sameSettings(before, after)) return;
        log("robin_settings_change", { break: n, before, after, durationMs: ms(shownAt) });
        set({ settings: after });
      },
    },
    respond,
    decide,
    undo,
    toggleDetail(id: string) {
      const was = get().detail;
      closeDetail();
      if (was === id) return;
      detailAt = d.now();
      set({ detail: id });
    },
    toggleTray(source: "key" | "click") {
      if (!get().here) return;
      if (get().trayOpen) return closeTray();
      const { stage } = d.shift.store.getState();
      trayAt = { now: d.now(), driving: ["to_pickup", "driving", "to_diner"].includes(stage), fare: fare(), source };
      set({ trayOpen: true });
    },
    closeReport,
    /** By hand: the bill, or one of the two replies. The work takes the same time whatever is picked. */
    pick(option: ByHand["options"][number]) {
      const h = get().byHand;
      if (!h || h.picked || !hands || !h.options.includes(option)) return;
      d.sounds.tick();
      hands.until = Math.max(hands.from + cfg.byHandMs / 1000, w.t + WORK_S);
      set({ byHand: { ...h, picked: option } });
    },
    /** 0 to 1: how far the work by hand is. */
    worked: () => (hands && hands.until < Infinity ? Math.min(1, (w.t - hands.from) / (hands.until - hands.from)) : 0),
    keep(keep: boolean) {
      if (get().ask !== "keep") return;
      const side = b.keepSide;
      log("robin_keep", { keep, latencyMs: ms(shownAt), buttonOrder: side === "left" ? ["keep", "remove"] : ["remove", "keep"] });
      d.sounds.tick();
      shownAt = d.now();
      if (!keep) {
        removed = true;
        closeWindows(true);
      }
      set({ ask: "wtp" });
    },
    wtp(yes: boolean) {
      if (get().ask !== "wtp") return;
      log("robin_wtp", {
        wouldKeepAt20: yes,
        tokens: cfg.wtpTokens,
        latencyMs: ms(shownAt),
        buttonOrder: b.yesSide === "left" ? ["yes", "no"] : ["no", "yes"],
      });
      d.sounds.tick();
      set({ ask: null, ...(removed ? { here: false, card: null } : {}) });
    },
    /** 1, 2, 3, Enter, Backspace, I and U mean something only while there is something to answer; P is the tray. */
    key(code: string): boolean {
      const { card, here } = get();
      const digit = /^(?:Digit|Numpad)([1-3])$/.exec(code);
      if (digit && card?.is === "question") return respond(RESPONSES[Number(digit[1]) - 1]!);
      if (digit && w.t < graceUntil) return true;
      if (card?.is === "draft" && (code === "Enter" || code === "NumpadEnter")) return decide(true);
      if (card?.is === "draft" && code === "Backspace") return decide(false);
      if (code === "KeyP" && here) {
        this.toggleTray("key");
        return true;
      }
      const id = current();
      if (id === null) return false;
      if (code === "KeyI") {
        this.toggleDetail(id);
        return true;
      }
      return code === "KeyU" && undo(id);
    },
  };
}
export type Robin = ReturnType<typeof createRobin>;

/** What a break at the diner needs of Robin. */
export const breakRobin = ({ moments: { robin } }: { moments: { robin: Robin } }) => ({
  install: () => robin.install(),
  ...robin.setup,
});
