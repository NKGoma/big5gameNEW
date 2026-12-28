import {
  ManifestSchema,
  ModeSchema,
  ResearchConfigSchema,
  manifestProblems,
  type ConsentText,
  type Manifest,
  type ResearchConfig,
} from "@little-worlds/schema";
import { ConfigError, applyCommonOverrides, parseConsent as parseConsentText } from "@little-worlds/ui-kit";

export { ConfigError, completionUrl, fetchJson } from "@little-worlds/ui-kit";

export interface ResolvedConfig {
  config: ResearchConfig;
  /** From ?pid=. When absent, an anonymous id is derived from the session id. */
  participantId: string | null;
  debug: boolean;
}

/**
 * Applies URL overrides to the base research config and validates it: `mode` (museum only) plus
 * the overrides every app accepts (`study`, `pid`, `debug`, `devices=all` in development builds;
 * see applyCommonOverrides in @little-worlds/ui-kit).
 */
export function resolveConfig(base: unknown, search: URLSearchParams, debugAllowed: boolean): ResolvedConfig {
  const parsed = ResearchConfigSchema.safeParse(base);
  if (!parsed.success) throw new ConfigError(`research.config.json is invalid: ${parsed.error.message}`);
  const config: ResearchConfig = { ...parsed.data };

  const mode = search.get("mode");
  if (mode !== null) {
    const m = ModeSchema.safeParse(mode.toUpperCase());
    if (!m.success) throw new ConfigError(`unknown mode "${mode}" (expected A, B or C)`);
    config.mode = m.data;
  }
  return applyCommonOverrides(config, search, debugAllowed);
}

export function parseManifest(raw: unknown): Manifest {
  const parsed = ManifestSchema.safeParse(raw);
  if (!parsed.success) throw new ConfigError(`manifest.json is invalid: ${parsed.error.message}`);
  const problems = manifestProblems(parsed.data);
  if (problems.length > 0) throw new ConfigError(`manifest.json: ${problems.join("; ")}`);
  return parsed.data;
}

/** Parses consent.json and checks that it is the version the config says will be logged. */
export function parseConsent(raw: unknown, config: ResearchConfig): ConsentText {
  return parseConsentText(raw, config.consentVersion);
}
