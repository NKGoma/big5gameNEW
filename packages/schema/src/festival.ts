import { z } from "zod";

/**
 * Lantern Night vocabulary shared by the game, the server and the analysis (festival PRD §4,
 * §5, §8; redesign spec v2.0). One session: making the lantern (Extraversion), the treasurer's
 * boat and lighting the canal (Agreeableness), the parade.
 */

/** The phases announced by `phase_start` (spec §8). */
export const FESTIVAL_STAGE_PHASES = ["customize", "making", "treasurer", "delivery", "parade"] as const;
export const FestivalStagePhaseSchema = z.enum(FESTIVAL_STAGE_PHASES);
export type FestivalStagePhase = z.infer<typeof FestivalStagePhaseSchema>;

/** The six attractions (PRD §4.3, §5.2). Each has an activity scene with three matched spots. */
export const ACTIVITY_IDS = ["lanterns", "boat_pond", "music", "painting", "picnic", "railway"] as const;
export const ActivityIdSchema = z.enum(ACTIVITY_IDS);
export type ActivityId = z.infer<typeof ActivityIdSchema>;

/** The two quiet docks (PRD §4.3): as pretty and as long-lasting as the attractions. */
export const QUIET_DOCK_IDS = ["lily_pond", "willow_bend"] as const;
export const QuietDockIdSchema = z.enum(QUIET_DOCK_IDS);
export type QuietDockId = z.infer<typeof QuietDockIdSchema>;

/** Every dock: the central square, the six attractions and the two quiet docks. */
export const DOCK_IDS = ["square", ...ACTIVITY_IDS, ...QUIET_DOCK_IDS] as const;
export const DockIdSchema = z.enum(DOCK_IDS);
export type DockId = z.infer<typeof DockIdSchema>;

/** The eight villagers with fixed, scripted schedules (PRD §4.3). Ids only; they are never named on screen. */
export const VILLAGER_IDS = ["aki", "bea", "cal", "dina", "emil", "fen", "gio", "hal"] as const;
export const VillagerIdSchema = z.enum(VILLAGER_IDS);
export type VillagerId = z.infer<typeof VillagerIdSchema>;

/**
 * Anyone the player can share a spot with: one of the eight villagers, or one of the regulars who
 * sit at an attraction's companion and group spots (`<activity>_<n>`, see OPEN_QUESTIONS).
 */
export const OccupantIdSchema = z.string().regex(/^[a-z][a-z0-9_]{1,31}$/);

/** The three equivalent spots of every attraction (PRD §5.2). */
export const CONFIGURATIONS = ["solo", "companion", "group"] as const;
export const ConfigurationSchema = z.enum(CONFIGURATIONS);
export type Configuration = z.infer<typeof ConfigurationSchema>;

/** Boat customization (PRD §4.1): 6 boat colors, 6 lantern colors, 3 sail designs. Cosmetic only. */
export const BOAT_COLORS = ["coral", "teal", "sky", "sun", "plum", "cream"] as const;
export const LANTERN_COLORS = ["amber", "rose", "mint", "lilac", "gold", "pearl"] as const;
export const SAILS = ["classic", "curved", "twin"] as const;
export const BoatDesignSchema = z
  .object({
    boatColor: z.enum(BOAT_COLORS),
    lanternColor: z.enum(LANTERN_COLORS),
    sail: z.enum(SAILS),
  })
  .strict();
export type BoatDesign = z.infer<typeof BoatDesignSchema>;
/** The design a player who skips customization, or whose profile cannot be loaded, sails with. */
export const DEFAULT_BOAT: BoatDesign = { boatColor: "teal", lanternColor: "amber", sail: "classic" };

/** Left/right order of the two answers of a villager's question (counterbalanced per participant). */
export const ButtonOrderSchema = z.enum(["accept_first", "decline_first"]);
export type ButtonOrder = z.infer<typeof ButtonOrderSchema>;

/** Left/right order of a social and a solitary answer (the float test, the parade position): counterbalanced per participant. */
export const SocialOrderSchema = z.enum(["social_first", "solo_first"]);
export type SocialOrder = z.infer<typeof SocialOrderSchema>;

/** Kinds of opportunity logged as encountered (GDD §6.8, festival PRD §7, wind traveller PRD §6). */
export const OPPORTUNITY_KINDS = [
  "spot_choice",
  "contact_initiation",
  "invitation",
  "group_decision",
  "float_test",
  "finale",
  // wind traveller: every scripted weather event (the same for everyone)
  "weather_event",
  // first shift (taxi): every measured choice, once it is on screen
  "cab",
  "dash",
  "route",
  "dish",
  "jukebox",
  "newspaper",
  "puzzle",
  "logbook",
  "litter",
  "forgotten_item",
  "fuel",
  "school_zone",
  "stranded",
  "short_of_money",
  "voucher",
  "cut_off",
  "svo",
  "message",
  "setback",
  "shared_ride",
  "seat",
  "channel_question",
  "small_talk",
  "harbor",
  // first shift, the delegation layer: every scored thing Robin does or asks about
  "robin",
] as const;
export const OpportunityKindSchema = z.enum(OPPORTUNITY_KINDS);
export type OpportunityKind = z.infer<typeof OpportunityKindSchema>;

