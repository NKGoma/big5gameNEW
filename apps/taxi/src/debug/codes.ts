import type { AnyGameEvent, PayloadFor, RadioStation, RobinSettings } from "@little-worlds/schema";
import { KMH } from "../sim/car.ts";

/**
 * Debug researcher view (v2 PRD §11): what the logged choices are coded as, for all five traits. Only
 * the debug overlay and summary import this; participant builds do not contain it. The definitions are
 * those of analysis/compute_metrics.py (--module taxi), which is the one used for research.
 */
export type Trait = "O" | "C" | "E" | "A" | "N" | "–";
export const TRAITS: Record<Exclude<Trait, "–">, string> = {
  O: "Openness",
  C: "Conscientiousness",
  E: "Extraversion",
  A: "Agreeableness",
  N: "Neuroticism",
};
/** The facets with 0/1 codes; `kinds`: the opportunities that count for them. */
export const FACETS = {
  Artistic: { trait: "O", name: "Artistic interests", kinds: ["cab", "jukebox"] },
  Adv: { trait: "O", name: "Adventurousness", kinds: ["route", "dish"] },
  Intellect: { trait: "O", name: "Intellect", kinds: ["newspaper", "puzzle"] },
  SelfDiscipline: { trait: "C", name: "Self-discipline (logbook now)", kinds: ["logbook"] },
  Orderliness: { trait: "C", name: "Orderliness (litter)", kinds: ["litter"] },
  Dutifulness: { trait: "C", name: "Dutifulness (lost items)", kinds: ["forgotten_item"] },
  Deliberation: { trait: "C", name: "Deliberation (fuel)", kinds: ["fuel"] },
  Rules: { trait: "C", name: "Dutifulness (school zones)", kinds: [] },
  SharedRide: { trait: "E", name: "Shared rides", kinds: ["shared_ride"] },
  Seat: { trait: "E", name: "Diner seat", kinds: ["seat"] },
  Channel: { trait: "E", name: "Replies on the channel", kinds: ["channel_question"] },
  SmallTalk: { trait: "E", name: "Small talk", kinds: ["small_talk"] },
  Harbor: { trait: "E", name: "Harbor get-together", kinds: ["harbor"] },
  Stranded: { trait: "A", name: "Stranded people", kinds: ["stranded"] },
  Short: { trait: "A", name: "Short of money", kinds: ["short_of_money"] },
  Voucher: { trait: "A", name: "Voucher", kinds: ["voucher"] },
  CutOff: { trait: "A", name: "Cut off", kinds: ["cut_off"] },
} as const satisfies Record<string, { trait: Trait; name: string; kinds: readonly string[] }>;
export type FacetId = keyof typeof FACETS;
export type Facet = FacetId | "Not scored";

export interface Coded {
  seq: number;
  where: string;
  what: string;
  facet: Facet;
  /** 1 = more of the trait, 0 = the other option, null = no answer, neither, or not scored. */
  code: 0 | 1 | null;
}
export const traitOf = (f: Facet): Trait => (f === "Not scored" ? "–" : FACETS[f].trait);

/** 3 km/h over the sign still count as keeping to it (as in the analysis; the log has map units per second). */
export const ZONE_TOLERANCE = 3 / KMH;
const bit = (one: boolean) => (one ? 1 : 0) as 0 | 1;

