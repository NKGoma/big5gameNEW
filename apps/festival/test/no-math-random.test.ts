import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const src = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return files(p);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
}

describe("no Math.random() in the festival", () => {
  it("apps/festival/src (schedules, moments and counterbalancing are seeded or fixed for every player)", () => {
    const all = files(src);
    expect(all.length).toBeGreaterThan(10);
    const offenders = all.filter((f) => /Math\s*\.\s*random|Math\s*\[\s*["'`]random/.test(readFileSync(f, "utf8")));
    expect(offenders.map((f) => relative(src, f))).toEqual([]);
  });
});
