import {
  ConsentTextSchema,
  ManifestSchema,
  ModeSchema,
  ResearchConfigSchema,
  SafeIdSchema,
  manifestProblems,
  type ConsentText,
  type Manifest,
  type ResearchConfig,
} from "@little-worlds/schema";

export interface ResolvedConfig {
  config: ResearchConfig;
  /** From ?pid=. When absent, an anonymous id is derived from the session id. */
  participantId: string | null;
  debug: boolean;
}

export class ConfigError extends Error {}

/**
 * Applies URL overrides (mode, study, pid, debug) to the base research config and validates it.
 * `debugAllowed` is false in production builds unless VITE_ALLOW_DEBUG=true. Only when it is
 * true, `?devices=all` allows every device class (development on a phone); the override is
 * visible in the config logged with `session_start`.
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

  const study = search.get("study");
  if (study !== null) {
    const s = SafeIdSchema.safeParse(study);
    if (!s.success) throw new ConfigError(`invalid study id "${study}"`);
    config.studyId = s.data;
  }

  if (debugAllowed && search.get("devices") === "all") config.allowedDevices = ["desktop", "mobile"];

  let participantId: string | null = null;
  const pid = search.get("pid");
  if (pid !== null && pid.trim() !== "") {
    const trimmed = pid.trim();
    if (trimmed.length > 128 || /\p{Cc}/u.test(trimmed)) throw new ConfigError("invalid participant id");
    participantId = trimmed;
  }

  return { config, participantId, debug: debugAllowed && search.get("debug") === "1" };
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
  const parsed = ConsentTextSchema.safeParse(raw);
  if (!parsed.success) throw new ConfigError(`consent.json is invalid: ${parsed.error.message}`);
  if (parsed.data.version !== config.consentVersion) {
    throw new ConfigError(
      `consent.json version "${parsed.data.version}" does not match research.config.json consentVersion "${config.consentVersion}"`,
    );
  }
  return parsed.data;
}

export async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new ConfigError(`could not load ${url} (${res.status})`);
  return res.json() as Promise<unknown>;
}

/** Replaces {pid}, {study}, {session} placeholders in the completion redirect URL. */
export function completionUrl(template: string, vars: { pid: string; study: string; session: string }): string {
  return template
    .replaceAll("{pid}", encodeURIComponent(vars.pid))
    .replaceAll("{study}", encodeURIComponent(vars.study))
    .replaceAll("{session}", encodeURIComponent(vars.session));
}
