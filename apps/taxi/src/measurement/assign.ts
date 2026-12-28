import type { KnownNew, RadioStation, RobinVersion, Side, TaxiConfig } from "@little-worlds/schema";
import { hashString, mulberry32, shuffle } from "@little-worlds/measurement";
import { OPTIONS, SCALES, SETTINGS, type OptionOrder } from "../robin/rules.ts";

/**
 * Seeded counterbalancing (first shift PRD §4). Each draw has its own salt, so adding one never
 * changes another. Everything here is logged with the choice it belongs to.
 */
const draw = (salt: string, seed: number) => mulberry32(hashString(`taxi-${salt}:${seed}`));

const REFLECTIVE = ["jazz", "classical", "folk"] as const;

/** PRD §4.2: half the participants start on Pop, half on one of Jazz, Classical or Folk. */
export function startStationFor(config: Pick<TaxiConfig, "startStationPolicy">, seed: number): RadioStation {
  if (config.startStationPolicy !== "counterbalanced") return config.startStationPolicy;
  const rnd = draw("station", seed);
  if (rnd() < 0.5) return "pop";
  return REFLECTIVE[Math.floor(rnd() * REFLECTIVE.length)]!;
}

/** `n` values, half `a` and half `b` (odd n: which one gets the extra is drawn), in a drawn order. */
function half<T>(salt: string, seed: number, n: number, a: T, b: T): T[] {
  const rnd = draw(salt, seed);
  const extra = rnd() < 0.5 ? a : b;
  const items = Array.from({ length: n }, (_, i) => (i === n - 1 && n % 2 === 1 ? extra : i % 2 === 0 ? a : b));
  return shuffle(items, rnd);
}

export interface Counterbalance {
  /** Side of the option coded 1 in each choice. */
  sides: {
    cab: Side;
    dash: Side;
    dish: Side[];
    jukebox: Side[];
    paper: Side[];
    puzzle: Side[];
    // v2: the option coded 1 for its trait
    seat: Side[];
    voucher: Side;
    logbook: Side[];
    shared: Side[];
    talk: Side[];
    short: Side[];
    wave: Side[];
    harbor: Side;
  };
  /** Fares 2–10 (index 0 is fare 2): which route the GPS draws as the main line. */
  routeHighlight: KnownNew[];
  /** Breaks 1–4: the song already queued. */
  jukeboxPreset: ("conventional" | "complex")[];
  /** Breaks 1–4: the newspaper page open first; alternates, the first one is drawn. */
  paperFirst: ("light" | "ideas")[];
  /** Robin (v3 PRD §4, §6, §7). None of these is a choice of a Big Five measure. */
  robin: {
    version: RobinVersion;
    /** The options of every setting from top to bottom: a scale keeps its order, only its direction is drawn. */
    optionOrder: OptionOrder;
    /** By hand: the side of the text Robin would have sent, one draw per message. */
    draftSide: Side[];
    keepSide: Side;
    yesSide: Side;
  };
}

function optionOrder(seed: number): OptionOrder {
  const one = (k: keyof OptionOrder) => {
    const rnd = draw(`robin-order-${k}`, seed);
    if (!SCALES.includes(k)) return shuffle([...OPTIONS[k]], rnd);
    return rnd() < 0.5 ? [...OPTIONS[k]] : [...OPTIONS[k]].reverse();
  };
  return Object.fromEntries(SETTINGS.map((k) => [k, one(k)])) as unknown as OptionOrder;
}

export function counterbalance(seed: number, script: TaxiConfig["robin"]["script"] = "counterbalanced"): Counterbalance {
  const side = (salt: string): Side => (draw(`side-${salt}`, seed)() < 0.5 ? "left" : "right");
  const ideasFirst = draw("paper-first", seed)() < 0.5;
  return {
    sides: {
      cab: side("cab"),
      dash: side("dash"),
      dish: half<Side>("side-dish", seed, 3, "left", "right"),
      jukebox: half<Side>("side-jukebox", seed, 4, "left", "right"),
      paper: half<Side>("side-paper", seed, 4, "left", "right"),
      puzzle: half<Side>("side-puzzle", seed, 3, "left", "right"),
      seat: half<Side>("side-seat", seed, 4, "left", "right"),
      voucher: side("voucher"),
      logbook: half<Side>("side-logbook", seed, 4, "left", "right"),
      shared: half<Side>("side-shared", seed, 3, "left", "right"),
      talk: half<Side>("side-talk", seed, 4, "left", "right"),
      short: half<Side>("side-short", seed, 3, "left", "right"),
      wave: half<Side>("side-wave", seed, 2, "left", "right"),
      harbor: side("harbor"),
    },
    routeHighlight: half<KnownNew>("route-highlight", seed, 9, "known", "new"),
    jukeboxPreset: half("jukebox-preset", seed, 4, "conventional" as const, "complex" as const),
    paperFirst: Array.from({ length: 4 }, (_, i) => ((i % 2 === 0) === ideasFirst ? "ideas" : "light")),
    robin: {
      version: script === "counterbalanced" ? (draw("robin-version", seed)() < 0.5 ? "A" : "B") : script,
      optionOrder: optionOrder(seed),
      draftSide: half<Side>("side-robin-draft", seed, 8, "left", "right"),
      keepSide: side("robin-keep"),
      yesSide: side("robin-wtp"),
    },
  };
}