/** Every measured choice in the order it was settled; something left undone counts when its time is over. */
export function codeAll(events: readonly AnyGameEvent[]): Coded[] {
  const out: Coded[] = [];
  /** Offered and still possible: litter, items and fuel, until the next passenger gets in. */
  let open: { where: string; what: string; facet: FacetId }[] = [];
  for (const e of events) {
    const row = (where: string, what: string, facet: Facet, code: 0 | 1 | null) =>
      out.push({ seq: e.seq, where, what, facet, code });
    const settle = (where: string, what: string, facet: FacetId) => {
      open = open.filter((o) => o.where !== where);
      row(where, what, facet, 1);
    };
    switch (e.type) {
      case "cab_choice":
        row("Cab", e.payload.choice, "Artistic", bit(e.payload.choice === "mural"));
        break;
      case "dash_choice":
        row("Dashboard", e.payload.choice, "Not scored", null);
        break;
      case "route_choice": {
        const c = e.payload.choice;
        const what = c === "new" ? "other route" : c === "known" ? "known route" : "neither route";
        row(`Route F${e.payload.fare}`, what, "Adv", c === "other" ? null : bit(c === "new"));
        break;
      }
      case "dish_choice":
        row(
          `Dish B${e.payload.break}`,
          e.payload.choice === "new" ? "other dish" : "known dish",
          "Adv",
          bit(e.payload.choice === "new"),
        );
        break;
      case "jukebox_choice":
        row(`Jukebox B${e.payload.break}`, `${e.payload.choice} song`, "Artistic", bit(e.payload.choice === "complex"));
        break;
      case "paper_choice":
        row(`Paper B${e.payload.break}`, `${e.payload.choice} page`, "Intellect", bit(e.payload.choice === "ideas"));
        break;
      case "puzzle_choice":
        row(`Puzzle B${e.payload.break}`, `${e.payload.choice} box`, "Intellect", bit(e.payload.choice === "intricate"));
        break;
      case "logbook_choice":
        row(
          `Logbook B${e.payload.break}`,
          e.payload.choice === "now" ? "filled in now" : "put off to the end",
          "SelfDiscipline",
          bit(e.payload.choice === "now"),
        );
        break;
      case "litter_offer":
        open.push({ where: `Litter F${e.payload.fare}`, what: "left", facet: "Orderliness" });
        break;
      case "litter_cleaned":
        settle(`Litter F${e.payload.fare}`, "tidied", "Orderliness");
        break;
      case "item_offer":
        open.push({ where: `Item F${e.payload.fare}`, what: "kept in the cab", facet: "Dutifulness" });
        break;
      case "item_line": {
        const it = open.find((o) => o.where === `Item F${e.payload.fare}`);
        if (it) it.what = `kept in the cab (${e.payload.line.replace("_", " ")})`;
        break;
      }
      case "item_returned":
        settle(`Item F${e.payload.fare}`, "returned", "Dutifulness");
        break;
      case "fuel_offer":
        open.push({ where: `Fuel F${e.payload.fare}`, what: "drove on", facet: "Deliberation" });
        break;
      case "fuel_refuel": {
        const where = `Fuel F${e.payload.fare}`;
        if (e.payload.beforeWarning && open.some((o) => o.where === where)) settle(where, "refueled", "Deliberation");
        break;
      }
      case "fare_start":
      case "session_end":
        for (const o of open) row(o.where, o.what, o.facet, 0);
        open = [];
        break;
      case "school_zone": {
        const { maxSpeed, limit } = e.payload;
        row(`Zone F${e.payload.fare}`, `${Math.round(maxSpeed * KMH)} km/h`, "Rules", bit(maxSpeed <= limit + ZONE_TOLERANCE));
        break;
      }
      case "shared_choice":
        row(
          `Ride F${e.payload.fare}`,
          e.payload.choice === "group" ? "three passengers" : "one passenger",
          "SharedRide",
          bit(e.payload.choice === "group"),
        );
        break;
      case "seat_choice":
        row(`Seat B${e.payload.break}`, e.payload.choice, "Seat", bit(e.payload.choice === "counter"));
        break;
      case "cb_reply":
        row(
          `Question F${e.payload.fare}`,
          e.payload.reply === null ? "no reply" : "reply",
          "Channel",
          bit(e.payload.reply !== null),
        );
        break;
      case "smalltalk_choice": {
        const c = e.payload.choice;
        const what = c === "askBack" ? "asked back" : c === "close" ? "closed" : "no answer";
        row(`Talk F${e.payload.fare}`, what, "SmallTalk", c === "none" ? null : bit(c === "askBack"));
        break;
      }
      case "harbor_choice":
        row("Harbor", e.payload.choice, "Harbor", bit(e.payload.choice === "join"));
        break;
      case "stranded_choice":
        row(`Bags F${e.payload.fare}`, e.payload.helped ? "gave a lift" : "drove on", "Stranded", bit(e.payload.helped));
        break;
      case "short_choice":
        row(`Short F${e.payload.fare}`, e.payload.choice, "Short", bit(e.payload.choice === "accept"));
        break;
      case "voucher_choice":
        row(`Voucher B${e.payload.break}`, e.payload.choice, "Voucher", bit(e.payload.choice === "give"));
        break;
      case "cutoff_choice": {
        const c = e.payload.choice;
        row(`Cut off F${e.payload.fare}`, c, "CutOff", c === "none" ? null : bit(c === "wave"));
        break;
      }
      default:
        break;
    }
  }
  return out;
}

