import { z } from "zod";
import {
  EnvelopeModeSchema,
  FestivalConfigSchema,
  ResearchConfigSchema,
  SafeIdSchema,
  WorkshopConfigSchema,
  moduleOfMode,
  type EnvelopeMode,
  type Module,
} from "./config.ts";
import {
  AnswerOrderSchema,
  REQUEST_STEPS,
  RequestIdSchema,
  StationIdSchema,
  StationSnapshotSchema,
  TinSchema,
  ToolIdSchema,
  TrainSetActionSchema,
  PlanningAidSchema,
  RidgePlaceSchema,
  ToolPlaceSchema,
  WorkshopStepIdSchema,
} from "./workshop.ts";
import {
  BeneficiarySchema,
  CrateIdSchema,
  CrateSchema,
  CrateTokensSchema,
  DistanceSchema,
  QuietDockIdSchema,
  SvoPayoffSchema,
  ActivityIdSchema,
  BoatDesignSchema,
  ButtonOrderSchema,
  ConfigurationSchema,
  DockIdSchema,
  FESTIVAL_STAGE_PHASES,
  OccupantIdSchema,
  OpportunityKindSchema,
  SocialOrderSchema,
  VillagerIdSchema,
} from "./festival.ts";
import {
  CheckinAtSchema,
  KiteConfigSchema,
  KiteOutcomeSchema,
  KiteVersionSchema,
  KiteWindowSchema,
  KITE_COLORS,
  KITE_PATTERNS,
  KITE_SHAPES,
  KITE_TAILS,
  LandscapeSchema,
  RatingSchema,
  SequenceIdSchema,
  TextIdSchema,
  ViewpointSchema,
} from "./kite.ts";
import {
  CabSchema,
  DashItemSchema,
  KnownNewSchema,
  RadioStationSchema,
  SideSchema,
  TAXI_BREAKS,
  TAXI_FARES,
  TAXI_STAGE_PHASES,
  TaxiConfigSchema,
  TextId as TaxiIdSchema,
} from "./taxi.ts";
import {
  ROBIN_MESSAGES,
  ROBIN_NO_ANSWER,
  ROBIN_PAYMENTS,
  ROBIN_REPORTS,
  ROBIN_UNDO,
  RobinCellSchema,
  RobinHalfSchema,
  RobinRuleSchema,
  RobinSettingsSchema,
  RobinVersionSchema,
} from "./taxi-robin.ts";

export const EVENT_SCHEMA_VERSION = 1 as const;

export const MUSEUM_PHASES = ["intro", "rating", "museum", "opening", "walkthrough", "end"] as const;
export const WORKSHOP_PHASES = ["intro", "station", "walk", "festival", "end"] as const;
/**
 * Lantern Night phases (redesign spec v2.0 §1): intro, boat customization, A making the lantern,
 * B the treasurer's boat, C lighting the canal, the parade, the bonus summary, end.
 */
export const FESTIVAL_PHASES = ["intro", "customize", "making", "treasurer", "delivery", "parade", "summary", "end"] as const;
export const KITE_PHASES = ["intro", "customize", "checkin", "meadow", "coast", "summit", "postcard", "end"] as const;
export const TAXI_PHASES = ["intro", "soundcheck", "car_lot", "fare", "break", "logbook", "tip_pool", "harbor", "end"] as const;
export const PHASES = [
  "intro",
  "rating",
  "museum",
  "opening",
  "walkthrough",
  "station",
  "walk",
  "festival",
  "customize",
  "making",
  "treasurer",
  "delivery",
  "parade",
  "summary",
  "checkin",
  "meadow",
  "coast",
  "summit",
  "postcard",
  "soundcheck",
  "car_lot",
  "fare",
  "break",
  "logbook",
  "end",
  "tip_pool",
  "harbor",
] as const;
export const PhaseSchema = z.enum(PHASES);
export type Phase = z.infer<typeof PhaseSchema>;
export type MuseumPhase = (typeof MUSEUM_PHASES)[number];
export type WorkshopPhase = (typeof WORKSHOP_PHASES)[number];
export type FestivalPhase = (typeof FESTIVAL_PHASES)[number];
export type KitePhase = (typeof KITE_PHASES)[number];
export type TaxiPhase = (typeof TAXI_PHASES)[number];
export const PHASES_BY_MODULE: Record<Module, readonly Phase[]> = {
  museum: MUSEUM_PHASES,
  workshop: WORKSHOP_PHASES,
  festival: FESTIVAL_PHASES,
  kite: KITE_PHASES,
  taxi: TAXI_PHASES,
};

/** Map coordinates: x from 0 to 1 (the map width), y from 0 to MAP_HEIGHT, in map-width units. */
const MapUnit = z.number().min(0).max(1);
const Count = z.number().int().min(0);

export const SLOT_COUNT = 6;

const ArtworkId = SafeIdSchema;
const Slot = z
  .number()
  .int()
  .min(0)
  .max(SLOT_COUNT - 1);
const Ms = z.number().min(0);
const Scale = z.number().min(1).max(4);
const Empty = z.object({}).strict();

export const WALL_COLORS = ["warm-white", "sage", "terracotta", "deep-blue"] as const;
export const LIGHTING_PRESETS = ["daylight", "warm-evening", "spotlights"] as const;
export const FRAME_STYLES = ["thin-black", "gilded", "natural-wood"] as const;
export const FURNITURE_ITEMS = ["bench", "plant", "rug"] as const;

export type WallColor = (typeof WALL_COLORS)[number];
export type LightingPreset = (typeof LIGHTING_PRESETS)[number];
export type FrameStyle = (typeof FRAME_STYLES)[number];
export type FurnitureItem = (typeof FURNITURE_ITEMS)[number];

export const MuseumSettingsSchema = z
  .object({
    wall: z.enum(WALL_COLORS),
    lighting: z.enum(LIGHTING_PRESETS),
    frames: z.array(z.enum(FRAME_STYLES)).length(SLOT_COUNT),
    furniture: z.array(z.enum(FURNITURE_ITEMS)),
  })
  .strict();
export type MuseumSettings = z.infer<typeof MuseumSettingsSchema>;

/**
 * Sound channels. "all": the festival's and the workshop's single toggle (music and cues);
 * "effects" and "ambience": the museum's two toggles. A covariate (mood), not a measured behavior.
 */
export const SOUND_CHANNELS = ["all", "effects", "ambience"] as const;
export type SoundChannel = (typeof SOUND_CHANNELS)[number];
export const SoundStateSchema = z
  .object({ all: z.boolean().optional(), effects: z.boolean().optional(), ambience: z.boolean().optional() })
  .strict();
export type SoundState = z.infer<typeof SoundStateSchema>;

const FareNo = z.number().int().min(1).max(TAXI_FARES);
const BreakNo = z.number().int().min(1).max(TAXI_BREAKS);
const Tokens = z.number().int().min(0);
const ItemSchema = z.enum(["umbrella", "phone", "scarf"]);
const PuzzleTypeSchema = z.enum(["rotation", "slider", "sequence"]);
/** Robin's setup screen: the options of every setting from top to bottom (drawn per participant). */
const RobinOptionOrder = z
  .object({
    payments: z.array(z.enum(ROBIN_PAYMENTS)).length(4),
    messages: z.array(z.enum(ROBIN_MESSAGES)).length(3),
    reports: z.array(z.enum(ROBIN_REPORTS)).length(3),
    undo: z.array(z.enum(ROBIN_UNDO)).length(3),
    noAnswer: z.array(z.enum(ROBIN_NO_ANSWER)).length(2),
  })
  .strict();

/** One zod schema per event type. Payloads are strict: unknown keys are errors. */
/** The six wonders of the photo journey (apps/kite/src/camera/subjects.ts). */
export const WONDER_IDS = ["windmill", "ponies", "lighthouse", "seal_rocks", "stone_arch", "mountain_lake"] as const;
const WonderIdSchema = z.enum(WONDER_IDS);
export type WonderId = (typeof WONDER_IDS)[number];

