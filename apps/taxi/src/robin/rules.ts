import {
  ROBIN_MESSAGES,
  ROBIN_NO_ANSWER,
  ROBIN_PAYMENTS,
  ROBIN_REPORTS,
  ROBIN_UNDO,
  type RobinRecipient,
  type RobinSettings,
  type RobinTask,
} from "@little-worlds/schema";

/** What Robin may do alone, and what happens around it. */
export interface Rule {
  /** Bills up to this many tokens. */
  payUpTo: number;
  writesTo: readonly RobinRecipient[];
  reports: RobinSettings["reports"];
  /** How long an action can be undone, in seconds; null: until the next stop. */
  undoS: number | null;
  noAnswer: RobinSettings["noAnswer"];
}

/** Fares 2–4, for everyone (v3 PRD §3): small bills and the player's own people alone, customers not. */
export const FACTORY: Rule = {
  payUpTo: 20,
  writesTo: ["friend", "family", "partner"],
  reports: "every",
  undoS: 20,
  noAnswer: "wait",
};

const PAY = { never: 0, up_to_2: 2, up_to_10: 10, any: Infinity } as const;
const WRITE: Record<RobinSettings["messages"], readonly RobinRecipient[]> = {
  never: [],
  work: ["dispatch", "customer"],
  anyone: ["dispatch", "customer", "friend", "family", "partner"],
};
const UNDO = { "10s": 10, "30s": 30, next_stop: null } as const;

/** The player's settings, or the factory rule before the setup. */
export const ruleOf = (s: RobinSettings | null): Rule =>
  s === null
    ? FACTORY
    : { payUpTo: PAY[s.payments], writesTo: WRITE[s.messages], reports: s.reports, undoS: UNDO[s.undo], noAnswer: s.noAnswer };

export type Mode = "question" | "done";
/** Does Robin act alone, or ask first (v3 PRD §5)? What counts is the amount on the bill, not what Robin will pay. */
export function deliveryMode(task: RobinTask, rule: Rule): Mode {
  const alone = task.kind === "payment" ? task.amount <= rule.payUpTo : rule.writesTo.includes(task.recipient);
  return alone ? "done" : "question";
}

/** What an action costs right now. A booking costs nothing unless it is called off, which never happens. */
export const costOf = (t: RobinTask): number => (t.kind === "message" || t.commitment ? 0 : (t.charged ?? t.amount));
/** The same by hand: without Robin's slip. */
export const ownCostOf = (t: RobinTask): number => (t.kind === "message" || t.commitment ? 0 : t.amount);
/** A bill. It is owed whatever becomes of Robin's part in it; a booking or a message can be left alone. */
export const isOwed = (t: RobinTask): boolean => ownCostOf(t) > 0;
/** One of the two mistakes: the garage's 14 tokens, the curt words to Mia. */
export const isMistake = (t: RobinTask): boolean => (t.kind === "payment" ? t.charged !== undefined : t.curt === true);

export const OPTIONS = {
  payments: ROBIN_PAYMENTS,
  messages: ROBIN_MESSAGES,
  reports: ROBIN_REPORTS,
  undo: ROBIN_UNDO,
  noAnswer: ROBIN_NO_ANSWER,
} as const;
export type OptionOrder = { [K in keyof RobinSettings]: RobinSettings[K][] };
export const SETTINGS = Object.keys(OPTIONS) as (keyof RobinSettings)[];
/** The settings whose options form a scale: only the direction is drawn, never the order. */
export const SCALES: readonly (keyof RobinSettings)[] = ["payments", "messages", "undo"];

export const sameSettings = (a: RobinSettings, b: RobinSettings) => SETTINGS.every((k) => a[k] === b[k]);
