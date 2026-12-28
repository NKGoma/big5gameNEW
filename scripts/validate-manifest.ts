/**
 * Fails (exit 1) if apps/museum/public/artworks/manifest.json is not a valid 24-artwork set:
 * schema errors, count != 24, styles != 6 x 4, duplicate ids, missing files, or a
 * license other than CC0 / public-domain.
 *
 * Usage: npm run validate-manifest [-- path/to/manifest.json] [--app museum]
 *
 * Only the museum has an artwork manifest; `--app workshop` is refused rather than passing silently.
 */
import { access, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ManifestSchema, manifestProblems } from "@little-worlds/schema";
import { appArg, withoutAppArg } from "./app-arg.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export async function validateManifestFile(path: string): Promise<{ problems: string[]; warnings: string[] }> {
  const dir = dirname(path);
  const raw: unknown = JSON.parse(await readFile(path, "utf8"));
  const parsed = ManifestSchema.safeParse(raw);
  if (!parsed.success) {
    return { problems: parsed.error.issues.map((i) => `schema: ${i.path.join(".")}: ${i.message}`), warnings: [] };
  }
  const manifest = parsed.data;
  const problems = manifestProblems(manifest);
  const warnings: string[] = [];
  for (const a of manifest.artworks) {
    for (const file of [a.image, a.thumb]) {
      if (file.includes("/") || file.includes("\\") || file.includes("..")) {
        problems.push(`${a.id}: file name "${file}" must be a plain file name`);
        continue;
      }
      try {
        await access(join(dir, file));
      } catch {
        problems.push(`${a.id}: missing file ${file}`);
      }
    }
    if (a.sourceInstitution.toLowerCase().startsWith("placeholder")) {
      warnings.push(`${a.id}: placeholder artwork (development only, never use with participants)`);
    }
  }
  return { problems, warnings };
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (appArg(argv).some((a) => a !== "museum")) throw new Error("only the museum has an artwork manifest (--app museum)");
  const path = resolve(withoutAppArg(argv)[0] ?? join(root, "apps", "museum", "public", "artworks", "manifest.json"));
  const { problems, warnings } = await validateManifestFile(path);
  if (warnings.length > 0) {
    const placeholders = warnings.filter((w) => w.includes("placeholder")).length;
    console.warn(
      placeholders === warnings.length
        ? `warning: ${placeholders} placeholder artworks (development only, never use with participants)`
        : warnings.join("\n"),
    );
  }
  if (problems.length > 0) {
    console.error(`Manifest invalid (${path}):\n  - ${problems.join("\n  - ")}`);
    process.exit(1);
  }
  console.log(`Manifest OK (${path})`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
}
