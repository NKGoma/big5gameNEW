import { cp, mkdtemp, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { validateManifestFile } from "./validate-manifest.ts";

const src = join(dirname(fileURLToPath(import.meta.url)), "..", "apps", "museum", "public", "artworks");
const dirs: string[] = [];
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

async function copy(): Promise<string> {
  const d = await mkdtemp(join(tmpdir(), "tm-manifest-"));
  dirs.push(d);
  await cp(src, d, { recursive: true });
  return d;
}

async function edit(dir: string, fn: (m: { artworks: Record<string, unknown>[] }) => void): Promise<void> {
  const p = join(dir, "manifest.json");
  const m = JSON.parse(await readFile(p, "utf8"));
  fn(m);
  await writeFile(p, JSON.stringify(m));
}

describe("validate-manifest", () => {
  it("passes the shipped manifest", async () => {
    expect((await validateManifestFile(join(src, "manifest.json"))).problems).toEqual([]);
  });

  it("fails on wrong count, wrong styles, duplicate ids, missing files and bad licenses", async () => {
    const d = await copy();
    await edit(d, (m) => {
      m.artworks[1]!.id = m.artworks[0]!.id as string;
      m.artworks[2]!.style = "cubism";
      m.artworks[3]!.license = "CC-BY";
      m.artworks.pop();
    });
    await unlink(join(d, "aw_05.webp"));
    const { problems } = await validateManifestFile(join(d, "manifest.json"));
    const text = problems.join("\n");
    expect(text).toMatch(/expected 24/);
    expect(text).toMatch(/style "renaissance"/);
    expect(text).toMatch(/duplicate id/);
    expect(text).toMatch(/license "CC-BY"/);
    expect(text).toMatch(/missing file aw_05.webp/);
  });
});
