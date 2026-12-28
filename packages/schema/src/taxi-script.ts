import { z } from "zod";
import { RobinScriptSchema } from "./taxi-robin.ts";
import { TextId } from "./taxi.ts";

/**
 * `apps/taxi/data/shift-script.json` (docs/first-shift-big5-PRD.md §3): everything scripted that
 * happens in the shift, the same for every player. `atS`: seconds of city time after the route
 * choice at the fork (fare 1, which has one route: after the passenger got in). The shapes are
 * checked here, the scheduling rules by `apps/taxi/src/script/validate.ts`.
 */
const AtS = z.number().min(0).max(60);

const Stranded = z.object({ kind: z.literal("stranded"), id: TextId }).strict();
/** A fuel station on a drive without a passenger, while the tank is half full. */
const Fuel = z.object({ kind: z.literal("fuel"), station: TextId }).strict();
/** One passenger or a group of three. The offer decides who rides along, so it is part of the fare, not a moment in it. */
const RideOffer = z.object({ kind: z.literal("ride_offer"), id: TextId }).strict();

/** `resolve`: a plain line, or the message comes true for a while. */
const Message = z
  .object({
    kind: z.literal("message"),
    valence: z.enum(["threat", "hope"]),
    pair: TextId,
    atS: AtS,
    resolve: z.enum(["line", "slow_stretch", "fast_lane"]),
  })
  .strict();
const Setback = z.object({ kind: z.literal("setback"), setback: z.enum(["jam", "flat"]), atS: AtS }).strict();
const CutOff = z.object({ kind: z.literal("cut_off"), atS: AtS }).strict();

const ForgottenItem = z
  .object({ kind: z.literal("forgotten_item"), item: z.enum(["umbrella", "phone", "scarf"]), office: TextId })
  .strict();
const ShortOfMoney = z.object({ kind: z.literal("short_of_money") }).strict();

const SmallTalk = z.object({ kind: z.literal("small_talk"), id: TextId, atS: AtS }).strict();
const Litter = z.object({ kind: z.literal("litter") }).strict();

export const FareScriptSchema = z
  .object({
    fare: z.number().int().min(1),
    type: z.enum(["calm", "busy"]),
    /** The fare the voucher is worth its tokens on. */
    airport: z.literal(true).optional(),
    route: z.enum(["fixed", "choice"]),
    beforePickup: z.array(z.discriminatedUnion("kind", [Stranded, Fuel, RideOffer])),
    /** The cab stands this long after the last passenger has left, before the next one is known (none: 0). */
    waitS: z.number().min(0).max(10).optional(),
    withPassenger: z.array(z.discriminatedUnion("kind", [Message, Setback, CutOff])),
    atDropOff: z.array(z.discriminatedUnion("kind", [ForgottenItem, ShortOfMoney])),
    /** On the drive to the diner after this fare. */
    toDiner: z.array(Fuel).optional(),
    baseLoad: z.array(z.discriminatedUnion("kind", [SmallTalk, Litter])),
    /** Busy fares: one dispatch call mid-drive that has nothing to do with any measure. */
    call: z.object({ id: TextId, atS: AtS }).strict().optional(),
  })
  .strict();
export type FareScript = z.infer<typeof FareScriptSchema>;

export const BREAK_ITEMS = [
  "robin_settings",
  "seat",
  "voucher",
  "meal",
  "dish",
  "jukebox",
  "newspaper",
  "puzzle",
  "robin_install",
  "robin_setup",
  "closing",
] as const;
export const BreakScriptSchema = z
  .object({ break: z.number().int().min(1), afterFare: z.number().int().min(1), items: z.array(z.enum(BREAK_ITEMS)) })
  .strict();
export type BreakItem = (typeof BREAK_ITEMS)[number];

export const TaxiScriptSchema = z
  .object({
    note: z.string().min(1),
    fares: z.array(FareScriptSchema),
    breaks: z.array(BreakScriptSchema),
    /** A driver asks something on the drivers' channel while a passenger rides along. */
    channel: z.array(z.object({ question: TextId, fare: z.number().int().min(1), atS: AtS }).strict()),
    /** Robin's events, their times and both versions of the script (v3 PRD §6, §7). */
    robin: RobinScriptSchema,
    end: z.array(z.enum(["tip_pool", "harbor"])),
  })
  .strict();
export type TaxiScript = z.infer<typeof TaxiScriptSchema>;
export type FareMoment = FareScript["beforePickup" | "withPassenger" | "atDropOff" | "baseLoad"][number] | z.infer<typeof Fuel>;
