import { z } from "zod";
import { SafeIdSchema } from "./config.ts";

export const STYLES = ["renaissance", "impressionism", "cubism", "japanese"] as const;
export const StyleSchema = z.enum(STYLES);
export type Style = z.infer<typeof StyleSchema>;

export const ALLOWED_LICENSES = ["CC0", "public-domain"] as const;

export const ArtworkSchema = z.object({
  id: SafeIdSchema,
  title: z.string(),
  artist: z.string(),
  year: z.string(),
  style: StyleSchema,
  sourceInstitution: z.string(),
  sourceUrl: z.string(),
  license: z.string(),
  /** Consensual visual-complexity rating from a pre-rating study. Never displayed. TO VERIFY. */
  complexity: z.number().nullable(),
  image: z.string().min(1),
  thumb: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
export type Artwork = z.infer<typeof ArtworkSchema>;

export const ManifestSchema = z.object({
  version: z.string().min(1),
  artworks: z.array(ArtworkSchema),
});
export type Manifest = z.infer<typeof ManifestSchema>;

export const EXPECTED_ARTWORK_COUNT = 24;
export const EXPECTED_PER_STYLE = 6;

/**
 * Pure structural checks shared by scripts/validate-manifest.ts and the app's loader.
 * File existence is checked separately by the script (it needs the filesystem).
 */
export function manifestProblems(manifest: Manifest): string[] {
  const problems: string[] = [];
  const { artworks } = manifest;
  if (artworks.length !== EXPECTED_ARTWORK_COUNT) {
    problems.push(`expected ${EXPECTED_ARTWORK_COUNT} artworks, found ${artworks.length}`);
  }
  for (const style of STYLES) {
    const n = artworks.filter((a) => a.style === style).length;
    if (n !== EXPECTED_PER_STYLE) problems.push(`style "${style}": expected ${EXPECTED_PER_STYLE}, found ${n}`);
  }
  const seen = new Set<string>();
  for (const a of artworks) {
    if (seen.has(a.id)) problems.push(`duplicate id "${a.id}"`);
    seen.add(a.id);
    if (!(ALLOWED_LICENSES as readonly string[]).includes(a.license)) {
      problems.push(`${a.id}: license "${a.license}" is not one of ${ALLOWED_LICENSES.join(", ")}`);
    }
  }
  return problems;
}
