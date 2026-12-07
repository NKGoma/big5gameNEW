import type { ActivityId, Configuration } from "@little-worlds/schema";

/** One step of an activity: taps on one button, a choice among options, or a short scene to watch. */
export type StepDef =
  | { kind: "tap"; id: string; label: string; taps: number }
  | { kind: "choose"; id: string; label: string; options: readonly { id: string; label: string }[] }
  | { kind: "watch"; id: string; ms: number };

export interface ActivityDef {
  id: ActivityId;
  steps: readonly StepDef[];
  /** What the player ends with, the same in every configuration. */
  outcome: string;
}

/**
 * The F2 attractions (PRD §5.2): Lanterns, Boat pond, Picnic. Each is a fixed list of steps,
 * identical at the solo, companion and group spots (guardrail D1 1). Watch steps are the natural
 * pauses where a scheduled moment may appear.
 */
export const ACTIVITY_DEFS: readonly ActivityDef[] = [
  {
    id: "lanterns",
    steps: [
      { kind: "tap", id: "fold1", label: "Fold", taps: 3 },
      { kind: "watch", id: "crease1", ms: 4_000 },
      { kind: "tap", id: "fold2", label: "Fold", taps: 3 },
      { kind: "watch", id: "crease2", ms: 4_000 },
      { kind: "tap", id: "fold3", label: "Fold", taps: 3 },
      { kind: "watch", id: "crease3", ms: 4_000 },
      {
        kind: "choose",
        id: "pattern",
        label: "Pattern",
        options: [
          { id: "stars", label: "Stars" },
          { id: "waves", label: "Waves" },
          { id: "petals", label: "Petals" },
          { id: "dots", label: "Dots" },
        ],
      },
      { kind: "watch", id: "decorate", ms: 12_000 },
      { kind: "watch", id: "glow", ms: 28_000 },
    ],
    outcome: "a paper lantern",
  },
  {
    id: "boat_pond",
    steps: [
      { kind: "tap", id: "paddle_out", label: "Paddle", taps: 4 },
      { kind: "watch", id: "glide_out", ms: 9_000 },
      { kind: "tap", id: "turn", label: "Turn at the marker", taps: 1 },
      { kind: "watch", id: "turning", ms: 3_000 },
      { kind: "tap", id: "paddle_back", label: "Paddle", taps: 4 },
      { kind: "watch", id: "glide_back", ms: 9_000 },
      { kind: "watch", id: "bob", ms: 34_000 },
    ],
    outcome: "the toy boat back at the jetty",
  },
  {
    id: "picnic",
    steps: [
      { kind: "tap", id: "pour", label: "Pour tea", taps: 3 },
      { kind: "watch", id: "steam", ms: 5_000 },
      {
        kind: "choose",
        id: "snack",
        label: "Snack",
        options: [
          { id: "plum_cake", label: "Plum cake" },
          { id: "rice_ball", label: "Rice ball" },
          { id: "berries", label: "Berries" },
          { id: "sandwich", label: "Sandwich" },
        ],
      },
      { kind: "watch", id: "eat", ms: 10_000 },
      { kind: "watch", id: "ducks", ms: 28_000 },
      { kind: "tap", id: "crumbs", label: "Toss crumbs", taps: 2 },
      { kind: "watch", id: "ducks_eat", ms: 12_000 },
    ],
    outcome: "tea and a snack by the water",
  },
];

/** The attractions open on day 1 in this build (F4 adds Music, Painting, Railway). */
export const OPEN_ACTIVITIES: readonly ActivityId[] = ACTIVITY_DEFS.map((a) => a.id);

export function activityDef(id: ActivityId): ActivityDef {
  const d = ACTIVITY_DEFS.find((a) => a.id === id);
  if (!d) throw new Error(`activity ${id} is not built yet`);
  return d;
}

export function isOpenActivity(id: string): id is ActivityId {
  return (OPEN_ACTIVITIES as readonly string[]).includes(id);
}

/** Assumed time per tap and per choice, for the nominal duration only (the player sets the pace). */
export const TAP_MS = 700;
export const CHOOSE_MS = 3_000;

/** Companions' ambient life: one of 3 generic emotes, at fixed intervals (PRD §5.2). */
export const EMOTES = ["smile", "wave", "note"] as const;
export type Emote = (typeof EMOTES)[number];
export const EMOTE_EVERY_MS = 12_000;
export const EMOTE_SHOW_MS = 2_500;

/** The emote a seated companion shows `ms` into the activity (seat index staggers them), or null. */
export function emoteAt(ms: number, seat: number): Emote | null {
  const t = ms - seat * 4_000;
  if (t < EMOTE_EVERY_MS) return null;
  const k = Math.floor(t / EMOTE_EVERY_MS);
  if (t - k * EMOTE_EVERY_MS >= EMOTE_SHOW_MS) return null;
  return EMOTES[(k + seat) % EMOTES.length]!;
}

export interface ActivityPlan {
  activityId: ActivityId;
  steps: readonly StepDef[];
  /** Scripted watch time plus the nominal time for taps and choices. */
  nominalMs: number;
  outcome: string;
}

/**
 * What the player does at a spot. The configuration changes who sits nearby, never the plan: the
 * function ignores it on purpose, and activities.test.ts checks the result is identical.
 */
export function activityPlan(id: ActivityId, _configuration: Configuration): ActivityPlan {
  const def = activityDef(id);
  let nominalMs = 0;
  for (const s of def.steps) nominalMs += s.kind === "watch" ? s.ms : s.kind === "tap" ? s.taps * TAP_MS : CHOOSE_MS;
  return { activityId: id, steps: def.steps, nominalMs, outcome: def.outcome };
}

/**
 * Who sits at the companion and group spots of each attraction: its regulars, the same for
 * everyone, all afternoon (OPEN_QUESTIONS F2: the 8 named villagers cannot fill 3 spots at every
 * attraction). The solo spot is always free.
 */
export const SPOT_OCCUPANTS: Record<ActivityId, Record<Configuration, readonly string[]>> = Object.fromEntries(
  ["lanterns", "boat_pond", "music", "painting", "picnic", "railway"].map((a) => [
    a,
    { solo: [], companion: [`${a}_1`], group: [`${a}_2`, `${a}_3`, `${a}_4`] },
  ]),
) as unknown as Record<ActivityId, Record<Configuration, readonly string[]>>;

/** Regulars' figure colors, by seat (the same at every attraction). */
export const REGULAR_COLORS = ["#b9855c", "#7f9ccf", "#c4a35a", "#8fb08a"] as const;