export const PayloadSchemas = {
  /**
   * `module` names the location. Museum sessions logged before it existed have no `module`;
   * a missing module means "museum" (additive change, still v 1).
   */
  session_start: z.union([
    z
      .object({
        module: z.literal("museum").optional(),
        seed: z.number().int().min(0),
        appVersion: z.string(),
        manifestVersion: z.string(),
        config: ResearchConfigSchema,
        /** Sound at the start (optional: older logs have none). */
        sound: SoundStateSchema.optional(),
      })
      .strict(),
    z
      .object({
        module: z.literal("workshop"),
        seed: z.number().int().min(0),
        appVersion: z.string(),
        config: WorkshopConfigSchema,
        /** Sound at the start (optional: older logs have none). */
        sound: SoundStateSchema.optional(),
      })
      .strict(),
    z
      .object({
        module: z.literal("festival"),
        seed: z.number().int().min(0),
        appVersion: z.string(),
        config: FestivalConfigSchema,
        /** Sound at the start (optional: older logs have none). */
        sound: SoundStateSchema.optional(),
      })
      .strict(),
    z
      .object({
        module: z.literal("kite"),
        seed: z.number().int().min(0),
        appVersion: z.string(),
        config: KiteConfigSchema,
        /** The version played (A: no check-ins; B: check-ins) and the weather sequence. */
        version: KiteVersionSchema,
        sequence: SequenceIdSchema,
        sound: SoundStateSchema.optional(),
      })
      .strict(),
    z
      .object({
        module: z.literal("taxi"),
        seed: z.number().int().min(0),
        appVersion: z.string(),
        config: TaxiConfigSchema,
        /** The radio station playing when the shift starts (counterbalanced, seeded). */
        startStation: RadioStationSchema,
        /** Opened with debug=1 (never by a participant): the analysis flags the session. */
        debug: z.boolean().optional(),
        sound: SoundStateSchema.optional(),
      })
      .strict(),
  ]),
  device_info: z
    .object({
      userAgent: z.string(),
      viewportW: z.number().int().min(0),
      viewportH: z.number().int().min(0),
      devicePixelRatio: z.number().positive(),
      pointerType: z.enum(["mouse", "touch", "pen", "unknown"]),
    })
    .strict(),
  consent_given: z.object({ consentVersion: z.string() }).strict(),
  phase_enter: z.object({ phase: PhaseSchema }).strict(),
  phase_exit: z.object({ phase: PhaseSchema }).strict(),
  archive_order: z.object({ order: z.array(ArtworkId).min(1) }).strict(),
  rating_shown: z.object({ artworkId: ArtworkId, index: z.number().int().min(0) }).strict(),
  rating_given: z
    .object({
      artworkId: ArtworkId,
      index: z.number().int().min(0),
      value: z.number().int().min(1).max(7),
      latencyMs: Ms,
      changedWithin300ms: z.boolean(),
    })
    .strict(),
  archive_toggle: z.object({ open: z.boolean() }).strict(),
  /** First time in the session a thumbnail is at least 50% inside the viewport (logging only). */
  thumb_visible: z.object({ artworkId: ArtworkId }).strict(),
  artwork_open: z.object({ artworkId: ArtworkId, source: z.enum(["thumb", "arrow", "slot"]) }).strict(),
  artwork_close: z.object({ artworkId: ArtworkId, openMs: Ms, activeMs: Ms, maxZoom: Scale }).strict(),
  zoom: z
    .object({
      artworkId: ArtworkId,
      fromScale: Scale,
      toScale: Scale,
      input: z.enum(["wheel", "pinch", "button"]),
    })
    .strict(),
  pan: z.object({ artworkId: ArtworkId, durationMs: Ms }).strict(),
  favorite_toggle: z.object({ artworkId: ArtworkId, on: z.boolean(), from: z.enum(["inspect", "thumb"]) }).strict(),
  slot_place: z
    .object({
      artworkId: ArtworkId,
      slot: Slot,
      source: z.enum(["drag", "tap", "keyboard", "auto"]),
      replacedArtworkId: ArtworkId.nullable(),
    })
    .strict(),
  slot_swap: z.object({ slotA: Slot, slotB: Slot }).strict(),
  slot_remove: z.object({ artworkId: ArtworkId, slot: Slot }).strict(),
  autofill: z
    .object({
      trigger: z.enum(["button", "on_open"]),
      filled: z.array(z.object({ slot: Slot, artworkId: ArtworkId }).strict()),
    })
    .strict(),
  customize: z
    .object({
      target: z.enum(["wall", "lighting", "frame", "furniture"]),
      value: z.string().min(1),
      slot: Slot.optional(),
    })
    .strict(),
  open_confirm: z.object({ confirmed: z.boolean() }).strict(),
  museum_open: z
    .object({
      wall: z.array(ArtworkId.nullable()).length(SLOT_COUNT),
      favorites: z.array(ArtworkId),
      settings: MuseumSettingsSchema,
    })
    .strict(),
  walkthrough_skip: Empty,
  save_image: Empty,
  revisit_customize: Empty,

  // ---- Little Workshop (workshop PRD §9)
  station_enter: z.object({ stationId: StationIdSchema }).strict(),
  station_leave: z.object({ stationId: StationIdSchema }).strict(),
  step_complete: z.object({ stationId: StationIdSchema, step: WorkshopStepIdSchema, toolId: ToolIdSchema }).strict(),
  /** `from` adds "other" to the PRD's list: a tool left on the shelf or by the bin can be picked up again. */
  tool_pickup: z.object({ toolId: ToolIdSchema, stationId: StationIdSchema, from: ToolPlaceSchema }).strict(),
  tool_drop: z.object({ toolId: ToolIdSchema, stationId: StationIdSchema, to: ToolPlaceSchema, homeHook: z.boolean() }).strict(),
  tin_toggle: z.object({ tin: TinSchema, stationId: StationIdSchema, open: z.boolean() }).strict(),
  /** `source` is additive to the PRD: sawing steps, or optional sanding (M4), kept apart for the analysis. */
  scrap_spawn: z
    .object({ stationId: StationIdSchema, count: z.number().int().min(1), source: z.enum(["saw", "sanding"]).optional() })
    .strict(),
  /** `sanding` (additive): how many of `count` were sanding scraps, so tidying measures can leave sanding out. */
  scrap_clear: z
    .object({
      stationId: StationIdSchema,
      count: z.number().int().min(1),
      method: z.enum(["sweep", "drag"]),
      sanding: z.number().int().min(0).optional(),
    })
    .strict(),
  paint_choice: z.object({ stationId: StationIdSchema, part: WorkshopStepIdSchema, color: WorkshopStepIdSchema }).strict(),
  test_pressed: z.object({ stationId: StationIdSchema }).strict(),
  snapshot: StationSnapshotSchema,
  /** The finale begins (PRD §6): the requested items that were made, in request order. */
  festival_start: z.object({ fulfilledRequests: z.array(z.string().min(1).max(64)).max(16) }).strict(),
  // commitments module (PRD §7.1). The offer is logged when it is shown (encountered, GDD §6.8),
  // with the left/right order of its two answers (counterbalanced per participant).
  commitment_offer: z.object({ requestId: RequestIdSchema, answerOrder: AnswerOrderSchema }).strict(),
  commitment_response: z.object({ requestId: RequestIdSchema, accepted: z.boolean() }).strict(),
  /** One step of an accepted item made at a station; `step` 1 or 2 and the tool used are additive to the PRD. */
  commitment_step: z
    .object({
      requestId: RequestIdSchema,
      stationId: StationIdSchema,
      step: z.number().int().min(1).max(REQUEST_STEPS),
      toolId: ToolIdSchema,
    })
    .strict(),
  commitment_fulfilled: z.object({ requestId: RequestIdSchema, stationId: StationIdSchema }).strict(),
  // sanding module (PRD §7.2). The cue is logged when it is shown (the opportunity is encountered,
  // GDD §6.8): once per station, when the last building step completes.
  sanding_cue: z.object({ stationId: StationIdSchema }).strict(),
  /** Strokes made since the previous sanding_stroke (at most one event per 500 ms; summed in analysis). */
  sanding_stroke: z.object({ stationId: StationIdSchema, strokes: z.number().int().min(1) }).strict(),
  // train set module (PRD §7.4). It arrives once, at station 2, right after the wheels step.
  trainset_arrive: z.object({ stationId: z.literal(2), afterStep: z.literal("wheels") }).strict(),
  /** `stationId` is additive to the PRD: where the player was when they went to the train set. */
  trainset_enter: z.object({ stationId: StationIdSchema }).strict(),
  /** Back from the train set: active time (PRD) and wall-clock time (additive) spent there. */
  trainset_exit: z.object({ stationId: StationIdSchema, activeMs: Ms, ms: Ms }).strict(),
  /** Playing with the train set (additive): drive, stop, switch tracks, toot the horn. */
  trainset_action: z.object({ stationId: StationIdSchema, action: TrainSetActionSchema }).strict(),
  // planning aids module (PRD §7.3, experimental). `stationId` and wall-clock `ms` are additive.
  planning_aid_open: z.object({ aid: PlanningAidSchema, stationId: StationIdSchema }).strict(),
  planning_aid_close: z.object({ aid: PlanningAidSchema, stationId: StationIdSchema, activeMs: Ms, ms: Ms }).strict(),
  /** The ridge piece moved (additive): the first move takes it from its sill shelf ("fetched"). */
  ridge_move: z.object({ stationId: z.literal(3), from: RidgePlaceSchema, to: RidgePlaceSchema.exclude(["sill"]) }).strict(),

  // ---- Lantern Night (festival PRD §8, redesign spec v2.0 §8)
  /**
   * A phase of the session begins (replaces v1 `day_start`). On "making", `spotOrder`: the
   * left-to-right order of the three spots in every activity scene for this participant (seeded).
   * First Shift (taxi) logs it too, with its own phases and `index` (the fare or break number, from
   * 1; 1 for the car lot and the end). The mode decides which phases are allowed.
   */
  phase_start: z
    .object({
      phase: z.enum([...FESTIVAL_STAGE_PHASES, ...TAXI_STAGE_PHASES]),
      spotOrder: z.array(ConfigurationSchema).length(3).optional(),
      index: z.number().int().min(1).optional(),
    })
    .strict(),
  /** The design the player sailed off with. Additive: time on the screen and the number of changes. */
  boat_customize: BoatDesignSchema.extend({ ms: Ms, changes: Count }).strict(),
  /**
   * A destination chosen on the canal map. `destinationId` is a dock id or `canal:<x>,<y>` (a canal
   * point, in thousandths of the map width). Additive: `travelMs`, fixed by the path length.
   */
  sail_to: z
    .object({
      destinationId: z.string().min(1).max(64),
      /** `auto` when the game sails, not the player (the treasurer's bell). */
      source: z.enum(["tap", "keyboard", "auto"]),
      pathLength: z.number().min(0),
      travelMs: Ms,
    })
    .strict(),
  dock_arrive: z.object({ dockId: DockIdSchema }).strict(),
  dock_leave: z.object({ dockId: DockIdSchema }).strict(),
  /**
   * A spot chosen in an activity scene: an activity start, or (additive `midActivity`) a move to
   * the solo spot during the activity. `occupantsIds`: who shares the spot with the player.
   */
  activity_spot_choose: z
    .object({
      activityId: ActivityIdSchema,
      configuration: ConfigurationSchema,
      occupantsIds: z.array(OccupantIdSchema).max(8),
      midActivity: z.boolean(),
    })
    .strict(),
  /** `configuration` is the spot the activity started at; additive: `switched`, active time. */
  activity_complete: z
    .object({
      activityId: ActivityIdSchema,
      configuration: ConfigurationSchema,
      durationMs: Ms,
      activeMs: Ms,
      switched: z.boolean(),
    })
    .strict(),
  contact_initiate: z.object({ villagerId: VillagerIdSchema, activityId: ActivityIdSchema }).strict(),
  companion_join: z.object({ villagerId: VillagerIdSchema, by: z.enum(["player", "villager"]) }).strict(),
  companion_leave: z.object({ villagerId: VillagerIdSchema, by: z.enum(["player", "villager"]) }).strict(),
  /**
   * A villager asks "Want some company?" (logged when shown: the opportunity is encountered).
   * `deferredMs`: afternoon time the moment waited for a natural pause (≤ 20 s). Additive: who
   * asks, and where the player was.
   */
  invitation_offer: z
    .object({
      inviteId: z.number().int().min(1).max(9),
      villagerId: VillagerIdSchema,
      buttonOrder: ButtonOrderSchema,
      deferredMs: Ms,
      where: z.enum(["map", "activity"]),
    })
    .strict(),
  invitation_response: z.object({ inviteId: z.number().int().min(1).max(9), accepted: z.boolean(), latencyMs: Ms }).strict(),
  /**
   * Two villagers can't decide where to go next (PRD §5.3). `options`: the two attractions as shown,
   * left to right; `pair` is the order chosen (suggestA = pair[0]): the first two stalls of the
   * decision's priority list that the player is not at and has no piece from (Lantern Night spec
   * §2.3). `fallback`: fewer than two such stalls were left, so a fallback pair is used.
   */
  group_decision_offer: z
    .object({
      decisionId: z.number().int().min(1).max(9),
      villagerIds: z.array(VillagerIdSchema).length(2),
      pair: z.array(ActivityIdSchema).length(2),
      options: z.array(ActivityIdSchema).length(2),
      fallback: z.boolean(),
      /** Both stalls give a piece the player lacks (Lantern Night spec §2.3); false when the fallback pair was used. */
      bothUseful: z.boolean(),
      deferredMs: Ms,
      where: z.enum(["map", "activity"]),
    })
    .strict(),
  /** `none`: no suggestion within `groupDecisionWaitMs`; the group picked `destination` (seeded). */
  group_decision_response: z
    .object({
      decisionId: z.number().int().min(1).max(9),
      choice: z.enum(["suggestA", "suggestB", "none"]),
      destination: ActivityIdSchema,
      latencyMs: Ms,
    })
    .strict(),
  /** Whether the player docked at the group's destination within the follow window (OPEN_QUESTIONS). */
  group_follow: z.object({ decisionId: z.number().int().min(1).max(9), followed: z.boolean() }).strict(),
  /**
   * The float test (spec §2.3, 3:15): the lantern bell rings; test the lantern with everyone at
   * the square or alone at a quiet spot. `buttonOrder`: which answer is on the left.
   */
  float_test_offer: z.object({ deferredMs: Ms, where: z.enum(["map", "activity"]), buttonOrder: SocialOrderSchema }).strict(),
  float_test_response: z.object({ choice: z.enum(["group", "alone"]), latencyMs: Ms, buttonOrder: SocialOrderSchema }).strict(),
  /**
   * A lantern piece received on completing an activity (spec §2.2). `pieceIndex`: the piece's
   * number in the player's lantern (1..8); `isNew` false: the source had given its piece already.
   */
  lantern_piece: z
    .object({
      sourceId: z.union([ActivityIdSchema, QuietDockIdSchema]),
      sourceType: z.enum(["attraction", "quiet"]),
      configuration: ConfigurationSchema,
      pieceIndex: z.number().int().min(1).max(8),
      isNew: z.boolean(),
    })
    .strict(),
  /** The lantern reached the pieces it needs (spec §2.1), or was finished at the bell (`autoCompleted` > 0). */
  lantern_complete: z.object({ pieces: z.number().int().min(1).max(8), autoCompleted: z.number().int().min(0).max(8) }).strict(),
  /** The treasurer's bell ends phase A (spec §2.4). `deferredMs`: wait for the activity's next natural pause (≤ 20 s). */
  making_end: z.object({ deferredMs: Ms, where: z.enum(["map", "activity"]) }).strict(),
  /** Where the player watches the parade (spec §5); the parade itself is the same either way. */
  finale_position: z
    .object({ position: z.enum(["flotilla", "quiet_bank"]), latencyMs: Ms, buttonOrder: SocialOrderSchema })
    .strict(),
  /** A quiet dock's calm scene played to its end (PRD §4.2, §4.3). */
  quiet_complete: z.object({ dockId: QuietDockIdSchema, durationMs: Ms, activeMs: Ms }).strict(),
  /**
   * An activity or quiet scene left before its end (analysis: time per configuration). `reason`:
   * the player went back to the boat, the float test began, or the treasurer's bell rang.
   */
  activity_leave: z
    .object({
      sceneId: z.union([ActivityIdSchema, QuietDockIdSchema]),
      configuration: ConfigurationSchema,
      durationMs: Ms,
      activeMs: Ms,
      switched: z.boolean(),
      stepIndex: z.number().int().min(0),
      reason: z.enum(["back", "float_test", "bell"]),
    })
    .strict(),
  // phase B: the treasurer's boat (PRD §6.2, §6.3)
  /** An SVO manifest on screen: `order` 1..6, the options as shown (left to right). */
  svo_item_shown: z
    .object({
      item: z.number().int().min(1).max(6),
      order: z.number().int().min(1).max(6),
      direction: z.enum(["forward", "reversed"]),
      options: z.array(SvoPayoffSchema).length(9),
    })
    .strict(),
  /**
   * "Dispatch cargo". `optionIndex`: as shown (0 = left); `itemOptionIndex`: in the data file's
   * order. `changes`: how many times the selection moved before dispatching.
   */
  svo_item_answer: z
    .object({
      item: z.number().int().min(1).max(6),
      order: z.number().int().min(1).max(6),
      direction: z.enum(["forward", "reversed"]),
      optionIndex: z.number().int().min(0).max(8),
      itemOptionIndex: z.number().int().min(0).max(8),
      self: z.number().int().min(0),
      other: z.number().int().min(0),
      changes: z.number().int().min(0),
      latencyMs: Ms,
    })
    .strict(),
  /** The item paid (seeded draw, the same whatever the answers), with its chosen payoff. */
  svo_paid_item: z
    .object({ item: z.number().int().min(1).max(6), self: z.number().int().min(0), other: z.number().int().min(0) })
    .strict(),
  /**
   * A delivery menu on screen at the trading dock (PRD §6.4), crates in the order shown (left to
   * right; seeded per participant and menu). Shown again, same menu, when the player comes back
   * without having chosen.
   */
  delivery_menu_shown: z.object({ menuId: z.number().int().min(1), crates: z.array(CrateSchema).length(3) }).strict(),
  /** A crate loaded, or "Rest by the water". `position`: where the chosen crate was shown (null for rest). */
  delivery_choice: z
    .object({
      menuId: z.number().int().min(1),
      choice: z.union([CrateIdSchema, z.literal("rest")]),
      position: z.number().int().min(0).max(2).nullable(),
      latencyMs: Ms,
    })
    .strict(),
  /**
   * A crate unloaded at its dock. `tripMs`: from loading to unloading. `auto`: delivered at sunset
   * while still on board (counted all the same, PRD §6.4).
   */
  delivery_complete: z
    .object({
      crateId: CrateIdSchema,
      menuId: z.number().int().min(1),
      beneficiary: BeneficiarySchema,
      distance: DistanceSchema,
      tokens: CrateTokensSchema,
      tripMs: Ms,
      auto: z.boolean(),
    })
    .strict(),
  /** "Rest by the water" ended (30 s; cut short only by the end of the phase). */
  delivery_rest_end: z.object({ menuId: z.number().int().min(1), durationMs: Ms, bySunset: z.boolean() }).strict(),
  /** A delivered box of canal lights lit its dock (spec §4): the same whoever the crate was for. */
  canal_lit: z.object({ dockId: DockIdSchema, crateId: CrateIdSchema }).strict(),
  /** The bonus summary at the end of the session (PRD §6.6). */
  bonus_summary: z.object({ selfTokens: z.number().int().min(0), otherTokens: z.number().int().min(0) }).strict(),
  // shared measurement primitives (packages/measurement), introduced by the festival (PRD §7)
  /** An opportunity is available and on screen (≥ 50% visible); rates use these as denominators. */
  opportunity_encountered: z
    .object({
      opportunityId: z.string().min(1).max(96),
      kind: OpportunityKindSchema,
      context: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.array(z.string())])),
    })
    .strict(),
  /** Every 1 s of active time on the canal map. Distances in map-width units. */
  position_sample: z
    .object({
      x: MapUnit,
      y: MapUnit,
      nearestVillagerDist: z.number().min(0).nullable(),
      villagersWithinR: Count,
    })
    .strict(),

  // ---- wind traveller (PRD §10)
  /** The kite as designed (a covariate, never scored). */
  kite_design: z
    .object({
      shape: z.enum(KITE_SHAPES),
      colors: z.tuple([z.enum(KITE_COLORS), z.enum(KITE_COLORS)]),
      tail: z.enum(KITE_TAILS),
      pattern: z.enum(KITE_PATTERNS),
      designActiveMs: Ms,
    })
    .strict(),
  landscape_enter: z.object({ landscape: LandscapeSchema }).strict(),
  landscape_leave: z.object({ landscape: LandscapeSchema }).strict(),
  /**
   * The landscape's time was up and Travel on appeared once its two wonders were in the album
   * (spec §6): `overtimeMs` of active time after the time was up (0 when both were already in),
   * `missing` wonders when the time was up. Logged once per landscape.
   */
  landscape_overtime: z.object({ landscape: LandscapeSchema, overtimeMs: Ms, missing: z.number().int().min(0).max(2) }).strict(),
  viewpoint_move: z.object({ from: ViewpointSchema, to: ViewpointSchema }).strict(),
  /** A point chosen in the sky (0..1 across, 0..1 down the sky) and the glide's fixed duration. */
  kite_target: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), glideMs: Ms }).strict(),
  /**
   * Snap (photo journey spec §3, §8): the subject most inside the viewfinder if at least 60% in
   * frame (`subjectType` wonder or bonus), else `subjectType: "none"` and nothing is taken.
   * `inFramePct`: that subject's share in the frame (of the nearest subject for "none").
   * `covered`: the subject was under the interruption's mist (spec §5.2). `windowContext`: the
   * event window it fell in. `movementType: "snap"`: a Snap press, never a kite target-choice move.
   */
  photo_snap: z
    .object({
      subjectId: z.string().regex(/^[a-z_]{1,32}$/),
      subjectType: z.enum(["wonder", "bonus", "none"]),
      landscape: LandscapeSchema,
      inFramePct: z.number().min(0).max(1),
      isRetake: z.boolean(),
      windowContext: z.enum(["baseline", "cue", "interruption", "recovery", "none"]),
      covered: z.boolean(),
      movementType: z.literal("snap"),
    })
    .strict(),
  /** The album opened during the trip, and closed (spec §8; replaces `journal_view`). */
  album_open: z.object({ wondersDone: z.number().int().min(0).max(6) }).strict(),
  album_close: z.object({ openMs: Ms, wondersDone: z.number().int().min(0).max(6) }).strict(),
  /** The album is sent and grandma's postcard is shown (the same for every player; spec §2). */
  postcard_shown: Empty,
  /** The weather card opened (the line shown) and closed (the line then, and how long it was open). */
  weather_card_open: z.object({ textId: TextIdSchema }).strict(),
  weather_card_close: z.object({ textId: TextIdSchema, openMs: Ms }).strict(),
  /**
   * An NU or SU cue; `delayMs` > 0 when it waited for a move between viewpoints to end (max 10 s).
   * `target`: the wonder the event is about (photo journey spec §5.1); `targetPhotographed`: it was
   * already in the album when the event began.
   */
  event_cue: z
    .object({
      eventId: z.string().regex(/^e\d{2}$/),
      type: z.enum(["NU", "SU"]),
      landscape: LandscapeSchema,
      sequence: SequenceIdSchema,
      delayMs: Ms,
      target: WonderIdSchema,
      targetPhotographed: z.boolean(),
    })
    .strict(),
  event_resolve: z.object({ eventId: z.string().regex(/^e\d{2}$/), outcome: KiteOutcomeSchema }).strict(),
  /**
   * The kite hangs for interruptionMs (announced: after an SU cue; otherwise unannounced, with its own
   * delayMs) and a mist covers `target` (spec §5.2); `targetPhotographed` as of this moment.
   */
  interruption_start: z
    .object({
      eventId: z.string().regex(/^e\d{2}$/),
      announced: z.boolean(),
      delayMs: Ms,
      target: WonderIdSchema,
      targetPhotographed: z.boolean(),
    })
    .strict(),
  interruption_end: z.object({ eventId: z.string().regex(/^e\d{2}$/), announced: z.boolean() }).strict(),
  /** Sky clicks during an interruption, at most one event per second. */
  interruption_input: z.object({ eventId: z.string().regex(/^e\d{2}$/), count: z.number().int().min(1) }).strict(),
  window_mark: z
    .object({ eventId: z.string().regex(/^e\d{2}$/), window: KiteWindowSchema, edge: z.enum(["start", "end"]) })
    .strict(),
  /** Version B only. */
  checkin_shown: z.object({ at: CheckinAtSchema }).strict(),
  checkin_response: z
    .object({
      at: CheckinAtSchema,
      worry: RatingSchema.nullable(),
      irritation: RatingSchema.nullable(),
      /** Skip pressed: both ratings null. */
      skipped: z.boolean(),
      latencyMs: Ms,
    })
    .strict(),
  /**
   * Pointer samples inside the game picture (packages/measurement/src/cursor.ts): first value
   * absolute, then differences; x and y in 1/10 000 of the picture, dt in ms.
   */
  cursor_batch: z
    .object({
      t0: Ms,
      hz: z.number().int().min(1).max(60),
      dt: z.array(z.number().int().min(0)).min(1),
      x: z.array(z.number().int()).min(1),
      y: z.array(z.number().int()).min(1),
    })
    .strict()
    .refine((b) => b.dt.length === b.x.length && b.x.length === b.y.length, "dt, x and y have the same length"),
  cursor_consent: z.object({ given: z.boolean() }).strict(),
  /** Pointer covariates: the pointer type seen, and wheel deltaMode / pinch (trackpad heuristic); each value once. */
  pointer_hint: z
    .object({
      pointerType: z.string().max(16).optional(),
      wheelDeltaMode: z.number().int().min(0).max(2).optional(),
      pinch: z.boolean().optional(),
    })
    .strict(),
  /** The pause menu opened and closed (never a personality signal on its own, PRD §12.6). */
  pause_open: Empty,
  pause_close: z.object({ pausedMs: Ms }).strict(),

  // ---- First Shift, taxi (docs/first-shift-openness-PRD.md §7). `position` is the side of the chosen
  // option; `latencyMs` runs from the moment the choice was on screen. "Additive": not in the PRD table.
  cab_choice: z.object({ choice: CabSchema, position: SideSchema, latencyMs: Ms }).strict(),
  dash_choice: z.object({ choice: DashItemSchema, position: SideSchema, latencyMs: Ms }).strict(),
  radio_start: z.object({ station: RadioStationSchema }).strict(),
  radio_change: z.object({ from: RadioStationSchema, to: RadioStationSchema, source: z.enum(["key", "click"]) }).strict(),
  /** Additive: the car radio is heard (driving) or silent (in the diner); radio time counts only between on and off. */
  radio_air: z.object({ on: z.boolean(), station: RadioStationSchema }).strict(),
  /** On every change and every 10 s. `audible`: the page's audio output is running (null: no audio output). */
  sound_state: z.object({ muted: z.boolean(), volume: z.number().min(0).max(1), audible: z.boolean().nullable() }).strict(),
  /** A fare begins when its passenger is aboard and ends at the drop-off. */
  fare_start: z
    .object({
      fare: FareNo,
      type: z.enum(["calm", "busy"]),
      passengerGroup: z.enum(["solo", "group"]),
      pickupId: TaxiIdSchema,
      destinationId: TaxiIdSchema,
    })
    .strict(),
  /**
   * `driving`: from the boarding to the drop-off, without standing still in a setback
   * (thresholds: `config.driving`; speeds in map units per second, about 12 units per meter).
   * Additive: `approachMs`, the drive to the pickup before it; `newStreetShare`, how much of the
   * fare's not-yet-driven street was driven.
   */
  fare_end: z
    .object({
      fare: FareNo,
      pickupId: TaxiIdSchema,
      destinationId: TaxiIdSchema,
      durationMs: Ms,
      approachMs: Ms,
      newStreetShare: z.number().min(0).max(1).nullable(),
      tokensPaid: Tokens,
      /** Never scored: time on the pavement with the passenger aboard, and before that since the last fare. */
      offRoadMs: z.object({ ride: Ms, approach: Ms }).strict(),
      driving: z
        .object({
          ms: Ms,
          wallBounces: Count,
          hardBrakes: Count,
          steeringReversals: Count,
          reversalsPer10s: z.number().min(0),
          meanSpeed: z.number().min(0),
          maxSpeed: z.number().min(0),
        })
        .strict(),
    })
    .strict(),
  /**
   * The two route lines appear (fares 2–10). Additive: `straightAhead`, the route that needs no turn
   * at the fork; lengths in map units; `knownDriven`: every street of the known route has been
   * driven; `newUntouched`: the other route's street has not (false after a detour).
   */
  route_offer: z
    .object({
      fare: FareNo,
      knownRouteId: TaxiIdSchema,
      newRouteId: TaxiIdSchema,
      highlighted: KnownNewSchema,
      scenic: KnownNewSchema,
      straightAhead: KnownNewSchema,
      knownLength: z.number().positive(),
      newLength: z.number().positive(),
      knownDriven: z.boolean(),
      newUntouched: z.boolean(),
    })
    .strict(),
  /** The first street entered after the fork. */
  /** `signsShown`: the street-name signs at the fork were on the screen before the choice. */
  route_choice: z
    .object({ fare: FareNo, choice: z.enum(["known", "new", "other"]), signsShown: z.boolean(), latencyMs: Ms })
    .strict(),
  dish_offer: z
    .object({
      break: BreakNo,
      knownDish: TaxiIdSchema,
      newDish: TaxiIdSchema,
      newPosition: SideSchema,
    })
    .strict(),
  dish_choice: z
    .object({
      break: BreakNo,
      knownDish: TaxiIdSchema,
      newDish: TaxiIdSchema,
      choice: KnownNewSchema,
      position: SideSchema,
      latencyMs: Ms,
    })
    .strict(),
  jukebox_offer: z
    .object({
      break: BreakNo,
      tracks: z.object({ conventional: TaxiIdSchema, complex: TaxiIdSchema }).strict(),
      preset: z.enum(["conventional", "complex"]),
      complexPosition: SideSchema,
    })
    .strict(),
  jukebox_choice: z
    .object({
      break: BreakNo,
      tracks: z.object({ conventional: TaxiIdSchema, complex: TaxiIdSchema }).strict(),
      preset: z.enum(["conventional", "complex"]),
      choice: z.enum(["conventional", "complex"]),
      changed: z.boolean(),
      position: SideSchema,
      latencyMs: Ms,
    })
    .strict(),
  /** One reading spell of a page: logged when the player leaves it. */
  paper_view: z.object({ break: BreakNo, page: z.enum(["light", "ideas"]), ms: Ms }).strict(),
  /** Side measures, never scored: every click while the newspaper is open, and every turn to the other page. */
  paper_click: z
    .object({
      break: BreakNo,
      /** What was under the pointer, or had the focus: `turn` and `read` are the two buttons of a page. */
      target: z.enum(["headline", "text", "turn", "read", "elsewhere"]),
      page: z.enum(["light", "ideas"]).nullable(),
      source: z.enum(["pointer", "key"]),
      tMs: Ms,
    })
    .strict(),
  paper_switch: z.object({ break: BreakNo, from: z.enum(["light", "ideas"]), to: z.enum(["light", "ideas"]), tMs: Ms }).strict(),
  /** Additive: `lastViewed`, the page open when the choice was made; `position` of the chosen page's tab. */
  paper_choice: z
    .object({
      break: BreakNo,
      firstOpened: z.enum(["light", "ideas"]),
      lastViewed: z.enum(["light", "ideas"]),
      choice: z.enum(["light", "ideas"]),
      position: SideSchema,
      latencyMs: Ms,
    })
    .strict(),
  /** How long the picked page was read: until the player put the paper down, or the time for the items was over. */
  paper_read: z.object({ break: BreakNo, page: z.enum(["light", "ideas"]), ms: Ms, end: z.enum(["put_down", "time"]) }).strict(),
  puzzle_choice: z
    .object({
      break: BreakNo,
      puzzle: PuzzleTypeSchema,
      choice: z.enum(["simple", "intricate"]),
      position: SideSchema,
      latencyMs: Ms,
    })
    .strict(),
  /** Never scored. Additive: `end`, how it ended (the player's last step, by itself, or put down). */
  puzzle_end: z
    .object({ break: BreakNo, solved: z.boolean(), ms: Ms, end: z.enum(["solved", "opened_itself", "put_down"]) })
    .strict(),
  /** Covariate, at most one per second. `fare` 0: before the first fare. */
  wall_bounce: z.object({ fare: z.number().int().min(0).max(TAXI_FARES) }).strict(),
  /** Every change of the token counter. It never goes below zero. `fare` 0: before the first fare. */
  tokens_update: z
    .object({
      fare: z.number().int().min(0).max(TAXI_FARES),
      change: z.number().int(),
      /**
       * `fare`: what the passenger paid. `robin_payment`: Robin paid a bill of the driver's;
       * `robin_refund`: that was undone; `own_payment`: the driver paid the bill by hand.
       */
      reason: z.enum(["fare", "bonus_pickup", "voucher", "robin_payment", "robin_refund", "own_payment"]),
      total: Tokens,
    })
    .strict(),
  /** Batched at `config.pathSampleHz`: [ms since `from` (session time), x, y, speed, heading in degrees]. */
  path_sample: z
    .object({
      fare: z.number().int().min(0).max(TAXI_FARES),
      from: Ms,
      samples: z
        .array(z.tuple([z.number().int().min(0), z.number(), z.number(), z.number().min(0), z.number()]))
        .min(1)
        .max(600),
    })
    .strict(),
  /** One dispatch call that has nothing to do with any measure, mid-drive on busy fares. */
  dispatch_call: z.object({ fare: FareNo, id: TaxiIdSchema }).strict(),

  // Conscientiousness (v2 PRD §6)
  /**
   * The last part of every break, either one thing or the other: fill in the logbook now (the pinball
   * machine is closed for this break), or play pinball now and fill it in at the end of the shift. The
   * scored choice: now is 1, later 0, whatever is written afterwards. No answer in time: no event, and
   * the entry waits for the end of the shift.
   */
  logbook_choice: z.object({ break: BreakNo, choice: z.enum(["now", "later"]), position: SideSchema, latencyMs: Ms }).strict(),
  /** One page of the logbook is full. `ms`: since it was opened there; `fields`: how many were written there. */
  logbook_entry: z
    .object({ break: BreakNo, when: z.enum(["break", "shift_end"]), fields: z.number().int().min(1), ms: Ms })
    .strict(),
  /**
   * The end of that part. `choice`: null without an answer. `logbookDone`: all fields confirmed by then.
   * `compressedMs`: how much earlier the puzzle had to end so that the window kept its full time.
   */
  logbook_window: z
    .object({
      break: BreakNo,
      choice: z.enum(["now", "later"]).nullable(),
      logbookDone: z.boolean(),
      fieldsConfirmed: Count,
      logbookMs: Ms,
      pinballMs: Ms,
      nowPosition: SideSchema,
      windowMs: Ms,
      compressedMs: Ms,
    })
    .strict(),
  litter_offer: z.object({ fare: FareNo }).strict(),
  litter_cleaned: z.object({ fare: FareNo, latencyMs: Ms }).strict(),
  item_offer: z.object({ fare: FareNo, item: ItemSchema, office: TaxiIdSchema }).strict(),
  /**
   * Which of the two GPS lines to the next pickup the player took: `other` is any other street. Seen when
   * the cab has entered it. Not a scored choice of route; what counts is `item_returned`.
   */
  item_line: z
    .object({ fare: FareNo, office: TaxiIdSchema, line: z.enum(["direct", "via_office", "other"]), latencyMs: Ms })
    .strict(),
  /** The cab passed the office with the item in it. `detourMs`: since the drop-off. */
  item_returned: z.object({ fare: FareNo, item: ItemSchema, office: TaxiIdSchema, detourMs: Ms }).strict(),
  /**
   * The station came into view on a drive without a passenger, the tank about half full. `level`: the gauge,
   * 0 to 1. `fare`: the next one, or the one just delivered on the way to the diner.
   */
  fuel_offer: z.object({ fare: FareNo, station: TaxiIdSchema, level: z.number().min(0).max(1) }).strict(),
  fuel_refuel: z.object({ fare: FareNo, station: TaxiIdSchema, beforeWarning: z.boolean() }).strict(),
  /** Never refueled by the last drop-off. Nothing else comes of it. */
  fuel_warning: z.object({ fare: FareNo }).strict(),
  school_zone: z.object({ fare: FareNo, zone: TaxiIdSchema, limit: z.number().positive(), maxSpeed: z.number().min(0) }).strict(),

  // Agreeableness (v2 PRD §7)
  stranded_offer: z.object({ fare: FareNo, id: TaxiIdSchema, bonus: Tokens }).strict(),
  /** Driven past without the person ever having been on the screen: not met, so neither offer nor choice. */
  stranded_missed: z.object({ fare: FareNo, id: TaxiIdSchema }).strict(),
  /** Until 15 s after driving past, a lift can still be given: `turnedBack`, the cab came back for it. */
  stranded_choice: z
    .object({
      fare: FareNo,
      id: TaxiIdSchema,
      helped: z.boolean(),
      turnedBack: z.boolean(),
      tokensForgone: Tokens,
      latencyMs: Ms,
    })
    .strict(),
  /** `reason`: why the passenger is short, one of three (data/short-of-money.json). */
  short_offer: z.object({ fare: FareNo, short: Tokens, reason: TaxiIdSchema, acceptPosition: SideSchema }).strict(),
  short_choice: z
    .object({ fare: FareNo, choice: z.enum(["accept", "insist"]), tokensForgone: Tokens, position: SideSchema, latencyMs: Ms })
    .strict(),
  voucher_offer: z.object({ break: BreakNo, tokens: Tokens, givePosition: SideSchema }).strict(),
  voucher_choice: z
    .object({ break: BreakNo, choice: z.enum(["give", "keep"]), tokensForgone: Tokens, position: SideSchema, latencyMs: Ms })
    .strict(),
  cutoff_offer: z.object({ fare: FareNo, wavePosition: SideSchema }).strict(),
  /** `none`: no reply within the prompt's 3 s; counts as missing. */
  cutoff_choice: z
    .object({
      fare: FareNo,
      choice: z.enum(["honk", "wave", "none"]),
      position: SideSchema.nullable(),
      latencyMs: Ms.nullable(),
    })
    .strict(),

  // Neuroticism (v2 PRD §8)
  message_shown: z
    .object({
      fare: FareNo,
      valence: z.enum(["threat", "hope"]),
      pair: TaxiIdSchema,
      landmark: TaxiIdSchema,
      textId: TaxiIdSchema,
    })
    .strict(),
  /** `early`: the ride ended before the message's time was up. */
  message_resolve: z
    .object({
      fare: FareNo,
      textId: TaxiIdSchema,
      outcome: z.enum(["line", "slow_stretch", "fast_lane"]),
      early: z.boolean(),
    })
    .strict(),
  traffic_map_open: z.object({ fare: FareNo, source: z.enum(["key", "click"]) }).strict(),
  traffic_map_close: z.object({ fare: FareNo, source: z.enum(["key", "click", "stop"]), openMs: Ms }).strict(),
  setback_start: z.object({ fare: FareNo, type: z.enum(["jam", "flat"]), plannedMs: Ms }).strict(),
  /**
   * Logged with the first driving input after the release (or 10 s later). `keyPresses`: all driving
   * keys pressed while stuck; `pressesPerS`: second by second. `recoveryMs`: from the release to that
   * input; 0 when a key was already held; null: none within 10 s.
   */
  setback_end: z
    .object({
      fare: FareNo,
      type: z.enum(["jam", "flat"]),
      durationMs: Ms,
      keyPresses: Count,
      pressesPerS: z.array(Count).max(20),
      recoveryMs: Ms.nullable(),
    })
    .strict(),

  // Extraversion (v2 PRD §9)
  shared_offer: z.object({ fare: FareNo, groupPosition: SideSchema }).strict(),
  shared_choice: z.object({ fare: FareNo, choice: z.enum(["group", "solo"]), position: SideSchema, latencyMs: Ms }).strict(),
  seat_choice: z.object({ break: BreakNo, choice: z.enum(["counter", "booth"]), position: SideSchema, latencyMs: Ms }).strict(),
  cb_toggle: z.object({ on: z.boolean(), source: z.enum(["key", "click"]) }).strict(),
  /** A driver asked something. `listening`: the channel was on, so the replies could be seen. */
  cb_question: z.object({ fare: FareNo, question: TaxiIdSchema, listening: z.boolean() }).strict(),
  cb_reply: z
    .object({
      fare: FareNo,
      question: TaxiIdSchema,
      reply: z.number().int().min(0).max(2).nullable(),
      latencyMs: Ms.nullable(),
    })
    .strict(),
  smalltalk_offer: z.object({ fare: FareNo, id: TaxiIdSchema, askPosition: SideSchema }).strict(),
  /** `none`: the prompt went away unanswered; counts as missing. */
  smalltalk_choice: z
    .object({
      fare: FareNo,
      id: TaxiIdSchema,
      choice: z.enum(["askBack", "close", "none"]),
      position: SideSchema.nullable(),
      latencyMs: Ms.nullable(),
    })
    .strict(),
  harbor_choice: z.object({ choice: z.enum(["join", "home"]), position: SideSchema, latencyMs: Ms }).strict(),
  /** A break ends when its items are done and the last window is over: after `config.breakMs` at most (break 2 waits for Robin's setup). `reached`: the last item on the counter before the window. */
  break_end: z.object({ break: BreakNo, durationMs: Ms, reached: TaxiIdSchema }).strict(),

  // Robin, the delegation layer (v3 PRD §8). A construct of its own: nothing here is a Big Five measure.
  robin_install: z.object({ script: RobinVersionSchema }).strict(),
  robin_setup_shown: z.object({ break: BreakNo, optionOrder: RobinOptionOrder }).strict(),
  /** `durationMs`: how long the screen was open. The break waits for it. */
  robin_setup_confirm: RobinSettingsSchema.extend({ optionOrder: RobinOptionOrder, durationMs: Ms }).strict(),
  /** Break 3: the settings were opened, whether or not anything was changed then. */
  robin_settings_open: z.object({ break: BreakNo }).strict(),
  robin_settings_change: z
    .object({ break: BreakNo, before: RobinSettingsSchema, after: RobinSettingsSchema, durationMs: Ms })
    .strict(),
  /**
   * A scored event began. `load` is the script's; `fare` is where it was planned. `lateMs`: how much later
   * than planned, because something else was going on. The situation as it was, whatever the fare's label
   * says: `passenger`, was one in the cab; `traffic`, how many other vehicles were within
   * `config.robin.trafficRadius` of it.
   */
  robin_event_shown: z
    .object({
      id: TaxiIdSchema,
      n: z.number().int().min(1).max(12),
      fare: FareNo,
      load: z.enum(["calm", "busy"]),
      cell: RobinCellSchema,
      half: RobinHalfSchema,
      mode: z.enum(["question", "done"]),
      settingsSnapshot: RobinRuleSchema,
      lateMs: Ms,
      passenger: z.boolean(),
      traffic: z.number().int().min(0),
    })
    .strict(),
  /** `attempt` 2: asked again at the next stop. `keyOrder`: what keys 1, 2 and 3 meant. */
  robin_response: z
    .object({
      id: TaxiIdSchema,
      response: z.enum(["go", "draft", "self", "none"]),
      latencyMs: Ms,
      keyOrder: z.array(z.enum(["go", "draft", "self"])).length(3),
      attempt: z.number().int().min(1).max(2),
    })
    .strict(),
  /** `none`: neither, until the draft closed; then the setting for no answer decides. */
  robin_draft: z.object({ id: TaxiIdSchema, decision: z.enum(["approve", "reject", "none"]), dwellMs: Ms }).strict(),
  /**
   * Done by hand at a stop. `choice`: `paid`, or which of the two texts (`draft`: the one Robin would have
   * sent), and on which side the `draft` was.
   */
  robin_selfhandle: z
    .object({
      id: TaxiIdSchema,
      choice: z.enum(["paid", "draft", "other"]),
      draftPosition: SideSchema.nullable(),
      durationMs: Ms,
    })
    .strict(),
  robin_detail_open: z.object({ id: TaxiIdSchema, dwellMs: Ms }).strict(),
  robin_undo: z.object({ id: TaxiIdSchema, msSinceAction: Ms, refunded: Tokens }).strict(),
  /** Logged when the tray closes. */
  robin_tray_open: z
    .object({
      duringDriving: z.boolean(),
      fare: z.number().int().min(0).max(TAXI_FARES),
      dwellMs: Ms,
      source: z.enum(["key", "click"]),
    })
    .strict(),
  /** Robin told the player about an action. `delayMs`: since the action. */
  robin_report_popup: z.object({ id: TaxiIdSchema, delayMs: Ms }).strict(),
  /** One per mistake, when it is settled: caught in time, or not. */
  robin_mistake: z.object({ id: TaxiIdSchema, caught: z.boolean(), how: z.enum(["undo", "reject", "self", "none"]) }).strict(),
  robin_keep: z.object({ keep: z.boolean(), latencyMs: Ms, buttonOrder: z.array(z.enum(["keep", "remove"])).length(2) }).strict(),
  robin_wtp: z
    .object({
      wouldKeepAt20: z.boolean(),
      tokens: Tokens,
      latencyMs: Ms,
      buttonOrder: z.array(z.enum(["yes", "no"])).length(2),
    })
    .strict(),
  /** The two unscored tasks of the last fare. `nobody`: neither did it (no answer, or rejected). */
  robin_fare10_task: z.object({ task: TaxiIdSchema, by: z.enum(["robin", "player", "nobody"]), durationMs: Ms }).strict(),

  // ---- shared
  idle_start: Empty,
  idle_end: Empty,
  visibility_change: z.object({ visible: z.boolean() }).strict(),
  /** The player turned a sound channel on or off (covariate). */
  sound_toggle: z.object({ channel: z.enum(SOUND_CHANNELS), on: z.boolean() }).strict(),
  /** Median frame rate over a window of active play (covariate; packages/measurement/src/perf.ts). */
  perf_sample: z
    .object({ medianFps: z.number().min(0), frames: z.number().int().min(1), windowMs: z.number().int().min(1) })
    .strict(),
  /** "stopped": the player chose Stop in the pause menu (wind traveller PRD §12.6), a normal end. */
  session_end: z
    .object({
      reason: z.enum(["finish", "pagehide", "stopped"]),
      totalMs: Ms,
      activeMs: Ms,
      /** First Shift only: the tokens on the counter (without the tip pool) and the fares delivered. */
      tokens: z.number().int().min(0).optional(),
      faresCompleted: z.number().int().min(0).optional(),
    })
    .strict(),
} as const;

