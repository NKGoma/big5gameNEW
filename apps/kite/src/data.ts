import { SequenceFileSchema, WeatherTextsFileSchema, type SequenceFile, type SequenceId } from "@little-worlds/schema";
import r1 from "../data/sequences/R1.json";
import r2 from "../data/sequences/R2.json";
import s1 from "../data/sequences/S1.json";
import s2 from "../data/sequences/S2.json";
import texts from "../data/weather-events.json";

/**
 * The weather data (wind traveller PRD §6), validated at load: the main sequences S1/S2, the retest
 * sequences R1/R2 (S1's and S2's structure with other captions and the mist cue) and the texts.
 */
export const SEQUENCES: Record<SequenceId, SequenceFile> = {
  S1: SequenceFileSchema.parse(s1),
  S2: SequenceFileSchema.parse(s2),
  R1: SequenceFileSchema.parse(r1),
  R2: SequenceFileSchema.parse(r2),
};

export const WEATHER_TEXTS: Record<string, string> = WeatherTextsFileSchema.parse(texts).texts;

export function sequence(id: SequenceId): SequenceFile {
  const s = SEQUENCES[id];
  if (!s) throw new Error(`unknown sequence ${id}`);
  return s;
}

export function text(id: string): string {
  const t = WEATHER_TEXTS[id];
  if (t === undefined) throw new Error(`unknown weather text ${id}`);
  return t;
}
