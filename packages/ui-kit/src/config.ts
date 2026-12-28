import { ConsentTextSchema, SafeIdSchema, type ConsentText, type DeviceClass } from "@little-worlds/schema";

/** A configuration problem shown on the error screen instead of starting the game. */
export class ConfigError extends Error {}

/** The config fields every app's URL overrides touch. */
export interface CommonConfig {
  studyId: string;
  allowedDevices: DeviceClass[];
}

export interface CommonOverrides<C extends CommonConfig> {
  config: C;
  /** From ?pid=. When absent, the app derives an anonymous id from the session id. */
  participantId: string | null;
  debug: boolean;
}

/**
 * URL parameters every Little Worlds app accepts: `study`, `pid`, `debug=1` and, in development
 * builds only, `devices=all` (allows phones; the override is visible in the logged config).
 * `debugAllowed` is false in production builds unless VITE_ALLOW_DEBUG=true.
 */
export function applyCommonOverrides<C extends CommonConfig>(
  base: C,
  search: URLSearchParams,
  debugAllowed: boolean,
): CommonOverrides<C> {
  const config: C = { ...base };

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

/** Parses consent.json and checks that it is the version the config says will be logged. */
export function parseConsent(raw: unknown, consentVersion: string): ConsentText {
  const parsed = ConsentTextSchema.safeParse(raw);
  if (!parsed.success) throw new ConfigError(`consent.json is invalid: ${parsed.error.message}`);
  if (parsed.data.version !== consentVersion) {
    throw new ConfigError(
      `consent.json version "${parsed.data.version}" does not match research.config.json consentVersion "${consentVersion}"`,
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

/** The placeholder wording shipped in each app's public/consent.json; used where none is loaded (tests). */
export const DEFAULT_CONSENT: ConsentText = {
  version: "TO_VERIFY",
  placeholder: true,
  title: "Before you begin",
  paragraphs: [
    "This is a short study in which you play a small game in your web browser. The game records how you interact with it (for example which buttons you press and when). No name or contact details are collected.",
    "Taking part is voluntary. You can stop at any time by closing this window.",
  ],
  agreeLabel: "I agree, start",
  declineLabel: "No, thanks",
  debrief: [],
};
