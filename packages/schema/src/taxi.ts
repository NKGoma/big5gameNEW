import { z } from "zod";
import { DeviceClassSchema, SafeIdSchema } from "./config.ts";

/**
 * First Shift (taxi), all five traits (docs/first-shift-big5-PRD.md, on top of the Openness
 * prototype, docs/first-shift-openness-PRD.md). The player drives ten fares through a small seaside
 * city and takes four breaks at the diner. What happens when is in `data/shift-script.json`.
 */
export const TaxiModeSchema = z.literal("T");

export const RADIO_STATIONS = ["pop", "rock", "jazz", "classical", "folk", "talk", "off"] as const;
export const RadioStationSchema = z.enum(RADIO_STATIONS);
export type RadioStation = z.infer<typeof RadioStationSchema>;

export const TAXI_STAGE_PHASES = ["car_lot", "fare", "break", "logbook", "tip_pool", "harbor", "end"] as const;
export type TaxiStagePhase = (typeof TAXI_STAGE_PHASES)[number];

export const TAXI_FARES = 10;
export const TAXI_BREAKS = 4;

/** Which side a chosen option was on (left/right order is seeded per participant). */
export const SideSchema = z.enum(["left", "right"]);
export type Side = z.infer<typeof SideSchema>;

export const KnownNewSchema = z.enum(["known", "new"]);
export type KnownNew = z.infer<typeof KnownNewSchema>;

export const CabSchema = z.enum(["plain", "mural"]);
export type Cab = z.infer<typeof CabSchema>;
export const DashItemSchema = z.enum(["dice", "dragon"]);
export type DashItem = z.infer<typeof DashItemSchema>;

/** `research.config.json` of the taxi (PRD §8). */
export const TaxiConfigSchema = z.object({
  mode: TaxiModeSchema,
  studyId: SafeIdSchema,
  consentVersion: z.string().min(1),
  showConsent: z.boolean(),
  /** Ten fares; the street map holds the matched routes of exactly these. The breaks are in the script. */
  fares: z.literal(TAXI_FARES),
  /** How long a question on the way stays open: small talk and the drivers' channel; the driver who cut in. */
  promptMs: z.number().int().positive(),
  cutoffPromptMs: z.number().int().positive(),
  /** Both puzzle boxes open by themselves after this long at most. */
  puzzleMaxMs: z.number().int().positive().max(45_000),
  /** The two routes of a fare may differ by this share of their length at most. */
  routeLengthTolerance: z.number().positive().max(0.05),
  /** First Shift v2 (docs/first-shift-big5-PRD.md §14). What happens when is in `script`, not here. */
  script: z.literal("data/shift-script.json"),
  /** The longest breaks 1 to 4 can take: each moves on as soon as its items are done (v3 PRD §2, as amended). */
  breakMs: z.array(z.number().int().min(60_000)).length(TAXI_BREAKS),
  /** The last part of breaks 1 to 4: the logbook now, or pinball now and the logbook at the end of the shift. */
  logbookWindowMs: z.array(z.number().int().positive()).length(TAXI_BREAKS),
  tokensPerFare: z.number().int().positive(),
  /** What a token is worth in euros. TO VERIFY. */
  tokenEuro: z.number().positive(),
  strandedBonus: z.number().int().positive(),
  shortOfMoney: z.number().int().positive(),
  voucherTokens: z.number().int().positive(),
  /** Map openings are counted this long before and after a message; then the message resolves. */
  messageWindowMs: z.number().int().positive(),
  /** How long the cab stands still. No setback lasts longer than 15 s (GUARDRAILS.md). */
  setbackMs: z.object({ jam: z.number().int().positive().max(15_000), flat: z.number().int().positive().max(15_000) }),
  pathSampleHz: z.number().positive().max(60),
  driving: z.object({
    /** Slowing down by at least this much counts as a hard brake (px/s²; full brake 820). TO VERIFY. */
    hardBrakeDecel: z.number().positive(),
    /** The cab turned by at least this much one way, then the other way: one steering reversal. TO VERIFY. */
    steeringReversalDeg: z.number().positive(),
    /** Set to true once the thresholds are settled after the pilot. */
    confirmed: z.boolean(),
  }),
  /** Robin, the phone assistant (docs/first-shift-v3-robin-PRD.md). */
  robin: z
    .object({
      /** How long a question stays open. TO VERIFY. */
      answerMs: z.number().int().positive(),
      /** The draft stays open this long; then it counts as not answered. */
      draftMs: z.number().int().positive(),
      /** A task done by hand takes this long, whatever is picked. */
      byHandMs: z.number().int().positive(),
      /** The break's last window is kept free: Robin is installed and set up this long before it at the latest. */
      installReserveMs: z.number().int().positive(),
      setupReserveMs: z.number().int().positive(),
      /** Break 3 becomes longer by the settings, but not by more than this. */
      settingsMaxMs: z.number().int().positive(),
      /** Vehicles this near to the cab (px) count as the traffic around it: about what the screen shows. TO VERIFY. */
      trafficRadius: z.number().positive(),
      wtpTokens: z.number().int().positive(),
      /** "counterbalanced": half of the participants get version A, half B (seeded). */
      script: z.enum(["counterbalanced", "A", "B"]),
    })
    .strict(),
  radioStations: z.array(RadioStationSchema).min(2),
  /** "counterbalanced": half start on Pop, half on Jazz, Classical or Folk (seeded); or a fixed station. */
  startStationPolicy: z.union([z.literal("counterbalanced"), RadioStationSchema]),
  idleThresholdMs: z.number().int().positive(),
  seedPolicy: z.enum(["participant", "session"]).default("participant"),
  /** Development only: the game runs this many times faster (`?speed=`); 1 in research. */
  timeScale: z.number().positive().max(100).default(1),
  allowedDevices: z.array(DeviceClassSchema).min(1),
  logEndpoint: z.string(),
  allowedOrigins: z.array(z.string()).default([]),
  completionRedirectUrl: z.string(),
});
export type TaxiConfig = z.infer<typeof TaxiConfigSchema>;

const Text = z.string().min(1);
export const TextId = z.string().regex(/^[a-z0-9_]{1,48}$/);

/** `data/radio.json`: the tracks of each station (files under public/audio). */
export const RadioFileSchema = z
  .object({
    note: Text,
    stations: z.array(
      z
        .object({
          id: RadioStationSchema,
          label: Text,
          tracks: z.array(z.object({ id: TextId, file: Text, seconds: z.number().positive(), source: Text }).strict()),
        })
        .strict(),
    ),
  })
  .strict();
export type RadioFile = z.infer<typeof RadioFileSchema>;
