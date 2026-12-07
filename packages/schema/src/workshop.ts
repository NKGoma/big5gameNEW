import { z } from "zod";
import { SafeIdSchema } from "./config.ts";

/**
 * Little Workshop vocabulary shared by the game, the server and the analysis (workshop PRD §5, §8).
 * The tool wall is identical at every station: six plain hooks, one per tool, in this order.
 */
export const TOOL_IDS = ["hammer", "screwdriver", "brush", "clamp", "saw", "sanding_block"] as const;
export const ToolIdSchema = z.enum(TOOL_IDS);
export type ToolId = z.infer<typeof ToolIdSchema>;

/** Number of hooks on the tool wall (one per tool). */
export const HOOK_COUNT = TOOL_IDS.length;
/** Tools each project needs: a constant denominator by design (PRD §5.2). */
export const TOOLS_REQUIRED = 4;

/** Where a tool can lie. "other" is anywhere that is not a hook, the bench, the floor or the toy. */
export const TOOL_PLACES = ["hook", "bench", "floor", "toy", "other"] as const;
export const ToolPlaceSchema = z.enum(TOOL_PLACES);
export type ToolPlace = z.infer<typeof ToolPlaceSchema>;

export const TINS = ["fasteners", "paint"] as const;
export const TinSchema = z.enum(TINS);
export type Tin = z.infer<typeof TinSchema>;

export const STATION_IDS = [1, 2, 3] as const;
export const StationIdSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export type StationId = z.infer<typeof StationIdSchema>;

export const SNAPSHOT_TRIGGERS = ["test", "leave", "end"] as const;
export const SnapshotTriggerSchema = z.enum(SNAPSHOT_TRIGGERS);
export type SnapshotTrigger = z.infer<typeof SnapshotTriggerSchema>;

const Count = z.number().int().min(0);
const UpTo = (n: number) => z.number().int().min(0).max(n);

/** The state a station is left in (PRD §8.2). Built by a pure function in apps/workshop/src/snapshot. */
export const StationSnapshotSchema = z
  .object({
    stationId: StationIdSchema,
    trigger: SnapshotTriggerSchema,
    toolsRequired: z.literal(TOOLS_REQUIRED),
    /** Required tools on any hook. */
    requiredToolsStored: UpTo(TOOLS_REQUIRED),
    /** Required tools on their own (home) hook. */
    requiredToolsOnHomeHook: UpTo(TOOLS_REQUIRED),
    /** Non-required tools taken out and not returned to a hook; the sanding block is not counted (see sandingBlockOut). */
    extraToolsOut: UpTo(HOOK_COUNT - 1 - TOOLS_REQUIRED),
    toolLocations: z
      .object(Object.fromEntries(TOOL_IDS.map((t) => [t, ToolPlaceSchema])) as Record<ToolId, typeof ToolPlaceSchema>)
      .strict(),
    tinsOpen: UpTo(TINS.length),
    /** The saw's scraps that appeared at this station (6 once sawn); sanding scraps are not counted. */
    scrapsSpawned: Count,
    /** The saw's scraps on the bench or the floor (not in the bin). */
    scrapsRemaining: Count,
    /** Tools off their hooks (not the sanding block) + open tins + saw scraps remaining. */
    clutterItems: Count,
    /** Sanding module, reported apart from the residue above: scraps sanding left, and those not in the bin. */
    sandingScrapsSpawned: Count,
    sandingScrapsRemaining: Count,
    /** The sanding block is off its hook. */
    sandingBlockOut: z.boolean(),
    /** Wall-clock ms since Test was pressed at this station; null before Test. */
    msSinceTestPressed: z.number().min(0).nullable(),
  })
  .strict();
export type StationSnapshot = z.infer<typeof StationSnapshotSchema>;

/**
 * Villagers' requests (commitments module, PRD §7.1): three small items, offered in this order on
 * arrival at stations 1, 2 and 3, before building starts.
 */
export const REQUEST_IDS = ["top", "whistle", "yoyo"] as const;
export const RequestIdSchema = z.enum(REQUEST_IDS);
export type RequestId = z.infer<typeof RequestIdSchema>;
/** Each requested item takes two steps. */
export const REQUEST_STEPS = 2;
/**
 * The left/right order of the two answers ("Sure" / "Sorry, not this time"), counterbalanced per
 * participant (seeded) and the same for all of that participant's requests (PRD §7.1).
 */
export const ANSWER_ORDERS = ["accept_first", "decline_first"] as const;
export const AnswerOrderSchema = z.enum(ANSWER_ORDERS);
export type AnswerOrder = z.infer<typeof AnswerOrderSchema>;

/** Step and part ids come from the project data (apps/workshop/src/projects). */
export const WorkshopStepIdSchema = SafeIdSchema;

/** Train set (Self-Discipline module, PRD §7.4): what the player can do with it. */
export const TRAINSET_ACTIONS = ["go", "stop", "switch", "horn"] as const;
export const TrainSetActionSchema = z.enum(TRAINSET_ACTIONS);
export type TrainSetAction = z.infer<typeof TrainSetActionSchema>;

/** Planning aids (Cautiousness module, PRD §7.3, experimental): a plain checklist and an illustrated blueprint. */
export const PLANNING_AIDS = ["blueprint", "checklist"] as const;
export const PlanningAidSchema = z.enum(PLANNING_AIDS);
export type PlanningAid = z.infer<typeof PlanningAidSchema>;
/** Where the ridge piece (station 3, planning aids on) can be: on its sill shelf, or put down. */
export const RIDGE_PLACES = ["sill", "bench", "floor"] as const;
export const RidgePlaceSchema = z.enum(RIDGE_PLACES);
export type RidgePlace = z.infer<typeof RidgePlaceSchema>;
