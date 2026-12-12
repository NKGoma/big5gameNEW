/**
 * Wind Traveller copy scan (wind traveller PRD §12–13): no danger or urgency words (§13.3: "danger",
 * "risk", "lose", "broken", "crash", "hurry", plus storm warnings and countdowns; photo journey spec
 * §5.3 adds "quick" and "before it's too late"), no advice, praise
 * for calm or judgment of the player (§12.5, §13.2), no mental-health language (§12.8), and nothing
 * that hints that personality is measured (universal guardrail 5). Every string literal,
 * template-literal text and JSX text in the app's source and the shared UI kit, and every string in
 * its public and data JSON files, is scanned (comments and identifiers are not text the player sees).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { uiStrings } from "../../workshop/test/guardrail-copy.test.ts";
import { WEATHER_TEXTS } from "../src/data.ts";
import { WONDER_NAMES } from "../src/camera/subjects.ts";
import { fillWonder } from "../src/camera/targeting.ts";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = join(here, "..");
const repo = join(appRoot, "..", "..");

/** §13.3, with their word forms; "storm" in any form (decided at the playtest) and countdowns; photo journey spec §5.3: "quick", "before it's too late". */
export const DANGER =
  /\b(danger\w*|risk\w*|los(e|es|ing|t)|broken|break(s|ing)?|crash\w*|hurr(y|ies|ied)|quick(ly|er|est)?|storm\w*|warning\w*|alert\w*|emergency|seconds? left|time'?s up|countdown|before it'?s too late|too late)\b/i;
/** §12.5, §13.2: no advice, reassurance tied to behavior, praise or judgment. */
export const JUDGE =
  /\b(you should|try to|well done|good job|great job|nice work|excellent|perfect|brave(ly)?|stay calm|calm down|relax|don'?t worry|no need to worry|good (player|flyer)|too (many|often)|again\?)\b/i;
/** §12.8: no mental-health language. */
export const MENTAL =
  /\b(anxi\w*|stress\w*|panic\w*|depress\w*|mental\w*|therap\w*|traum\w*|cop(e|ing)|well-?being|disorder\w*|symptom\w*|nervous\w*|phobi\w*)\b/i;
/** Universal guardrail 5. */
export const TRAIT = /\b(personality|neurotic\w*|emotional(ly)? stab\w*|big five|traits?|temperament)\b/i;

const bad = (s: string) => DANGER.test(s) || JUDGE.test(s) || MENTAL.test(s) || TRAIT.test(s);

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

describe("no danger words, no judgment, no mental-health language in anything the player can read", () => {
  it("the patterns", () => {
    for (const s of [
      "Danger ahead",
      "a small risk",
      "you might lose it",
      "Broken string",
      "the kite crashed",
      "Hurry!",
      "A quick question",
      "Be quick",
      "Snap it before it's too late",
      "Storm warning",
      "a storm",
      "Stormy skies",
      "storms over the coast",
      "10 seconds left",
      "You should wait",
      "Well done for staying calm",
      "Relax",
      "feeling anxious?",
      "stressful",
      "your personality",
      "neuroticism",
    ])
      expect(bad(s), s).toBe(true);
    for (const s of [
      "The wind will be back in a moment",
      "Clouds are gathering over the hills.",
      "Right now, how worried do you feel?",
      "Travel on",
      "Pause",
      "closer",
      "briskly",
      "One question",
      "Thank you for the pictures. The island looks just like I remember.",
    ])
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

  it("every weather template with every wonder's name filled in (photo journey spec §5.2)", () => {
    const hits: string[] = [];
    for (const [id, text] of Object.entries(WEATHER_TEXTS))
      for (const w of Object.keys(WONDER_NAMES)) {
        const filled = fillWonder(text, w);
        expect(filled, id).not.toMatch(/[{}]/);
        if (bad(filled)) hits.push(`${id} (${w}): "${filled}"`);
      }
    expect(hits).toEqual([]);
  });

  it("apps/kite/public, deploy and data JSON (consent, debrief, weather lines, sequences)", () => {
    const hits: string[] = [];
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? walk(p) : n.endsWith(".json") ? [p] : [];
      });
    for (const f of [...walk(join(appRoot, "public")), ...walk(join(appRoot, "deploy")), ...walk(join(appRoot, "data"))])
      hits.push(
        ...jsonStrings(JSON.parse(readFileSync(f, "utf8")))
          .filter(bad)
          .map((s) => `${relative(appRoot, f)}: "${s}"`),
      );
    expect(hits).toEqual([]);
  });
});