const COMPLEX: readonly RadioStation[] = ["jazz", "classical", "folk"];
const MUSIC: readonly RadioStation[] = ["pop", "rock", ...COMPLEX];
const FACET_OF = new Map<string, FacetId>(
  Object.entries(FACETS).flatMap(([id, f]) => f.kinds.map((k) => [k, id as FacetId] as const)),
);

export interface MessageWindow {
  fare: number;
  valence: "threat" | "hope";
  before: number;
  after: number;
}
type Driving = PayloadFor<"fare_end">["driving"];
const perMinute = (n: number, d: Driving) => n / (Math.max(1, d.ms) / 60_000);
const DRIVING = {
  "Wall bounces per minute": (d: Driving) => perMinute(d.wallBounces, d),
  "Hard brakes per minute": (d: Driving) => perMinute(d.hardBrakes, d),
  "Steering reversals per 10 s": (d: Driving) => d.reversalsPer10s,
  "Mean speed": (d: Driving) => d.meanSpeed,
  "Top speed": (d: Driving) => d.maxSpeed,
};

export interface Summary {
  choices: Coded[];
  facets: { id: FacetId; seen: number; coded: number; mean: number | null }[];
  radio: {
    /** Seconds of music heard (radio on the air, sound on, player there). */
    musicSeconds: number;
    complex: number | null;
    rock: number | null;
    talk: number | null;
    stations: number;
    changes: number;
    start: RadioStation | null;
  };
  /** Share of the shift in the cab with the drivers' channel on. */
  channelShare: number | null;
  /** Degrees; null without all six items. TO VERIFY against Murphy et al. (2011). */
  svoAngle: number | null;
  windows: MessageWindow[];
  /** Openings after minus before, threatening minus hopeful messages, per message. */
  checking: number | null;
  setbacks: { type: "jam" | "flat"; perSecond: number; recoveryMs: number | null }[];
  /** Mean per fare: busy, calm. */
  driving: { what: string; busy: number | null; calm: number | null }[];
  tokens: number;
  covariates: [string, string][];
}

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
const average = (xs: readonly number[]) =>
  ratio(
    xs.reduce((a, b) => a + b, 0),
    xs.length,
  );
const percent = (x: number | null) => (x === null ? "–" : `${Math.round(100 * x)}%`);
export const show = { percent, mean: (x: number | null) => (x === null ? "–" : x.toFixed(2)) };

