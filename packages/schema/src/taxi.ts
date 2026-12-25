import { z } from "zod";
import { DeviceClassSchema, SafeIdSchema } from "./config.ts";

/**
 * First Shift (taxi), Openness prototype (docs/first-shift-openness-PRD.md). The player drives
 * eight fares through a small seaside city and takes four breaks at the diner. Every measured
 * choice has a more open option (1) and another (0); both give the same feedback, time and progress.
 */
export const TaxiModeSchema = z.literal("T");

export const RADIO_STATIONS = ["pop", "rock", "jazz", "classical", "folk", "talk", "off"] as const;
export const RadioStationSchema = z.enum(RADIO_STATIONS);
export type RadioStation = z.infer<typeof RadioStationSchema>;

export const TAXI_STAGE_PHASES = ["car_lot", "fare", "break", "end"] as const;
export type TaxiStagePhase = (typeof TAXI_STAGE_PHASES)[number];

export const TAXI_FARES = 8;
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
  /** Eight fares; the street map holds exactly eight matched routes. */
  fares: z.literal(TAXI_FARES),
  /** A break after the drop-off of these fares (the diner legs of the street map: 1, 3, 6, 8). */
  breaksAfterFares: z.tuple([z.literal(1), z.literal(3), z.literal(6), z.literal(8)]),
  /** Both puzzle boxes open by themselves after this long at most. */
  puzzleMaxMs: z.number().int().positive().max(60_000),
  /** The two routes of a fare may differ by this share of their length at most. */
  routeLengthTolerance: z.number().positive().max(0.05),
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
