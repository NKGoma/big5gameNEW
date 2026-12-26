import { RadioFileSchema, TAXI_FARES } from "@little-worlds/schema";
import { z } from "zod";
import dinerRaw from "../data/diner.json";
import faresRaw from "../data/fares.json";
import newspaperRaw from "../data/newspaper.json";
import radioRaw from "../data/radio.json";

/** The game's texts and lists, validated at start (all TO VERIFY). */
const Text = z.string().min(1);
const Id = z.string().regex(/^[a-z0-9_]{1,48}$/);
const Spot = z.object({ id: Id, label: Text }).strict();
const Song = z
  .object({ id: Id, title: Text, artist: Text, file: Text, genre: z.enum(["pop", "jazz", "classical", "folk"]), cover: Text })
  .strict();
const Page = z.object({ headline: Text, text: Text }).strict();
const Box = z.object({ size: z.number().int().min(2).max(6), row: z.array(z.number().int().min(0).max(2)).optional() }).strict();

const Riders = z
  .object({
    passenger: Text,
    look: z.number().int().min(0),
    pickupLines: z.array(Text).min(1).max(2),
    dropoffLines: z.array(Text).min(1).max(2),
  })
  .strict();

export const FARES_DATA = z
  .object({
    note: Text,
    fares: z
      .array(
        z.object({ fare: z.number().int(), pickup: Spot, destination: Spot, solo: Riders, group: Riders.optional() }).strict(),
      )
      .length(TAXI_FARES),
  })
  .strict()
  .parse(faresRaw);

export const DINER_DATA = z
  .object({
    note: Text,
    name: Text,
    dishes: z.array(z.object({ id: Id, name: Text }).strict()).length(4),
    firstDish: Id,
    otherDishByBreak: z.object({ "2": Id, "3": Id, "4": Id }).strict(),
    jukebox: z.array(z.object({ break: z.number().int(), conventional: Song, complex: Song }).strict()).length(4),
    puzzleByBreak: z.record(
      z.enum(["2", "3", "4"]),
      z.object({ type: z.enum(["rotation", "slider", "sequence"]), simple: Box, intricate: Box }).strict(),
    ),
  })
  .strict()
  .parse(dinerRaw);

export const NEWSPAPER = z
  .object({
    note: Text,
    name: Text,
    breaks: z.array(z.object({ break: z.number().int(), light: Page, ideas: Page }).strict()).length(4),
  })
  .strict()
  .parse(newspaperRaw);

export const RADIO = RadioFileSchema.parse(radioRaw);

export const fareText = (fare: number) => FARES_DATA.fares[fare - 1]!;
/** Who rides on a fare: one passenger, or the group of three (fares with a ride offer). */
export const passengersOf = (fare: number, group: "solo" | "group") => {
  const f = fareText(fare);
  return (group === "group" ? f.group : undefined) ?? f.solo;
};
export type Song = z.infer<typeof Song>;
