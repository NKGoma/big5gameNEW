import { z } from "zod";

/** Identifiers that end up in file paths on the server must be path-safe. */
export const SafeIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, "must match [A-Za-z0-9_-]{1,64}");

export const ModeSchema = z.enum(["A", "B", "C"]);
export type Mode = z.infer<typeof ModeSchema>;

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
