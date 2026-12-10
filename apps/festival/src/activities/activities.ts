import { QUIET_DOCK_IDS, type ActivityId, type Configuration, type QuietDockId } from "@little-worlds/schema";

/** An attraction, or a quiet dock's calm scene. */
export type SceneId = ActivityId | QuietDockId;

/** One step of an activity: taps on one button, a choice among options, or a short scene to watch. */
export type StepDef =
  | { kind: "tap"; id: string; label: string; taps: number }
  | { kind: "choose"; id: string; label: string; options: readonly { id: string; label: string }[] }
  | { kind: "watch"; id: string; ms: number; linger?: true };

export interface ActivityDef {
  id: SceneId;
  steps: readonly StepDef[];
  /** What the player ends with, the same in every configuration. */
  outcome: string;
}

/**
 * The six attractions (PRD §5.2): Lanterns, Boat pond, Picnic (F2), Music, Painting, Miniature
 * railway (F4). Each is a fixed list of steps,
 * identical at the solo, companion and group spots (guardrail D1 1). Watch steps are the natural
 * pauses where a scheduled moment may appear.
 */
export const ACTIVITY_DEFS: readonly (ActivityDef & { id: ActivityId })[] = [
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
      { kind: "watch", id: "glow", ms: 30_000, linger: true },
    ],
    outcome: "a paper lantern",
  },
  {
    id: "boat_pond",
    steps: [
      { kind: "tap", id: "paddle_out", label: "Paddle", taps: 4 },
      { kind: "watch", id: "glide_out", ms: 10_000 },
      { kind: "tap", id: "turn", label: "Turn at the marker", taps: 1 },
      { kind: "watch", id: "turning", ms: 4_000 },
      { kind: "tap", id: "paddle_back", label: "Paddle", taps: 4 },
      { kind: "watch", id: "glide_back", ms: 10_000 },
      { kind: "watch", id: "bob", ms: 30_000, linger: true },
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
      { kind: "watch", id: "ducks", ms: 30_000, linger: true },
      { kind: "tap", id: "crumbs", label: "Toss crumbs", taps: 2 },
      { kind: "watch", id: "ducks_eat", ms: 12_000 },
    ],
    outcome: "tea and a snack by the water",
  },
  {
    id: "music",
    steps: [
      { kind: "tap", id: "strum", label: "Strum", taps: 4 },
      { kind: "watch", id: "tune", ms: 6_000 },
      {
        kind: "choose",
        id: "song",
        label: "Song",
        options: [
          { id: "lullaby", label: "Lullaby" },
          { id: "jig", label: "Jig" },
          { id: "waltz", label: "Waltz" },
          { id: "shanty", label: "Sea shanty" },
        ],
      },
      { kind: "watch", id: "play", ms: 15_000 },
      { kind: "tap", id: "bell", label: "Ring the bell", taps: 1 },
      { kind: "watch", id: "ring", ms: 4_000 },
      { kind: "watch", id: "listen", ms: 30_000, linger: true },
    ],
    outcome: "a tune played to the end",
  },
  {
    id: "painting",
    steps: [
      { kind: "tap", id: "wet", label: "Wet the brush", taps: 2 },
      {
        kind: "choose",
        id: "color",
        label: "Color",
        options: [
          { id: "blue", label: "Blue" },
          { id: "red", label: "Red" },
          { id: "gold", label: "Gold" },
          { id: "green", label: "Green" },
        ],
      },
      { kind: "tap", id: "paint", label: "Paint", taps: 4 },
      { kind: "watch", id: "spread", ms: 8_000 },
      { kind: "watch", id: "dry", ms: 12_000 },
      { kind: "tap", id: "sign", label: "Sign it", taps: 1 },
      { kind: "watch", id: "frame", ms: 5_000 },
      { kind: "watch", id: "admire", ms: 30_000, linger: true },
    ],
    outcome: "a small painting of the canal",
  },
  {
    id: "railway",
    steps: [
      { kind: "tap", id: "wind", label: "Wind up", taps: 3 },
      { kind: "watch", id: "set", ms: 4_000 },
      {
        kind: "choose",
        id: "route",
        label: "Route",
        options: [
          { id: "hill", label: "Over the hill" },
          { id: "river", label: "Along the river" },
          { id: "tunnel", label: "Through the tunnel" },
          { id: "town", label: "Round the town" },
        ],
      },
      { kind: "watch", id: "ride", ms: 15_000 },
      { kind: "tap", id: "whistle", label: "Whistle", taps: 1 },
      { kind: "watch", id: "arrive", ms: 6_000 },
      { kind: "watch", id: "wave", ms: 30_000, linger: true },
    ],
    outcome: "the little train back at its station",
  },
];

