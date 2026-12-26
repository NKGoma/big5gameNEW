import { z } from "zod";
import { DeviceClassSchema, SafeIdSchema } from "./config.ts";

/**
 * Wind Traveller (Kite Island), Neuroticism (wind traveller PRD). The player designs a kite, flies
 * it from viewpoints on three landscapes, and photographs six wonders for an album; scripted weather events
 * (identical for everyone) supply mild, matched ambiguity.
 */

/** Wind Traveller has one mode; the version (A or B) is in the config and in session_start. */
export const KiteModeSchema = z.literal("K");

export const LANDSCAPES = ["meadow", "coast", "summit"] as const;
export const LandscapeSchema = z.enum(LANDSCAPES);
export type Landscape = z.infer<typeof LandscapeSchema>;

/** Three viewpoints per landscape (PRD §5.3), equally beautiful. */
export const VIEWPOINTS = [0, 1, 2] as const;
export const ViewpointSchema = z.union([z.literal(0), z.literal(1), z.literal(2)]);
export type Viewpoint = z.infer<typeof ViewpointSchema>;

/** Version A: the pure game; version B: the same game plus emotion check-ins (PRD §7). */
export const KiteVersionSchema = z.enum(["A", "B"]);
export type KiteVersion = z.infer<typeof KiteVersionSchema>;

/** Main sequences S1/S2 (counterbalanced) and retest sequences R1/R2 (PRD §6.3). */
export const SEQUENCE_IDS = ["S1", "S2", "R1", "R2"] as const;
export const SequenceIdSchema = z.enum(SEQUENCE_IDS);
export type SequenceId = z.infer<typeof SequenceIdSchema>;

// ---------- kite design (PRD §5.1) ----------

export const KITE_SHAPES = ["diamond", "delta", "box", "bird"] as const;
export const KITE_COLORS = ["coral", "saffron", "leaf", "sky", "indigo", "plum", "rose", "cream"] as const;
export const KITE_TAILS = ["ribbons", "bows", "streamer"] as const;
export const KITE_PATTERNS = ["plain", "stripes", "dots", "sun"] as const;

export const KiteDesignSchema = z
  .object({
    shape: z.enum(KITE_SHAPES),
    /** Main color, then accent color. */
    colors: z.tuple([z.enum(KITE_COLORS), z.enum(KITE_COLORS)]),
    tail: z.enum(KITE_TAILS),
    pattern: z.enum(KITE_PATTERNS),
  })
  .strict();
export type KiteDesign = z.infer<typeof KiteDesignSchema>;

export const DEFAULT_KITE: KiteDesign = { shape: "diamond", colors: ["coral", "cream"], tail: "ribbons", pattern: "plain" };

// ---------- configuration (PRD §11) ----------

export const KiteConfigSchema = z.object({
  mode: KiteModeSchema,
  studyId: SafeIdSchema,
  /**
   * "A" or "B" for every participant, or "randomized": seeded per participant (PRD §7,
   * "random between participants"). Default "A" as in PRD §11; a study comparing the versions
   * sets "randomized" (TO VERIFY).
   */
  version: z.enum(["A", "B", "randomized"]),
  /** "counterbalanced": S1 or S2 seeded per participant (R1 or R2 when `retest`); or a fixed id. */
  sequencePolicy: z.union([z.literal("counterbalanced"), SequenceIdSchema]),
  /** Test–retest subsample: the retest sequences R1/R2 (PRD §6.3; open question 5). */
  retest: z.boolean(),
  consentVersion: z.string().min(1),
  showConsent: z.boolean(),
  idleThresholdMs: z.number().int().positive(),
  /** Idle in a landscape: no input for this long while the kite is not gliding (PRD §5.2; default 45000). */
  kiteIdleMs: z.number().int().positive(),
  seedPolicy: z.enum(["participant", "session"]),
  /** Active time per landscape before "Travel on" appears (default 300000; TO VERIFY). */
  landscapeMs: z.number().int().positive(),
  /** Event windows (PRD §6.2; TO VERIFY after the feasibility pilot). */
  baselineMs: z.number().int().positive(),
  resolutionMs: z.number().int().positive(),
  interruptionMs: z.number().int().positive().max(8_000),
  recoveryMs: z.number().int().positive(),
  /** Cursor samples per second (PRD §9; default 30). */
  cursorHz: z.number().int().min(1).max(60),
  /**
   * Development only: the landscape clock runs this many times faster (`?speed=` in debug-capable
   * builds; 1 in research, check-deploy refuses anything else). The event windows scale with it.
   */
  timeScale: z.number().positive().max(100).default(1),
  allowedDevices: z.array(DeviceClassSchema).min(1),
  logEndpoint: z.string(),
  allowedOrigins: z.array(z.string()),
  completionRedirectUrl: z.string(),
});
export type KiteConfig = z.infer<typeof KiteConfigSchema>;

