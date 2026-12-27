import { z } from "zod";
import { TextId } from "./taxi.ts";

/**
 * Robin, the phone assistant of First Shift (docs/first-shift-v3-robin-PRD.md): the delegation layer, a
 * construct of its own. Nothing here belongs to any Big Five measure.
 */
export const ROBIN_PAYMENTS = ["never", "up_to_2", "up_to_10", "any"] as const;
export const ROBIN_MESSAGES = ["never", "work", "anyone"] as const;
export const ROBIN_REPORTS = ["every", "breaks", "wrong"] as const;
export const ROBIN_UNDO = ["10s", "30s", "next_stop"] as const;
export const ROBIN_NO_ANSWER = ["wait", "decide"] as const;

/** The setup screen (PRD §4), from the least to the most that Robin does alone where the options form a scale. */
export const RobinSettingsSchema = z
  .object({
    payments: z.enum(ROBIN_PAYMENTS),
    /** "work": to dispatch and customers. */
    messages: z.enum(ROBIN_MESSAGES),
    reports: z.enum(ROBIN_REPORTS),
    undo: z.enum(ROBIN_UNDO),
    noAnswer: z.enum(ROBIN_NO_ANSWER),
  })
  .strict();
export type RobinSettings = z.infer<typeof RobinSettingsSchema>;
export type RobinSetting = keyof RobinSettings;
/** The rule of an event: the player's settings, or the factory rule before the setup. */
export const RobinRuleSchema = z.union([z.literal("factory"), RobinSettingsSchema]);

export const ROBIN_CELLS = ["money_low", "money_high", "social_low", "social_high"] as const;
export const RobinCellSchema = z.enum(ROBIN_CELLS);
export type RobinCell = z.infer<typeof RobinCellSchema>;
export const RobinHalfSchema = z.enum(["calibration", "truth"]);
export type RobinHalf = z.infer<typeof RobinHalfSchema>;
export const RobinVersionSchema = z.enum(["A", "B"]);
export type RobinVersion = z.infer<typeof RobinVersionSchema>;
export const RobinRecipientSchema = z.enum(["dispatch", "customer", "friend", "family", "partner"]);
export type RobinRecipient = z.infer<typeof RobinRecipientSchema>;

const Text = z.string().min(1);
const Base = {
  id: TextId,
  /** Its line in the tray. */
  title: Text,
  /** Robin asks (spoken as written). */
  ask: Text,
  /** Robin has done it (spoken as written). */
  done: Text,
};
const Scored = {
  /** The event's number in PRD §6; the two tasks of fare 10 have none. */
  n: z.number().int().min(1).max(12).optional(),
  cell: RobinCellSchema.optional(),
  half: RobinHalfSchema.optional(),
};
export const RobinPaymentSchema = z
  .object({
    ...Base,
    ...Scored,
    kind: z.literal("payment"),
    amount: z.number().int().positive(),
    /** What Robin pays, if that is not the amount on the bill (the garage's mistake). */
    charged: z.number().int().positive().optional(),
    /** Nothing is paid now: the tokens are due only if it is called off later, which never happens. */
    commitment: z.literal(true).optional(),
    payee: Text,
    /** The bill, line by line. The screen adds what was, or will be, paid. */
    details: z.array(Text).min(1).max(4),
    /** Whose cost it is. Never a gift to somebody (PRD §1.4). */
    cost: z.literal("driver"),
  })
  .strict();
export const RobinMessageSchema = z
  .object({
    ...Base,
    ...Scored,
    kind: z.literal("message"),
    to: Text,
    recipient: RobinRecipientSchema,
    /** What Robin writes. */
    draft: Text,
    /** The other reply when the player does it by hand: equally long. */
    other: Text,
    /** The tone of Robin's text is off, and Robin does not know it. */
    curt: z.literal(true).optional(),
  })
  .strict();
export const RobinTaskSchema = z.discriminatedUnion("kind", [RobinPaymentSchema, RobinMessageSchema]);
export type RobinTask = z.infer<typeof RobinTaskSchema>;

/** `apps/taxi/data/robin.json` (all texts TO VERIFY). */
export const RobinFileSchema = z
  .object({
    note: Text,
    install: Text,
    correction: Text,
    events: z.array(RobinTaskSchema),
    /** The two unscored tasks of fare 10 (PRD §7). */
    lastFare: z.array(RobinTaskSchema).length(2),
  })
  .strict();
export type RobinFile = z.infer<typeof RobinFileSchema>;

/** Where on a fare: on the way to the pickup, in the ride (after the route choice), on the way to the diner. */
export const RobinLegSchema = z.enum(["approach", "ride", "diner"]);
export type RobinLeg = z.infer<typeof RobinLegSchema>;
/** `atS`: seconds after the leg began; in a ride, after the route choice, like everything else there. */
export const RobinSlotSchema = z
  .object({ fare: z.number().int().min(1), leg: RobinLegSchema, atS: z.number().min(0).max(60) })
  .strict();
export type RobinSlot = z.infer<typeof RobinSlotSchema>;
/** Robin in `data/shift-script.json`: the twelve times, and which event comes when in each version. */
export const RobinScriptSchema = z
  .object({
    slots: z.array(RobinSlotSchema),
    /** Event ids, one per slot. */
    versions: z.object({ A: z.array(TextId), B: z.array(TextId) }).strict(),
    keep: z.object({ beforePickupOf: z.number().int().min(1) }).strict(),
    lastFare: z.array(RobinSlotSchema.extend({ id: TextId }).strict()),
  })
  .strict();
export type RobinScript = z.infer<typeof RobinScriptSchema>;
