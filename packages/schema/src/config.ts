import { z } from "zod";

/** Identifiers that end up in file paths on the server must be path-safe. */
export const SafeIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, "must match [A-Za-z0-9_-]{1,64}");

/** Tiny Museum research modes (museum PRD §4). */
export const ModeSchema = z.enum(["A", "B", "C"]);
export type Mode = z.infer<typeof ModeSchema>;

/** Little Workshop has one mode (workshop PRD §9). */
export const WorkshopModeSchema = z.literal("W");

/** Lantern Night (the festival) has one mode and one session (redesign spec v2.0). */
export const FestivalModeSchema = z.literal("F");

/** The `mode` of the event envelope: any location's mode. */
export const EnvelopeModeSchema = z.enum(["A", "B", "C", "W", "F", "K", "T"]);
export type EnvelopeMode = z.infer<typeof EnvelopeModeSchema>;

/** The location (app) a session belongs to; logged in `session_start.module`. */
export const MODULES = ["museum", "workshop", "festival", "kite", "taxi"] as const;
export const ModuleSchema = z.enum(MODULES);
export type Module = z.infer<typeof ModuleSchema>;

export function moduleOfMode(mode: EnvelopeMode): Module {
  if (mode === "T") return "taxi";
  return mode === "W" ? "workshop" : mode === "F" ? "festival" : mode === "K" ? "kite" : "museum";
}

export const DeviceClassSchema = z.enum(["desktop", "mobile"]);
export type DeviceClass = z.infer<typeof DeviceClassSchema>;

export const RatingScaleSchema = z.object({
  points: z.number().int().min(2).max(11),
  question: z.string().min(1),
  /** Keys are scale values ("1", "4", "7"); only these points carry a text label. */
  anchors: z.record(z.string().regex(/^\d+$/), z.string().min(1)),
  showCounter: z.boolean(),
});
export type RatingScale = z.infer<typeof RatingScaleSchema>;

export const ResearchConfigSchema = z.object({
  mode: ModeSchema,
  studyId: SafeIdSchema,
  consentVersion: z.string().min(1),
  showConsent: z.boolean(),
  idleThresholdMs: z.number().int().positive(),
  seedPolicy: z.enum(["participant", "session"]),
  ratingScale: RatingScaleSchema,
  showPlaquesInWalkthrough: z.boolean(),
  allowedDevices: z.array(DeviceClassSchema).min(1),
  logEndpoint: z.string(),
  allowedOrigins: z.array(z.string()),
  completionRedirectUrl: z.string(),
});
export type ResearchConfig = z.infer<typeof ResearchConfigSchema>;

/** Optional workshop modules (workshop PRD §7), each a feature flag. */
export const WorkshopModulesSchema = z
  .object({
    commitments: z.boolean(),
    sanding: z.boolean(),
    trainSet: z.boolean(),
    planningAids: z.boolean(),
  })
  .strict();
export type WorkshopModules = z.infer<typeof WorkshopModulesSchema>;

/** Little Workshop `research.config.json` (workshop PRD §10). */
export const WorkshopConfigSchema = z.object({
  mode: WorkshopModeSchema,
  studyId: SafeIdSchema,
  consentVersion: z.string().min(1),
  showConsent: z.boolean(),
  idleThresholdMs: z.number().int().positive(),
  seedPolicy: z.enum(["participant", "session"]),
  modules: WorkshopModulesSchema,
  /** Self-Discipline observation window (TO VERIFY, default 180000). */
  disciplineWindowMs: z.number().int().positive(),
  /**
   * Strength of the one-time sanding cue (PRD §7.2, open question 3: TO VERIFY, pilot both).
   * "faint" (default) or "strong". Absent in older configs: "faint".
   */
  sandingGlow: z.enum(["faint", "strong"]).default("faint"),
  allowedDevices: z.array(DeviceClassSchema).min(1),
  logEndpoint: z.string(),
  allowedOrigins: z.array(z.string()),
  completionRedirectUrl: z.string(),
});
export type WorkshopConfig = z.infer<typeof WorkshopConfigSchema>;

/** Optional festival modules (festival PRD §5.4, §6.5): all P2, default off. */
export const FestivalModulesSchema = z
  .object({
    echoes: z.boolean(),
    compensation: z.boolean(),
    conflicts: z.boolean(),
  })
  .strict();
