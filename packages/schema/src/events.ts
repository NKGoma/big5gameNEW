import { z } from "zod";
import { ModeSchema, ResearchConfigSchema, SafeIdSchema } from "./config.ts";

export const EVENT_SCHEMA_VERSION = 1 as const;

export const PHASES = ["intro", "rating", "museum", "opening", "walkthrough", "end"] as const;
export const PhaseSchema = z.enum(PHASES);
export type Phase = z.infer<typeof PhaseSchema>;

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

/** One zod schema per event type. Payloads are strict: unknown keys are errors. */
export const PayloadSchemas = {
  session_start: z
    .object({
      seed: z.number().int().min(0),
      appVersion: z.string(),
      manifestVersion: z.string(),
      config: ResearchConfigSchema,
    })
    .strict(),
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
  idle_start: Empty,
  idle_end: Empty,
  visibility_change: z.object({ visible: z.boolean() }).strict(),
  session_end: z.object({ reason: z.enum(["finish", "pagehide"]), totalMs: Ms, activeMs: Ms }).strict(),
} as const;

export type EventType = keyof typeof PayloadSchemas;
export const EVENT_TYPES = Object.keys(PayloadSchemas) as EventType[];
export type PayloadFor<T extends EventType> = z.infer<(typeof PayloadSchemas)[T]>;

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
  mode: ModeSchema,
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

export const GameEventSchema = z.discriminatedUnion(
  "type",
  EVENT_TYPES.map((type) => envelopeFor(type)) as unknown as [
    ReturnType<typeof envelopeFor>,
    ...ReturnType<typeof envelopeFor>[],
  ],
);

export interface GameEvent<T extends EventType = EventType> {
  v: typeof EVENT_SCHEMA_VERSION;
  studyId: string;
  participantId: string;
  sessionId: string;
  mode: "A" | "B" | "C";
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
