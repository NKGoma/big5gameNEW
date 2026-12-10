/**
 * Generates 24 development placeholder artworks (6 per style) plus manifest.json.
 *
 * DEVELOPMENT ONLY. The cards print their id and style, which would break guardrail 9
 * (no styles shown during play) if they were ever used with participants.
 * Replace them with the research team's final set before any data collection.
 *
 * Refuses to overwrite a real (non-placeholder) set unless run with --force.
 *
 * Usage: npm run make-placeholders [-- --force]
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { STYLES, type Manifest, type Style } from "@little-worlds/schema";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "apps", "museum", "public", "artworks");

const STYLE_HUES: Record<Style, number> = { renaissance: 28, impressionism: 190, cubism: 350, japanese: 95 };
// width:height ratios, cycled within each style so layouts get exercised
const RATIOS: [number, number][] = [
  [4, 3],
  [3, 4],
  [1, 1],
  [3, 2],
  [2, 3],
  [5, 4],
];
const LONG_EDGE = 2048;
const THUMB_EDGE = 512;

function size([w, h]: [number, number], edge: number): { width: number; height: number } {
  return w >= h ? { width: edge, height: Math.round((edge * h) / w) } : { width: Math.round((edge * w) / h), height: edge };
}

function svgCard(id: string, style: Style, k: number, width: number, height: number): string {
  const hue = STYLE_HUES[style];
  const bg = `hsl(${hue} ${30 + k * 6}% ${38 + k * 5}%)`;
  const fg = `hsl(${hue} 40% 92%)`;
  const shapes: string[] = [];
  // k+1 simple shapes: a deterministic, crude spread of "complexity"
  for (let i = 0; i <= k; i++) {
    const cx = ((i * 37 + 13 * (k + 1)) % 80) + 10;
    const cy = ((i * 53 + 29) % 70) + 15;
    const r = 6 + ((i * 7) % 10);
    shapes.push(
      `<circle cx="${(cx / 100) * width}" cy="${(cy / 100) * height}" r="${(r / 100) * Math.min(width, height)}" fill="hsl(${(hue + i * 40) % 360} 35% 70%)" fill-opacity="0.55"/>`,
    );
  }
  const fs = Math.round(Math.min(width, height) / 7);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="${bg}"/>
  ${shapes.join("\n  ")}
  <text x="50%" y="48%" text-anchor="middle" font-family="sans-serif" font-size="${fs}" fill="${fg}">${id}</text>
  <text x="50%" y="${48 + 100 / 7}%" text-anchor="middle" font-family="sans-serif" font-size="${Math.round(fs / 2.4)}" fill="${fg}">${style} · placeholder</text>
</svg>`;
}

/** True when manifest.json exists and is not the generated placeholder set. */
async function holdsRealSet(): Promise<boolean> {
  try {
    const existing = JSON.parse(await readFile(join(outDir, "manifest.json"), "utf8")) as Partial<Manifest>;
    return !String(existing.version ?? "").endsWith("-placeholder");
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  if (!process.argv.includes("--force") && (await holdsRealSet())) {
    throw new Error(`${outDir} holds the real artwork set; not overwritten (pass --force to replace it with placeholders)`);
  }
  await mkdir(outDir, { recursive: true });
  const artworks: Manifest["artworks"] = [];
  let n = 0;
  for (const style of STYLES) {
    for (let k = 0; k < 6; k++) {
      n++;
      const id = `aw_${String(n).padStart(2, "0")}`;
      const ratio = RATIOS[k] as [number, number];
      const full = size(ratio, LONG_EDGE);
      const thumb = size(ratio, THUMB_EDGE);
      const svg = Buffer.from(svgCard(id, style, k, full.width, full.height));
      await sharp(svg)
        .webp({ quality: 80 })
        .toFile(join(outDir, `${id}.webp`));
      await sharp(svg)
        .resize(thumb.width, thumb.height)
        .webp({ quality: 75 })
        .toFile(join(outDir, `${id}_thumb.webp`));
      artworks.push({
        id,
        title: `Placeholder ${n}`,
        artist: "Placeholder",
        year: "2026",
        style,
        sourceInstitution: "Placeholder (generated)",
        sourceUrl: "",
        license: "CC0",
        complexity: null,
        image: `${id}.webp`,
        thumb: `${id}_thumb.webp`,
        width: full.width,
        height: full.height,
      });
    }
  }
  const manifest: Manifest = { version: "0.1.0-placeholder", artworks };
  await writeFile(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log(`Wrote ${artworks.length} placeholder artworks to ${outDir}`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