// ---------- weather events and sequences (PRD §6) ----------

/** Neutral uncertainty, setback uncertainty, brief interruption (unannounced when on its own). */
export const KiteEventTypeSchema = z.enum(["NU", "SU", "BI"]);
export type KiteEventType = z.infer<typeof KiteEventTypeSchema>;
export const KiteOutcomeSchema = z.enum(["pleasant", "none", "calm", "interruption"]);
export type KiteOutcome = z.infer<typeof KiteOutcomeSchema>;

/** Text ids in data/weather-events.json (captions and weather-card lines). */
export const TextIdSchema = z.string().regex(/^[a-z0-9_]{1,48}$/);

/** How a cue is shown. NU and SU in a landscape share every parameter (PRD §6.1 matching rules). */
export const CuePresentationSchema = z
  .object({
    /**
     * The visible change in the sky: a drifting cloud bank (main sequences) or a soft band of mist
     * (retest sequences, PRD §6.3 "different visuals"); the same size and timing either way.
     */
    visual: z.enum(["clouds", "mist"]),
    /** Size of the change as a share of the sky. */
    size: z.number().positive().max(1),
    /** How long the change takes to come in (ms). */
    fadeInMs: z.number().int().positive(),
    /** How long the caption stays on screen (ms). */
    captionMs: z.number().int().positive(),
  })
  .strict();
export type CuePresentation = z.infer<typeof CuePresentationSchema>;

export const SequenceEventSchema = z
  .object({
    eventId: z.string().regex(/^e\d{2}$/),
    landscape: LandscapeSchema,
    /** Landscape active-time (ms) at which the event begins: the cue, or an unannounced interruption. */
    onsetMs: z.number().int().min(0),
    type: KiteEventTypeSchema,
    /** NU: pleasant | none; SU: calm | interruption; BI (unannounced): interruption. */
    outcome: KiteOutcomeSchema,
    /** Caption and weather-card text ids for the cue (NU, SU) and the resolution. */
    cueText: TextIdSchema.nullable(),
    resolveText: TextIdSchema.nullable(),
    /** The weather card's line from the cue, and from the resolution, until the next update. */
    cueCard: TextIdSchema.nullable(),
    resolveCard: TextIdSchema.nullable(),
    /** The weather card's line when an announced interruption ends (null: unchanged). */
    endCard: TextIdSchema.nullable(),
  })
  .strict();
export type SequenceEvent = z.infer<typeof SequenceEventSchema>;

export const SequenceFileSchema = z
  .object({
    id: SequenceIdSchema,
    note: z.string(),
    /** Presentation shared by every NU and SU cue of the sequence. */
    presentation: CuePresentationSchema,
    /** The weather card's line at the start of each landscape. */
    landscapeCard: z.record(LandscapeSchema, TextIdSchema),
    events: z.array(SequenceEventSchema).min(1),
  })
  .strict();
export type SequenceFile = z.infer<typeof SequenceFileSchema>;

export const WeatherTextsFileSchema = z
  .object({
    note: z.string(),
    texts: z.record(TextIdSchema, z.string().min(1)),
  })
  .strict();
export type WeatherTextsFile = z.infer<typeof WeatherTextsFileSchema>;

// ---------- event payload pieces ----------

export const KiteWindowSchema = z.enum(["baseline", "cue", "interruption", "recovery"]);
export type KiteWindow = z.infer<typeof KiteWindowSchema>;
export const CheckinAtSchema = z.union([z.literal("start"), z.literal("end"), z.string().regex(/^e\d{2}$/)]);
/** 1 = not at all … 5 = very. */
export const RatingSchema = z.number().int().min(1).max(5);