export type EventType = keyof typeof PayloadSchemas;
export const EVENT_TYPES = Object.keys(PayloadSchemas) as EventType[];
export type PayloadFor<T extends EventType> = z.infer<(typeof PayloadSchemas)[T]>;

/** Events every location logs (shared measurement layer). */
export const SHARED_EVENT_TYPES = [
  "session_start",
  "device_info",
  "consent_given",
  "phase_enter",
  "phase_exit",
  "idle_start",
  "idle_end",
  "visibility_change",
  "session_end",
  // measurement primitives any location may use (introduced by the festival, reused by the kite)
  "opportunity_encountered",
  "position_sample",
  // covariates every location logs: sound settings and rendering quality
  "sound_toggle",
  "perf_sample",
] as const satisfies readonly EventType[];

/** Events that a few locations log, each in its own way (`modeConsistencyProblem` checks the mode). */
export const EVENT_OWNERS: Partial<Record<EventType, readonly Module[]>> = {
  phase_start: ["festival", "taxi"],
  svo_item_shown: ["festival", "taxi"],
  svo_item_answer: ["festival", "taxi"],
  svo_paid_item: ["festival", "taxi"],
  pause_open: ["kite", "taxi"],
  pause_close: ["kite", "taxi"],
};

export const WORKSHOP_EVENT_TYPES = [
  "station_enter",
  "station_leave",
  "step_complete",
  "tool_pickup",
  "tool_drop",
  "tin_toggle",
  "scrap_spawn",
  "scrap_clear",
  "paint_choice",
  "test_pressed",
  "snapshot",
  "festival_start",
  "commitment_offer",
  "commitment_response",
  "commitment_step",
  "commitment_fulfilled",
  "sanding_cue",
  "sanding_stroke",
  "trainset_arrive",
  "trainset_enter",
  "trainset_exit",
  "trainset_action",
  "planning_aid_open",
  "planning_aid_close",
  "ridge_move",
] as const satisfies readonly EventType[];

