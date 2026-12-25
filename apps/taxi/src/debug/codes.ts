import type { AnyGameEvent, PayloadFor, RadioStation } from "@little-worlds/schema";

/**
 * Debug researcher view (PRD §6): what the logged choices are coded as. Only the debug overlay and
 * summary import this; participant builds do not contain it. The definitions are those of
 * analysis/compute_metrics.py (--module taxi), which is the one used for research.
 */
export type Facet = "Artistic" | "Adv" | "Intellect" | "Imagination";
export interface Coded {
  seq: number;
  where: string;
  what: string;
  facet: Facet;
  /** 1 = the more open option, 0 = the other, null = neither (the player took a third street). */
  code: 0 | 1 | null;
}

const bit = (open: boolean) => (open ? 1 : 0) as 0 | 1;

export function codeOf(e: AnyGameEvent): Coded | null {
  const row = (where: string, what: string, facet: Facet, code: 0 | 1 | null): Coded => ({
    seq: e.seq,
    where,
    what,
    facet,
    code,
  });
  switch (e.type) {
    case "cab_choice":
      return row("Cab", e.payload.choice, "Artistic", bit(e.payload.choice === "mural"));
    case "dash_choice":
      return row("Dashboard", e.payload.choice, "Imagination", bit(e.payload.choice === "dragon"));
    case "route_choice": {
      const c = e.payload.choice;
      const what = c === "new" ? "other route" : c === "known" ? "known route" : "neither route";
      return row(`Route F${e.payload.fare}`, what, "Adv", c === "other" ? null : bit(c === "new"));
    }
    case "dish_choice":
      return row(
        `Dish B${e.payload.break}`,
        e.payload.choice === "new" ? "other dish" : "known dish",
        "Adv",
        bit(e.payload.choice === "new"),
      );
    case "jukebox_choice":
      return row(`Jukebox B${e.payload.break}`, `${e.payload.choice} song`, "Artistic", bit(e.payload.choice === "complex"));
    case "paper_choice":
      return row(`Paper B${e.payload.break}`, `${e.payload.choice} page`, "Intellect", bit(e.payload.choice === "ideas"));
    case "puzzle_choice":
      return row(`Puzzle B${e.payload.break}`, `${e.payload.choice} box`, "Intellect", bit(e.payload.choice === "intricate"));
    default:
      return null;
  }
}

const COMPLEX: readonly RadioStation[] = ["jazz", "classical", "folk"];
const MUSIC: readonly RadioStation[] = ["pop", "rock", ...COMPLEX];
const FACET_OF: Record<string, Facet> = {
  cab: "Artistic",
  jukebox: "Artistic",
  route: "Adv",
  dish: "Adv",
  newspaper: "Intellect",
  puzzle: "Intellect",
  dash: "Imagination",
};

export interface Summary {
  choices: Coded[];
  facets: { facet: Facet; seen: number; coded: number; mean: number | null }[];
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
  covariates: [string, string][];
}

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
const percent = (x: number | null) => (x === null ? "–" : `${Math.round(100 * x)}%`);
export const show = { percent, mean: (x: number | null) => (x === null ? "–" : x.toFixed(2)) };

export function summarize(events: readonly AnyGameEvent[]): Summary {
  const choices = events.map(codeOf).filter((c): c is Coded => c !== null);
  const seen = new Map<Facet, number>();
  const heard = new Map<RadioStation, number>();
  let on = false; // the radio is on the air
  let audible = false;
  let here = true;
  let station: RadioStation | null = null;
  let shift = 0;
  let withSound = 0;
  let last: number | null = null; // the shift's clock, once it runs
  const of = <T extends AnyGameEvent["type"]>(type: T) =>
    events.filter((e) => e.type === type).map((e) => e.payload as PayloadFor<T>);
  for (const e of events) {
    if (last !== null && here) {
      const dt = e.t - last;
      shift += dt;
      if (audible) withSound += dt;
      if (audible && on && station) heard.set(station, (heard.get(station) ?? 0) + dt);
    }
    if (last !== null) last = e.t;
    if (e.type === "radio_start") last ??= e.t;
    else if (e.type === "phase_start" && e.payload.phase === "end") break;
    else if (e.type === "radio_air") [on, station] = [e.payload.on, e.payload.station];
    else if (e.type === "radio_change") station = e.payload.to;
    else if (e.type === "sound_state") audible = !e.payload.muted && e.payload.volume > 0 && e.payload.audible !== false;
    else if (e.type === "idle_start") here = false;
    else if (e.type === "idle_end") here = true;
  }
  for (const p of of("opportunity_encountered")) {
    const f = FACET_OF[p.kind];
    if (f) seen.set(f, (seen.get(f) ?? 0) + 1);
  }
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
  ];
  const fares = of("fare_end");
  const fps = of("perf_sample")
    .map((p) => p.medianFps)
    .sort((a, b) => a - b);
  return {
    choices,
    facets: (["Artistic", "Adv", "Intellect", "Imagination"] as const).map((facet) => {
      const codes = choices.filter((c) => c.facet === facet && c.code !== null).map((c) => c.code as number);
      return {
        facet,
        seen: seen.get(facet) ?? 0,
        coded: codes.length,
        mean: ratio(
          codes.reduce((a, b) => a + b, 0),
          codes.length,
        ),
      };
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
    covariates: [
      ["Sound on during the shift", percent(ratio(withSound, shift))],
      ["Chose the GPS main line", followed(taken.map((r) => r.choice === r.highlighted))],
      ["Chose the scenic route", followed(taken.map((r) => r.choice === r.scenic))],
      ["Chose “Today's pick”", followed(of("dish_choice").map((d) => d.choice === d.highlighted))],
      ["Kept the queued song", followed(of("jukebox_choice").map((j) => !j.changed))],
      ["Chose the page opened first", followed(of("paper_choice").map((p) => p.choice === p.firstOpened))],
      ["Chose the left option", followed(placed.map((p) => p.position === "left"))],
      ["Wall bounces", String(of("wall_bounce").length)],
      [
        "Mean time per fare",
        fares.length ? `${Math.round(fares.reduce((n, f) => n + f.durationMs, 0) / fares.length / 1000)} s` : "–",
      ],
      ["Median frame rate", fps.length ? `${Math.round(fps[fps.length >> 1]!)} per second` : "–"],
    ],
  };
}
