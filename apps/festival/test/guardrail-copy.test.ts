/**
 * Festival copy scan (PRD §14): no praise tied to sharing or socializing, no comment on being
 * alone or social (phase A guardrail 4, phases B–C guardrail 1), no failure language (Lantern
 * Night spec §11) and nothing that hints that personality is measured (universal guardrail 5). Every string literal, template-literal text
 * and JSX text in the festival's source and the shared UI kit, and every string in its public
 * JSON files, is scanned (read with the TypeScript compiler, so comments and identifiers are not
 * text the player sees).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { uiStrings } from "../../workshop/test/guardrail-copy.test.ts";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = join(here, "..");
const repo = join(appRoot, "..", "..");

/** PRD §14: "kind", "generous", "friendly", "thank you for helping", "lonely", "alone again". */
export const PRAISE =
  /\b(kind(ness|ly)?|generous(ly)?|generosity|friendl(y|ier|iest|iness)|thank(s| you) for (helping|sharing|joining|coming)|lonel(y|iness)|alone again)\b/i;
/** Universal guardrail 5: no hint that personality is measured. */
export const TRAIT = /\b(personality|extraver\w*|introver\w*|agreeable\w*|sociab\w*|big five|traits?)\b/i;

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...sourceFiles(p));
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !p.includes("testing")) out.push(p);
  }
  return out;
}

function jsonStrings(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v.flatMap(jsonStrings);
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => [k, ...jsonStrings(x)]);
  return [];
}

/** Lantern Night spec §11: no failure language (the lantern is always completed; nothing is lost). */
export const FAILURE = /\b(fail(s|ed|ure)?|too slow|missed)\b/i;

const bad = (s: string) => PRAISE.test(s) || TRAIT.test(s) || FAILURE.test(s);

describe("no praise, no remarks on company, no trait words in anything the player can read", () => {
  it("the patterns", () => {
    for (const s of [
      "How kind of you",
      "So generous!",
      "a friendly face",
      "Thank you for helping",
      "Feeling lonely?",
      "Alone again",
      "your personality",
      "You failed",
      "Too slow!",
      "You missed it",
    ])
      expect(bad(s), s).toBe(true);
    for (const s of ["Go on alone", "Want some company?", "Maybe later", "Sure", "kindling", "spot_choice"])
      expect(bad(s), s).toBe(false);
  });

  for (const root of [join(appRoot, "src"), join(repo, "packages", "ui-kit", "src")]) {
    it(relative(repo, root), () => {
      const files = sourceFiles(root);
      expect(files.length).toBeGreaterThan(3);
      const hits = files.flatMap((f) =>
        uiStrings(f)
          .filter(bad)
          .map((s) => `${relative(repo, f)}: "${s}"`),
      );
      expect(hits).toEqual([]);
    });
  }

  it("apps/festival/public and data JSON", () => {
    const hits: string[] = [];
    for (const dir of [join(appRoot, "public"), join(appRoot, "data")]) {
      let names: string[];
      try {
        names = readdirSync(dir).filter((f) => f.endsWith(".json"));
      } catch {
        continue; // no data folder yet
      }
      for (const f of names)
        hits.push(
          ...jsonStrings(JSON.parse(readFileSync(join(dir, f), "utf8")))
            .filter(bad)
            .map((s) => `${f}: "${s}"`),
        );
    }
    expect(hits).toEqual([]);
  });
});