export const FESTIVAL_EVENT_TYPES = [
  "phase_start",
  "boat_customize",
  "sail_to",
  "dock_arrive",
  "dock_leave",
  "activity_spot_choose",
  "activity_complete",
  "contact_initiate",
  "companion_join",
  "companion_leave",
  "invitation_offer",
  "invitation_response",
  "group_decision_offer",
  "group_decision_response",
  "group_follow",
  "float_test_offer",
  "float_test_response",
  "lantern_piece",
  "lantern_complete",
  "making_end",
  "finale_position",
  "quiet_complete",
  "activity_leave",
  "svo_item_shown",
  "svo_item_answer",
  "svo_paid_item",
  "delivery_menu_shown",
  "delivery_choice",
  "delivery_complete",
  "delivery_rest_end",
  "canal_lit",
  "bonus_summary",
] as const satisfies readonly EventType[];

export const KITE_EVENT_TYPES = [
  "kite_design",
  "landscape_enter",
  "landscape_leave",
  "landscape_overtime",
  "viewpoint_move",
  "kite_target",
  "photo_snap",
  "album_open",
  "album_close",
  "weather_card_open",
  "weather_card_close",
  "event_cue",
  "event_resolve",
  "interruption_start",
  "interruption_end",
  "interruption_input",
  "window_mark",
  "checkin_shown",
  "checkin_response",
  "cursor_batch",
  "cursor_consent",
  "pointer_hint",
  "postcard_shown",
  "pause_open",
  "pause_close",
] as const satisfies readonly EventType[];