const AttractionPair = z.tuple([ActivityIdSchema, ActivityIdSchema]).refine(([a, b]) => a !== b, "two different attractions");

/**
 * `apps/festival/data/group-decisions.json` (PRD §5.3; Lantern Night spec §2.3; TO VERIFY with the
 * research team). `priority`: all six attractions in the order they are offered; the two first
 * whose piece the player lacks (never the current one) are suggested, else the first fallback
 * pair without the current one (`bothUseful: false`).
 */
export const GroupDecisionsFileSchema = z
  .object({
    note: z.string(),
    decisions: z
      .array(
        z
          .object({
            decisionId: z.number().int().min(1).max(9),
            atMs: z.number().int().positive(),
            villagers: z.tuple([VillagerIdSchema, VillagerIdSchema]),
            priority: z
              .array(ActivityIdSchema)
              .length(6)
              .refine((xs) => new Set(xs).size === 6, "each attraction once"),
            fallbacks: z.array(AttractionPair).min(2),
          })
          .strict(),
      )
      .length(3),
  })
  .strict();
export type GroupDecisionDef = z.infer<typeof GroupDecisionsFileSchema>["decisions"][number];

/** One option of an SVO item: tokens for the player and for another participant (integers). */
export const SvoPayoffSchema = z.object({ self: z.number().int().min(0), other: z.number().int().min(0) }).strict();
export type SvoPayoff = z.infer<typeof SvoPayoffSchema>;

/**
 * `apps/festival/data/svo-primary.json` (PRD §6.3; TO VERIFY against Murphy et al., 2011): the six
 * primary items of the SVO Slider Measure, nine options each, in the published left-to-right order.
 */
export const SvoFileSchema = z
  .object({
    note: z.string(),
    items: z
      .array(z.object({ item: z.number().int().min(1).max(6), options: z.array(SvoPayoffSchema).length(9) }).strict())
      .length(6)
      .refine((items) => items.every((it, i) => it.item === i + 1), "items 1..6 in order"),
  })
  .strict();
export type SvoItemDef = z.infer<typeof SvoFileSchema>["items"][number];

/** Who gets a crate's tokens (PRD §6.4): the player or another participant (real, assigned later). */
export const BENEFICIARIES = ["self", "other"] as const;
export const BeneficiarySchema = z.enum(BENEFICIARIES);
export type Beneficiary = z.infer<typeof BeneficiarySchema>;

/** How far a crate travels from the trading dock (PRD §6.4): about 20, 35 and 50 s with the cargo boat. */
export const DISTANCES = ["near", "canal", "far"] as const;
export const DistanceSchema = z.enum(DISTANCES);
export type Distance = z.infer<typeof DistanceSchema>;

/** Token values of a crate (PRD §6.4; TO VERIFY). */
export const CRATE_TOKENS = [5, 8, 12] as const;
export const CrateTokensSchema = z.union([z.literal(5), z.literal(8), z.literal(12)]);

export const CrateIdSchema = z.string().regex(/^m\d{2}-(near|canal|far)$/);

export const CrateSchema = z
  .object({
    crateId: CrateIdSchema,
    beneficiary: BeneficiarySchema,
    distance: DistanceSchema,
    tokens: CrateTokensSchema,
    /** The existing dock it goes to (chosen by path length from the trading dock). */
    dockId: DockIdSchema,
  })
  .strict();
export type Crate = z.infer<typeof CrateSchema>;

/**
 * `apps/festival/data/delivery-menus.json` (PRD §6.4; TO VERIFY with the research team): the fixed
 * schedule of delivery menus, the same for everyone. Each menu has one near, one canal and one far
 * crate and both beneficiaries; each block of six menus holds every beneficiary × distance ×
 * tokens combination exactly once.
 */
export const DeliveryMenusFileSchema = z
  .object({
    note: z.string(),
    tradingDock: DockIdSchema,
    menus: z
      .array(
        z
          .object({ menuId: z.number().int().min(1).max(99), crates: z.array(CrateSchema).length(3) })
          .strict()
          .refine((m) => new Set(m.crates.map((c) => c.distance)).size === 3, "one crate per distance")
          .refine((m) => new Set(m.crates.map((c) => c.beneficiary)).size === 2, "both beneficiaries")
          .refine((m) => m.crates.every((c) => c.crateId === `m${String(m.menuId).padStart(2, "0")}-${c.distance}`), "crate ids"),
      )
      .min(6)
      .refine((ms) => ms.every((m, i) => m.menuId === i + 1), "menus 1..n in order"),
  })
  .strict();
export type DeliveryMenu = z.infer<typeof DeliveryMenusFileSchema>["menus"][number];