export type FestivalModules = z.infer<typeof FestivalModulesSchema>;

/**
 * Lantern Night `research.config.json` (redesign spec v2.0 §7; festival PRD §9 for the rest). One
 * session: making the lantern (Extraversion), the treasurer's boat (SVO) and lighting the canal
 * (prosocial deliveries).
 */
export const FestivalConfigSchema = z.object({
  mode: FestivalModeSchema,
  studyId: SafeIdSchema,
  consentVersion: z.string().min(1),
  showConsent: z.boolean(),
  idleThresholdMs: z.number().int().positive(),
  seedPolicy: z.enum(["participant", "session"]),
  /** Phase A, making the lantern: active ms until the treasurer's bell (TO VERIFY; default 540000). */
  makingMs: z.number().int().positive().default(540_000),
  /** Phase C, lighting the canal: active ms of deliveries (TO VERIFY; default 300000). */
  deliveryMs: z.number().int().positive().default(300_000),
  /** Pieces the lantern needs to float and glow (TO VERIFY; default 4). */
  piecesRequired: z.number().int().min(1).max(8).default(4),
  /** Pieces in all, the rest are decorations: one per source (default 8). */
  piecesMax: z.number().int().min(1).max(8).default(8),
  /** The float test: the same length whichever way it is done (default 30000). */
  floatTestMs: z.number().int().positive().default(30_000),
  /**
   * Length of the passive watching part of each activity (its closing scene: the lantern
   * glowing, the boat bobbing, the ducks), in ms. TO VERIFY after the feel playtest; default 30000.
   * Steps stay identical across spots at any value.
   */
  activityWatchMs: z.number().int().min(5_000).max(120_000).default(30_000),
  /**
   * Speed of the loaded delivery boat as a share of the sailing speed (TO VERIFY), set so that
   * near, canal and far docks take about 20, 35 and 50 s. Default 0.208.
   */
  cargoSpeedFactor: z.number().positive().max(1).default(0.208),
  /** Group decisions: wait before the group picks (default 6000). */
  groupDecisionWaitMs: z.number().int().positive(),
  /** Radius for "near others" in position samples, as a share of the map width (default 0.15). */
  proximityRadius: z.number().positive().max(1),
  /** Tokens to money (TO VERIFY). */
  tokenRate: z.union([z.literal("TO_VERIFY"), z.number().positive()]),
  /** How the rate reads in the bonus summary, e.g. "1 penny per token" (TO VERIFY with `tokenRate`). */
  tokenRateLabel: z.string().min(1).default("TO_VERIFY"),
  modules: FestivalModulesSchema,
  /**
   * Development only (additive): the phase clocks run this many times faster, so a playtest or
   * an e2e test can reach late moments quickly. Set by `?speed=` in debug-capable builds only;
   * 1 in research (check-deploy refuses anything else). Logged with the config.
   */
  timeScale: z.number().positive().max(100).default(1),
  allowedDevices: z.array(DeviceClassSchema).min(1),
  logEndpoint: z.string(),
  /** Base URL of `GET/PUT /profile/:studyId/:pid`. Unused since the one-session redesign (kept for the server). */
  profileEndpoint: z.string(),
  allowedOrigins: z.array(z.string()),
  completionRedirectUrl: z.string(),
});
export type FestivalConfig = z.infer<typeof FestivalConfigSchema>;

/**
 * Consent and debrief wording (`/public/consent.json`), supplied by the ethics board (TO VERIFY).
 * `version` must equal `research.config.json` `consentVersion`, so the logged version always
 * names the text that was shown.
 */
export const ConsentTextSchema = z
  .object({
    version: z.string().min(1),
    /** true while the wording is not final: shows a visible "to verify" note. */
    placeholder: z.boolean(),
    title: z.string().min(1),
    paragraphs: z.array(z.string().min(1)).min(1),
    /** An optional extra agreement shown as an unchecked checkbox (wind traveller: cursor recording, PRD §9). */
    optionalConsentLabel: z.string().min(1).optional(),
    agreeLabel: z.string().min(1),
    declineLabel: z.string().min(1),
    /** Shown on the end screen, after the session has ended. Empty: nothing extra is shown. */
    debrief: z.array(z.string().min(1)),
  })
  .strict();
export type ConsentText = z.infer<typeof ConsentTextSchema>;