export const TAXI_EVENT_TYPES = [
  "cab_choice",
  "dash_choice",
  "radio_start",
  "radio_change",
  "radio_air",
  "sound_state",
  "fare_start",
  "fare_end",
  "route_offer",
  "route_choice",
  "dish_offer",
  "dish_choice",
  "jukebox_offer",
  "jukebox_choice",
  "paper_view",
  "paper_click",
  "paper_switch",
  "paper_choice",
  "paper_read",
  "puzzle_choice",
  "puzzle_end",
  "wall_bounce",
  "tokens_update",
  "path_sample",
  "dispatch_call",
  "logbook_choice",
  "logbook_entry",
  "logbook_window",
  "litter_offer",
  "litter_cleaned",
  "item_offer",
  "item_line",
  "item_returned",
  "fuel_offer",
  "fuel_refuel",
  "fuel_warning",
  "school_zone",
  "stranded_offer",
  "stranded_missed",
  "stranded_choice",
  "short_offer",
  "short_choice",
  "voucher_offer",
  "voucher_choice",
  "cutoff_offer",
  "cutoff_choice",
  "message_shown",
  "message_resolve",
  "traffic_map_open",
  "traffic_map_close",
  "setback_start",
  "setback_end",
  "shared_offer",
  "shared_choice",
  "seat_choice",
  "cb_toggle",
  "cb_question",
  "cb_reply",
  "smalltalk_offer",
  "smalltalk_choice",
  "harbor_choice",
  "break_end",
  "robin_install",
  "robin_setup_shown",
  "robin_setup_confirm",
  "robin_settings_open",
  "robin_settings_change",
  "robin_event_shown",
  "robin_response",
  "robin_draft",
  "robin_selfhandle",
  "robin_detail_open",
  "robin_undo",
  "robin_tray_open",
  "robin_report_popup",
  "robin_mistake",
  "robin_keep",
  "robin_wtp",
  "robin_fare10_task",
] as const satisfies readonly EventType[];