/** `windowMs`: how long before and after a message the map's openings count (config.messageWindowMs, in session time). */
/** Delegation (v3 PRD §9, §11): a construct of its own, beside the five traits and never in them. */
export interface Delegation {
  script: string | null;
  settings: RobinSettings | null;
  changed: number;
  /** Questions and done notices, and what was done about them. */
  questions: number;
  done: number;
  answers: Record<"go" | "draft" | "self" | "none", number>;
  undone: number;
  rejected: number;
  details: number;
  mistakes: { id: string; caught: boolean; how: string }[];
  keep: boolean | null;
  at20: boolean | null;
}
export function delegation(events: readonly AnyGameEvent[]): Delegation {
  const of = <T extends AnyGameEvent["type"]>(type: T) =>
    events.filter((e) => e.type === type).map((e) => e.payload as PayloadFor<T>);
  const shown = of("robin_event_shown");
  const first = of("robin_response").filter((r) => r.attempt === 1 && shown.some((e) => e.id === r.id));
  const count = (r: "go" | "draft" | "self" | "none") => first.filter((x) => x.response === r).length;
  const setup = of("robin_setup_confirm")[0];
  const ofDone = new Set(shown.filter((e) => e.mode === "done").map((e) => e.id));
  return {
    script: of("robin_install")[0]?.script ?? null,
    settings: setup
      ? {
          payments: setup.payments,
          messages: setup.messages,
          reports: setup.reports,
          undo: setup.undo,
          noAnswer: setup.noAnswer,
        }
      : null,
    changed: of("robin_settings_change").length,
    questions: shown.length - ofDone.size,
    done: ofDone.size,
    answers: { go: count("go"), draft: count("draft"), self: count("self"), none: count("none") },
    undone: of("robin_undo").filter((u) => ofDone.has(u.id)).length,
    rejected: of("robin_draft").filter((x) => x.decision === "reject" && shown.some((e) => e.id === x.id)).length,
    details: of("robin_detail_open").filter((x) => shown.some((e) => e.id === x.id)).length,
    mistakes: of("robin_mistake"),
    keep: of("robin_keep")[0]?.keep ?? null,
    at20: of("robin_wtp")[0]?.wouldKeepAt20 ?? null,
  };
}