/**
 * The quiet spots' activities (Lantern Night spec §2.2; PRD §4.2–4.3): solo only, no spots, a
 * real activity that gives a piece, built like the attractions (a few taps, a choice, short scenes,
 * the closing watch scene) and as long as the attractions' median ± 10% (activities.test.ts).
 */
export const QUIET_DEFS: readonly (ActivityDef & { id: QuietDockId })[] = [
  {
    id: "lily_pond",
    steps: [
      { kind: "tap", id: "pick", label: "Pick a lotus petal", taps: 3 },
      { kind: "watch", id: "drift", ms: 8_000 },
      {
        kind: "choose",
        id: "petal",
        label: "Petal",
        options: [
          { id: "pink", label: "Pink" },
          { id: "white", label: "White" },
          { id: "rose", label: "Rose" },
          { id: "pale_gold", label: "Pale gold" },
        ],
      },
      { kind: "watch", id: "dry", ms: 15_000 },
      { kind: "tap", id: "press", label: "Press the petal", taps: 2 },
      { kind: "watch", id: "pressed", ms: 4_000 },
      { kind: "watch", id: "evening", ms: 30_000, linger: true },
    ],
    outcome: "a pressed lotus petal",
  },
  {
    id: "willow_bend",
    steps: [
      { kind: "tap", id: "snip", label: "Snip a willow strand", taps: 3 },
      { kind: "watch", id: "sway", ms: 8_000 },
      {
        kind: "choose",
        id: "ribbon",
        label: "Ribbon",
        options: [
          { id: "green", label: "Green" },
          { id: "silver", label: "Silver" },
          { id: "gold", label: "Gold" },
          { id: "blue", label: "Blue" },
        ],
      },
      { kind: "watch", id: "braid", ms: 15_000 },
      { kind: "tap", id: "tie", label: "Tie the ribbon", taps: 2 },
      { kind: "watch", id: "tied", ms: 4_000 },
      { kind: "watch", id: "evening", ms: 30_000, linger: true },
    ],
    outcome: "a willow ribbon",
  },
];

export function isQuietDock(id: string): id is QuietDockId {
  return (QUIET_DOCK_IDS as readonly string[]).includes(id);
}

/** The attractions open in phase A in this build (F4 adds Music, Painting, Railway). */
export const OPEN_ACTIVITIES: readonly ActivityId[] = ACTIVITY_DEFS.map((a) => a.id);

export function activityDef(id: SceneId): ActivityDef {
  const d = ACTIVITY_DEFS.find((a) => a.id === id) ?? QUIET_DEFS.find((a) => a.id === id);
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
  activityId: SceneId;
  steps: readonly StepDef[];
  /** Scripted watch time plus the nominal time for taps and choices. */
  nominalMs: number;
  outcome: string;
}

/** The default length of each activity's closing watch scene (`config.activityWatchMs`). */
export const DEFAULT_ACTIVITY_WATCH_MS = 30_000;

/**
 * What the player does at a spot. The configuration changes who sits nearby, never the plan: the
 * function ignores it on purpose, and activities.test.ts checks the result is identical. The
 * closing watch scene (`linger`) lasts `watchMs` (`config.activityWatchMs`), the same everywhere.
 */
export function activityPlan(
  id: SceneId,
  _configuration: Configuration,
  watchMs: number = DEFAULT_ACTIVITY_WATCH_MS,
): ActivityPlan {
  const def = activityDef(id);
  const steps = def.steps.map((s) => (s.kind === "watch" && s.linger ? { ...s, ms: watchMs } : s));
  let nominalMs = 0;
  for (const s of steps) nominalMs += s.kind === "watch" ? s.ms : s.kind === "tap" ? s.taps * TAP_MS : CHOOSE_MS;
  return { activityId: id, steps, nominalMs, outcome: def.outcome };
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