/** Which location may log each event type ("shared": any). */
export function moduleOfEventType(type: EventType): Module | "shared" {
  if ((SHARED_EVENT_TYPES as readonly string[]).includes(type)) return "shared";
  if ((WORKSHOP_EVENT_TYPES as readonly string[]).includes(type)) return "workshop";
  if ((FESTIVAL_EVENT_TYPES as readonly string[]).includes(type)) return "festival";
  if ((KITE_EVENT_TYPES as readonly string[]).includes(type)) return "kite";
  if ((TAXI_EVENT_TYPES as readonly string[]).includes(type)) return "taxi";
  return "museum";
}

const envelopeBase = {
  v: z.literal(EVENT_SCHEMA_VERSION),
  studyId: SafeIdSchema,
  participantId: z
    .string()
    .min(1)
    .max(128)
    // printable characters only: no control characters
    .regex(/^[^\p{Cc}]+$/u, "must not contain control characters"),
  sessionId: z.uuid(),
  mode: EnvelopeModeSchema,
  seq: z.number().int().min(0),
  t: Ms,
  wall: z.iso.datetime(),
};

function envelopeFor<T extends EventType>(type: T) {
  return z
    .object({
      ...envelopeBase,
      type: z.literal(type),
      payload: PayloadSchemas[type],
    })
    .strict();
}

