/**
 * Guardrails 1 and 10 (workshop PRD §11, §15): no UI string may instruct, hint or nudge the
 * player to tidy. Every string literal, template-literal text and JSX text in the workshop's
 * source and in the shared UI kit, and every string in the public JSON files, is scanned for
 * the banned words (read with the TypeScript compiler, so comments and identifiers are not
 * text the player sees).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = join(here, "..");
const repo = join(appRoot, "..", "..");

/** Word stems the PRD bans in copy: tidy, clean, put away, mess, organize, neat. */
export const BANNED =
  /\b(tid(y|ies|ied|ying|iness)|clean\w*|put(s|ting)?\s+(it\s+|them\s+)?away|mess(y|ier|iest|iness)?|organi[sz]\w*|neat\w*)\b/i;

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...sourceFiles(p));
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !p.includes(`${"testing"}`)) out.push(p);
  }
  return out;
}

/** Visible text of a source file: string literals, template parts, JSX text. */
export function uiStrings(file: string, text = readFileSync(file, "utf8")): string[] {
  const sf = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const out: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return; // module paths are not copy
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) out.push(node.text);
    else if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) out.push(node.text);
    else if (ts.isJsxText(node) && node.text.trim()) out.push(node.text.trim());
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

function jsonStrings(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v.flatMap(jsonStrings);
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => [k, ...jsonStrings(x)]);
  return [];
}

describe("no tidying words in anything the player can read", () => {
  it("the scanner finds banned words in strings and JSX, and ignores comments and identifiers", () => {
    const sample = `// tidy up comment\nconst cleanUp = 1;\nconst a = "Put it away";\nconst b = <p>A neat bench</p>;\nconst c = \`so \${x} messy\`;`;
    const hits = uiStrings("sample.tsx", sample).filter((s) => BANNED.test(s));
    expect(hits).toEqual(["Put it away", "A neat bench", " messy"]);
    expect(BANNED.test("message")).toBe(false);
    expect(BANNED.test("beneath")).toBe(false);
  });

  const roots = [join(appRoot, "src"), join(repo, "packages", "ui-kit", "src")];
  for (const root of roots) {
    it(relative(repo, root), () => {
      const files = sourceFiles(root);
      expect(files.length).toBeGreaterThan(3);
      const hits = files.flatMap((f) =>
        uiStrings(f)
          .filter((s) => BANNED.test(s))
          .map((s) => `${relative(repo, f)}: "${s}"`),
      );
      expect(hits).toEqual([]);
    });
  }

  it("apps/workshop/public/*.json", () => {
    const dir = join(appRoot, "public");
    const hits = readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .flatMap((f) =>
        jsonStrings(JSON.parse(readFileSync(join(dir, f), "utf8")))
          .filter((s) => BANNED.test(s))
          .map((s) => `${f}: "${s}"`),
      );
    expect(hits).toEqual([]);
  });
});
