import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const src = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const GUARDED = ["measurement", "modes", "museum", "rating"];
// the shared measurement package (logger, activity, rng, transport, session)
const measurementPkg = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "packages", "measurement", "src");

function files(dir: string): string[] {
  let out: string[] = [];
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out = out.concat(files(p));
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

describe("no Math.random() in measurement-relevant code", () => {
  it.each(GUARDED)("src/%s", (dir) => {
    const offenders = files(join(src, dir)).filter((f) =>
      /Math\s*\.\s*random|Math\s*\[\s*["'`]random/.test(readFileSync(f, "utf8")),
    );
    expect(offenders.map((f) => relative(src, f))).toEqual([]);
  });

  it("packages/measurement", () => {
    const all = files(measurementPkg);
    expect(all.length).toBeGreaterThan(5); // the path is right
    const offenders = all.filter((f) => /Math\s*\.\s*random|Math\s*\[\s*["'`]random/.test(readFileSync(f, "utf8")));
    expect(offenders.map((f) => relative(measurementPkg, f))).toEqual([]);
  });
});
