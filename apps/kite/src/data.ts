import { SequenceFileSchema, WeatherTextsFileSchema, type SequenceFile, type SequenceId } from "@little-worlds/schema";
import s1 from "../data/sequences/S1.json";
import s2 from "../data/sequences/S2.json";
import texts from "../data/weather-events.json";

/**
 * The weather data (wind traveller PRD §6): the main sequences and the texts, validated at load.
 * The retest sequences R1/R2 come with K8: until then a config that needs one is refused.
 */
export const SEQUENCES: Partial<Record<SequenceId, SequenceFile>> = {
  S1: SequenceFileSchema.parse(s1),
  S2: SequenceFileSchema.parse(s2),
};

export const WEATHER_TEXTS: Record<string, string> = WeatherTextsFileSchema.parse(texts).texts;

export function sequence(id: SequenceId): SequenceFile {
  const s = SEQUENCES[id];
  if (!s) throw new Error(`sequence ${id} is not available yet (the retest sequences R1/R2 come with K8)`);
  return s;
}

export function text(id: string): string {
  const t = WEATHER_TEXTS[id];
  if (t === undefined) throw new Error(`unknown weather text ${id}`);
  return t;
}