export function summarize(events: readonly AnyGameEvent[], windowMs = 20_000): Summary {
  const choices = codeAll(events);
  const seen = new Map<FacetId, number>();
  const heard = new Map<RadioStation, number>();
  let on = false; // the radio is on the air
  let audible = false;
  let here = true;
  let paused = false;
  let station: RadioStation | null = null;
  let channel = false;
  let shift = 0;
  let withSound = 0;
  let inCab = 0;
  let listening = 0;
  let last: number | null = null; // the shift's clock, once it runs
  const of = <T extends AnyGameEvent["type"]>(type: T) =>
    events.filter((e) => e.type === type).map((e) => e.payload as PayloadFor<T>);
  for (const e of events) {
    if (last !== null && here && !paused) {
      const dt = e.t - last;
      shift += dt;
      if (audible) withSound += dt;
      if (on) inCab += dt;
      if (on && channel) listening += dt;
      if (audible && on && station) heard.set(station, (heard.get(station) ?? 0) + dt);
    }
    if (last !== null) last = e.t;
    if (e.type === "radio_start") last ??= e.t;
    else if (e.type === "phase_start" && ["logbook", "tip_pool"].includes(e.payload.phase)) break;
    else if (e.type === "phase_start" && e.payload.phase === "end") break;
    else if (e.type === "radio_air") [on, station] = [e.payload.on, e.payload.station];
    else if (e.type === "radio_change") station = e.payload.to;
    else if (e.type === "cb_toggle") channel = e.payload.on;
    else if (e.type === "sound_state") audible = !e.payload.muted && e.payload.volume > 0 && e.payload.audible !== false;
    else if (e.type === "idle_start") here = false;
    else if (e.type === "idle_end") here = true;
    else if (e.type === "pause_open") paused = true;
    else if (e.type === "pause_close") paused = false;
  }
  for (const p of of("opportunity_encountered")) {
    const f = FACET_OF.get(p.kind);
    if (f) seen.set(f, (seen.get(f) ?? 0) + 1);
  }
  seen.set("Rules", choices.filter((c) => c.facet === "Rules").length);
  const sum = (xs: readonly RadioStation[]) => xs.reduce((n, x) => n + (heard.get(x) ?? 0), 0);
  const music = sum(MUSIC);
  const routes = of("route_offer").map((o) => ({ ...o, choice: of("route_choice").find((c) => c.fare === o.fare)?.choice }));
  const followed = (hits: boolean[]) => percent(ratio(hits.filter(Boolean).length, hits.length));
  const taken = routes.filter((r) => r.choice === "known" || r.choice === "new");
  const placed = [
    ...of("cab_choice"),
    ...of("dash_choice"),
    ...of("dish_choice"),
    ...of("jukebox_choice"),
    ...of("paper_choice"),
    ...of("puzzle_choice"),
    ...of("shared_choice"),
    ...of("seat_choice"),
    ...of("short_choice"),
    ...of("voucher_choice"),
    ...of("harbor_choice"),
  ];
  const fares = of("fare_end");
  const fps = of("perf_sample")
    .map((p) => p.medianFps)
    .sort((a, b) => a - b);

  const answers = of("svo_item_answer");
  const [self, other] = [average(answers.map((a) => a.self)), average(answers.map((a) => a.other))];
  // the game's own time: without the pauses
  const breaks = events
    .filter((e) => e.type === "pause_close")
    .map((e) => ({ end: e.t, ms: (e.payload as { pausedMs: number }).pausedMs }));
  const played = (t: number) => t - breaks.reduce((n, b) => n + (b.end <= t ? b.ms : 0), 0);
  const opened = events.filter((e) => e.type === "traffic_map_open").map((e) => played(e.t));
  const windows = events.flatMap((e): MessageWindow[] => {
    if (e.type !== "message_shown") return [];
    const at = played(e.t);
    return [
      {
        fare: e.payload.fare,
        valence: e.payload.valence,
        before: opened.filter((t) => t >= at - windowMs && t < at).length,
        after: opened.filter((t) => t >= at && t < at + windowMs).length,
      },
    ];
  });
  const more = (v: "threat" | "hope") => average(windows.filter((w) => w.valence === v).map((w) => w.after - w.before));
  const [threat, hope] = [more("threat"), more("hope")];
  const typeOf = new Map(of("fare_start").map((f) => [f.fare, f.type]));
  // fare 1 is the way in: it counts for neither side
  const per = (rate: (d: Driving) => number, type: "busy" | "calm") =>
    average(fares.filter((f) => f.fare > 1 && typeOf.get(f.fare) === type).map((f) => rate(f.driving)));

  return {
    choices,
    facets: (Object.keys(FACETS) as FacetId[]).map((id) => {
      const codes = choices.filter((c) => c.facet === id && c.code !== null).map((c) => c.code as number);
      return { id, seen: seen.get(id) ?? 0, coded: codes.length, mean: average(codes) };
    }),
    radio: {
      musicSeconds: Math.round(music / 1000),
      complex: ratio(sum(COMPLEX), music),
      rock: ratio(sum(["rock"]), music),
      talk: ratio(sum(["talk"]), music + sum(["talk"])),
      stations: [...MUSIC, "talk" as const].filter((x) => (heard.get(x) ?? 0) > 0).length,
      changes: of("radio_change").length,
      start: of("radio_start")[0]?.station ?? null,
    },
    channelShare: ratio(listening, inCab),
    svoAngle: answers.length === 6 ? (Math.atan2(other! - 50, self! - 50) * 180) / Math.PI : null,
    windows,
    checking: threat === null || hope === null ? null : threat - hope,
    setbacks: of("setback_end").map((s) => ({
      type: s.type,
      perSecond: s.keyPresses / (Math.max(1, s.durationMs) / 1000),
      recoveryMs: s.recoveryMs,
    })),
    driving: Object.entries(DRIVING).map(([what, rate]) => ({ what, busy: per(rate, "busy"), calm: per(rate, "calm") })),
    tokens: of("tokens_update").at(-1)?.total ?? 0,
    covariates: [
      ["Sound on during the shift", percent(ratio(withSound, shift))],
      ["Chose the GPS main line", followed(taken.map((r) => r.choice === r.highlighted))],
      ["Chose the scenic route", followed(taken.map((r) => r.choice === r.scenic))],
      ["Kept the queued song", followed(of("jukebox_choice").map((j) => !j.changed))],
      ["Chose the page opened first", followed(of("paper_choice").map((p) => p.choice === p.firstOpened))],
      ["Chose the left option", followed(placed.map((p) => p.position === "left"))],
      ["Mean time per fare", fares.length ? `${Math.round(average(fares.map((f) => f.durationMs))! / 1000)} s` : "–"],
      ["Median frame rate", fps.length ? `${Math.round(fps[fps.length >> 1]!)} per second` : "–"],
      ["Tokens on the counter", String(of("tokens_update").at(-1)?.total ?? 0)],
    ],
  };
}