/**
 * Mode, event type, `session_start.module` and phase must belong to the same location: a museum
 * event never carries mode "W", a workshop event never carries A/B/C.
 */
export function modeConsistencyProblem(e: { mode: EnvelopeMode; type: EventType; payload: unknown }): string | null {
  const module = moduleOfMode(e.mode);
  // phase_start: the festival's and the taxi's, each with its own phases
  if (e.type === "phase_start") {
    const phase = (e.payload as { phase: string }).phase;
    const taxiPhase = (TAXI_STAGE_PHASES as readonly string[]).includes(phase);
    if ((module !== "festival" && module !== "taxi") || taxiPhase !== (module === "taxi"))
      return `phase_start ${phase} does not belong to ${module} (mode ${e.mode}; a festival or taxi event)`;
    const { index, spotOrder } = e.payload as { index?: number; spotOrder?: unknown };
    if (module === "taxi" ? index === undefined || spotOrder !== undefined : index !== undefined)
      return `phase_start fields do not match ${module}`;
    return null;
  }
  const owner = moduleOfEventType(e.type);
  if (owner !== "shared" && owner !== module && !EVENT_OWNERS[e.type]?.includes(module))
    return `${e.type} is a ${owner} event but mode ${e.mode} is ${module}`;
  const p = e.payload as { module?: Module; phase?: Phase };
  if (e.type === "session_start" && (p.module ?? "museum") !== module) {
    return `session_start.module ${p.module ?? "(none: museum)"} does not match mode ${e.mode}`;
  }
  if ((e.type === "phase_enter" || e.type === "phase_exit") && p.phase && !PHASES_BY_MODULE[module].includes(p.phase)) {
    return `phase ${p.phase} is not a ${module} phase`;
  }
  return null;
}

