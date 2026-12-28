import { RadioFileSchema, TAXI_FARES } from "@little-worlds/schema";
import { z } from "zod";
import dinerRaw from "../data/diner.json";
import faresRaw from "../data/fares.json";
import newspaperRaw from "../data/newspaper.json";
import channelRaw from "../data/channel.json";
import messagesRaw from "../data/messages.json";
import radioRaw from "../data/radio.json";
import shortRaw from "../data/short-of-money.json";
import smalltalkRaw from "../data/smalltalk.json";
import voicesRaw from "../data/voices.json";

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

const Spoken = z
  .object({ id: Id, text: Text, /** What the voice says instead of a sign or number. */ spoken: Text.optional() })
  .strict();
/** Dispatch: the uncertainty messages, the calls of the busy fares, the bonus pickup (v2 PRD §7, §8). */
export const MESSAGES = z
  .object({
    note: Text,
    messages: z
      .array(
        z
          .object({
            id: Id,
            fare: z.number().int(),
            pair: Id,
            valence: z.enum(["threat", "hope"]),
            landmark: Id,
            text: Text,
            resolved: Text,
          })
          .strict(),
      )
      .length(6),
    calls: z.array(Spoken).length(4),
    stranded: z.object({ offer: Spoken, gone: Spoken }).strict(),
    back: Spoken,
  })
  .strict()
  .parse(messagesRaw);

const Answer = z.object({ text: Text, reply: Text }).strict();
export const SMALLTALK = z
  .object({
    note: Text,
    talks: z.array(z.object({ id: Id, fare: z.number().int(), line: Text, askBack: Answer, close: Answer }).strict()).length(4),
  })
  .strict()
  .parse(smalltalkRaw);

/** Why a passenger is short of money, one reason for each fare where that happens (v2 PRD §7). */
export const SHORT_OF_MONEY = z
  .object({
    note: Text,
    line: Text,
    reasons: z.array(z.object({ id: Id, fare: z.number().int(), text: Text }).strict()).length(3),
  })
  .strict()
  .parse(shortRaw);
/** What the passenger says who has only `tokens` of the fare. */
export function shortOfMoney(fare: number, tokens: number): { id: string; text: string } {
  const r = SHORT_OF_MONEY.reasons.find((x) => x.fare === fare);
  if (!r) throw new Error(`no reason for fare ${fare}`);
  return { id: r.id, text: SHORT_OF_MONEY.line.replace("{reason}", r.text).replace("{tokens}", String(tokens)) };
}

export const CHANNEL = z
  .object({
    note: Text,
    gapS: z.number().positive(),
    chatter: z.array(z.object({ id: Id, who: Text, text: Text }).strict()).min(10),
    questions: z
      .array(
        z
          .object({ id: Id, fare: z.number().int(), who: Text, text: Text, replies: z.array(Text).length(3), answer: Text })
          .strict(),
      )
      .length(3),
  })
  .strict()
  .parse(channelRaw);

const VOICES = z
  .object({ note: Text, files: z.record(Id, z.number().positive()) })
  .strict()
  .parse(voicesRaw).files;
/** How long a spoken line is; every line of the game that is spoken has a file. */
export const voiceSeconds = (id: string): number => {
  const s = VOICES[id];
  if (s === undefined) throw new Error(`no voice file ${id}`);
  return s;
};

export const RADIO = RadioFileSchema.parse(radioRaw);

export const fareText = (fare: number) => FARES_DATA.fares[fare - 1]!;
/** Who rides on a fare: one passenger, or the group of three (fares with a ride offer). */
export const passengersOf = (fare: number, group: "solo" | "group") => {
  const f = fareText(fare);
  return (group === "group" ? f.group : undefined) ?? f.solo;
};
export type Song = z.infer<typeof Song>;
