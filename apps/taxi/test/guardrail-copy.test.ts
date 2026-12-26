import { describe, expect, it } from "vitest";
import consent from "../public/consent.json";
import { STREETS } from "../src/city/plan.ts";
import { COPY } from "../src/copy.ts";
import { fareScript } from "../src/script/script.ts";
import { DINER_DATA, FARES_DATA, NEWSPAPER, RADIO } from "../src/data.ts";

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
  /\b(well done|great job|good job|perfect|awesome|excellent|bravo|congratulations|score|points|personality|openness|trait|test(ed|ing)?|measure[ds]?|curious|brave|bold|interesting choice|good choice|nice choice|great choice|wrong|fail(ed|ure)?|mistake)\b/i;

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
    const all = [...CHOICES, ["copy.intro", intro] as const, ...strings(FARES_DATA, "fares"), ...strings(NEWSPAPER, "paper")];
    for (const [where, text] of all) expect(text, where).not.toMatch(JUDGEMENT);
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

  it("the debrief gives no individual feedback", () => {
    expect(consent.debrief.join(" ")).not.toMatch(/your (score|result|openness|personality)/i);
  });
});
