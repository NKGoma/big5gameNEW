import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import consent from "../public/consent.json";
import { STREETS } from "../src/city/plan.ts";
import { COPY } from "../src/copy.ts";
import { ROBIN } from "../src/robin/data.ts";
import { fareScript } from "../src/script/script.ts";
import { CHANNEL, DINER_DATA, FARES_DATA, MESSAGES, NEWSPAPER, RADIO, SMALLTALK, voiceSeconds } from "../src/data.ts";

const VOICE = join(process.cwd(), process.cwd().endsWith("taxi") ? "" : "apps/taxi", "public/audio/voice");

/** Every string in a value, with the path to it. */
function strings(v: unknown, path = ""): [string, string][] {
  if (typeof v === "string") return [[path, v]];
  if (v === null || typeof v !== "object") return [];
  return Object.entries(v).flatMap(([k, x]) =>
    k === "note" || k === "source" || k === "file" ? [] : strings(x, `${path}.${k}`),
  );
}

/** PRD §5.2: never on an option or a prompt. */
const CATEGORY = /\b(new|usual|usually|regular|regulars|easy|easier|hard|harder|creative|boring|adventurous|safe|safer)\b/i;
/** PRD §5.4 and the universal guardrails: nowhere in the game. */
const JUDGEMENT =
  /\b(well done|great job|good job|perfect|awesome|excellent|bravo|congratulations|score|points|personality|openness|trait|test(ed|ing)?|measure[ds]?|curious|brave|bold|interesting choice|good choice|nice choice|great choice|wrong|fail(ed|ure)?|mistake|too slow|missed|rating|ratings)\b/i;

/** v3 PRD §1.8: never on any label or line; only the newspaper's articles, matched in v2, may say “careful”. */
const ABOUT_ROBIN = /\b(kill(ed|s)?|trust(ed|s|ing)?|smart(er)?|careful(ly)?|lazy|control freak)\b/i;
/** The PRD's own wording of one report setting (§4). It speaks of an action, not of the player. */
const WHEN_WRONG = "Only when something goes wrong";

const { intro, ...options } = COPY;
const RIDERS = FARES_DATA.fares.flatMap((f) => [f.solo, ...(f.group ? [f.group] : [])]);
const CHOICES = [
  ...strings(options, "copy"),
  ...strings(DINER_DATA, "diner"),
  ...strings(
    RADIO.stations.map((s) => s.label),
    "radio",
  ),
  ...strings(
    STREETS.map((s) => s.name),
    "street",
  ),
  ...strings(
    NEWSPAPER.breaks.flatMap((b) => [b.light.headline, b.ideas.headline]),
    "headline",
  ),
  ...strings(
    FARES_DATA.fares.flatMap((f) => [f.pickup.label, f.destination.label]),
    "stop",
  ),
];