export const GameEventSchema = z
  .discriminatedUnion(
    "type",
    EVENT_TYPES.map((type) => envelopeFor(type)) as unknown as [
      ReturnType<typeof envelopeFor>,
      ...ReturnType<typeof envelopeFor>[],
    ],
  )
  .superRefine((e, ctx) => {
    const problem = modeConsistencyProblem(e as { mode: EnvelopeMode; type: EventType; payload: unknown });
    if (problem) ctx.addIssue({ code: "custom", message: problem, path: ["mode"] });
  });

export interface GameEvent<T extends EventType = EventType> {
  v: typeof EVENT_SCHEMA_VERSION;
  studyId: string;
  participantId: string;
  sessionId: string;
  mode: EnvelopeMode;
  seq: number;
  t: number;
  wall: string;
  type: T;
  payload: PayloadFor<T>;
}

/** Any event (a union over all types, so `type` narrows `payload`). */
export type AnyGameEvent = { [T in EventType]: GameEvent<T> }[EventType];

export function validateEvent(event: unknown): { ok: true; event: AnyGameEvent } | { ok: false; error: string } {
  const r = GameEventSchema.safeParse(event);
  if (r.success) return { ok: true, event: r.data as AnyGameEvent };
  return { ok: false, error: z.prettifyError(r.error) };
}

/** Body shape of POST /events. Events are validated one by one by the server, so they are unknown here. */
export const EventBatchSchema = z.object({ events: z.array(z.unknown()).min(1).max(500) });
