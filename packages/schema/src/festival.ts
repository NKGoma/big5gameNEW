import { z } from "zod";

/**
 * Lantern Festival vocabulary shared by the game, the server and the analysis (festival PRD §4,
 * §5, §8). Two days, one app: day 1 (Extraversion) and day 2 (Agreeableness).
 */
export const FESTIVAL_DAYS = [1, 2] as const;
export const FestivalDaySchema = z.union([z.literal(1), z.literal(2)]);
export type FestivalDay = z.infer<typeof FestivalDaySchema>;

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

/** Kinds of opportunity logged as encountered (GDD §6.8, PRD §7). */
export const OPPORTUNITY_KINDS = [
  "spot_choice",
  "contact_initiation",
  "invitation",
  "group_decision",
  "gathering",
  "finale",
] as const;
export const OpportunityKindSchema = z.enum(OPPORTUNITY_KINDS);
export type OpportunityKind = z.infer<typeof OpportunityKindSchema>;

const AttractionPair = z.tuple([ActivityIdSchema, ActivityIdSchema]).refine(([a, b]) => a !== b, "two different attractions");

/** `apps/festival/data/group-decisions.json` (PRD §5.3; TO VERIFY with the research team). */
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
            pair: AttractionPair,
            fallbacks: z.array(AttractionPair).min(1),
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