describe("copy scan", () => {
  it("no option or prompt names a category", () => {
    for (const [where, text] of CHOICES) expect(text, where).not.toMatch(CATEGORY);
  });

  it("nobody praises, scores or judges anywhere", () => {
    const all = [
      ...CHOICES,
      ["copy.intro", intro] as const,
      ...strings(FARES_DATA, "fares"),
      ...strings(NEWSPAPER, "paper"),
      ...strings(MESSAGES, "messages"),
      ...strings(SMALLTALK, "smalltalk"),
      ...strings(CHANNEL, "channel"),
      ...strings(ROBIN, "robin"),
    ];
    for (const [where, text] of all) {
      if (text !== WHEN_WRONG) expect(text, where).not.toMatch(JUDGEMENT);
      if (!where.startsWith("paper")) expect(text, where).not.toMatch(ABOUT_ROBIN);
    }
    expect(COPY.robin.settings.reports.options.wrong).toBe(WHEN_WRONG);
  });

  it("Robin's two replies are equally long, and nothing on the screen says which is Robin's (v3 PRD §6)", () => {
    for (const t of [...ROBIN.events, ...ROBIN.lastFare])
      if (t.kind === "message") expect(Math.abs(t.draft.length - t.other.length), t.id).toBeLessThanOrEqual(3);
  });

  it("keep or remove, yes or no: plain words, and the price is on the screen (v3 PRD §1.6, §7)", () => {
    expect([COPY.robin.keep.keep, COPY.robin.keep.remove]).toEqual(["Keep Robin", "Remove Robin"]);
    expect(COPY.robin.wtpPrompt(20)).toContain("20 tokens");
  });

  it("no passenger mentions the way, the radio, the cab's look or the dashboard", () => {
    const lines = RIDERS.flatMap((f) => [...f.pickupLines, ...f.dropoffLines]);
    for (const l of lines)
      expect(l).not.toMatch(/\b(route|way|street|road|radio|music|song|station you|dragon|dice|mural|paint|fast|slow|early)\b/i);
  });

  it("on busy fares every passenger is late, on calm fares nobody is (v2 PRD §8.3)", () => {
    for (const f of FARES_DATA.fares)
      for (const r of [f.solo, ...(f.group ? [f.group] : [])])
        expect(/really late!/.test(r.pickupLines[0]!), r.passenger).toBe(fareScript(f.fare).type === "busy");
  });

  it("one passenger or three: the lines are as long (± 3 words)", () => {
    const words = (x: readonly string[]) => x.join(" ").split(/\s+/).length;
    for (const f of FARES_DATA.fares) {
      if (!f.group) continue;
      expect(Math.abs(words(f.solo.pickupLines) - words(f.group.pickupLines))).toBeLessThanOrEqual(3);
      expect(Math.abs(words(f.solo.dropoffLines) - words(f.group.dropoffLines))).toBeLessThanOrEqual(3);
    }
  });

  const count = (x: string) => x.split(/\s+/).length;
  it("small talk: both answers, and what the passenger says to them, are equally long (± 1 word)", () => {
    for (const t of SMALLTALK.talks) {
      expect(Math.abs(count(t.askBack.text) - count(t.close.text)), t.id).toBeLessThanOrEqual(1);
      expect(Math.abs(count(t.askBack.reply) - count(t.close.reply)), t.id).toBeLessThanOrEqual(1);
      expect(t.askBack.text).toMatch(/\?$/);
      expect(t.close.text).not.toMatch(/\?/);
    }
  });

  it("the channel's three replies to a question are alike, and it never speaks of the player", () => {
    for (const q of CHANNEL.questions) {
      const n = q.replies.map(count);
      expect(Math.max(...n) - Math.min(...n), q.id).toBeLessThanOrEqual(2);
    }
    for (const [where, text] of strings(CHANNEL, "channel")) expect(text, where).not.toMatch(/\b(quiet|shy|chatty|talkative)\b/i);
  });

  it("uncertainty messages: a pair says it with as many words (± 2) and names a stop of the route", () => {
    for (const pair of ["pair_1", "pair_2", "pair_3"]) {
      const [a, b] = MESSAGES.messages.filter((m) => m.pair === pair);
      expect([a!.valence, b!.valence].sort()).toEqual(["hope", "threat"]);
      expect(Math.abs(count(a!.text) - count(b!.text))).toBeLessThanOrEqual(2);
      for (const m of [a!, b!]) {
        expect(m.text).toMatch(/might/);
        const stop = FARES_DATA.fares[m.fare - 1]!.destination;
        expect(m.text.toLowerCase()).toContain(m.landmark);
        expect(stop.id).toBe(m.landmark);
      }
    }
  });

  it("every spoken line has its file", () => {
    const ids = [
      ...MESSAGES.messages.flatMap((m) => [m.id, `${m.id}_resolved`]),
      ...[...MESSAGES.calls, MESSAGES.stranded.offer, MESSAGES.stranded.gone, MESSAGES.back].map((x) => x.id),
      ...CHANNEL.chatter.map((x) => x.id),
      ...CHANNEL.questions.flatMap((q) => [q.id, `${q.id}_answer`]),
      "robin_install",
      ...[...ROBIN.events, ...ROBIN.lastFare].flatMap((t) => [`robin_${t.id}_ask`, `robin_${t.id}_done`]),
      "crowd",
    ];
    for (const id of ids) {
      expect(voiceSeconds(id)).toBeGreaterThan(0.5);
      expect(existsSync(join(VOICE, `${id}.mp3`)), id).toBe(true);
    }
  });

  it("the debrief gives no individual feedback", () => {
    expect(consent.debrief.join(" ")).not.toMatch(/your (score|result|openness|personality)/i);
  });
});
