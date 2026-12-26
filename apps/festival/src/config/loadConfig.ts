import { FestivalConfigSchema, type FestivalConfig } from "@little-worlds/schema";
import { ConfigError, applyCommonOverrides, type CommonOverrides } from "@little-worlds/ui-kit";

/**
 * Validates research.config.json and applies the URL overrides: the common ones (`study`, `pid`,
 * `debug`, `devices=all` in development) plus, in debug-capable builds only, `speed=<n>` (the
 * phase clocks run n times faster; logged as `timeScale`). One session: there is no `day` any more
 * (Lantern Night spec §6).
 */
export function resolveConfig(base: unknown, search: URLSearchParams, debugAllowed: boolean): CommonOverrides<FestivalConfig> {
  const parsed = FestivalConfigSchema.safeParse(base);
  if (!parsed.success) throw new ConfigError(`research.config.json is invalid: ${parsed.error.message}`);
  const out = applyCommonOverrides({ ...parsed.data }, search, debugAllowed);
  const speed = search.get("speed");
  if (speed !== null && debugAllowed) {
    const n = Number(speed);
    if (!(n > 0 && n <= 100)) throw new ConfigError(`invalid speed "${speed}" (0 < speed ≤ 100)`);
    out.config.timeScale = n;
  }
  return out;
}

/**
 * Debug-capable builds only: development switches written as words in the URL hash (`#debug`,
 * `#speed4`, combined with "+"), for hosts that cannot pass a query string (a playtest page). They
 * become the same parameters as `?debug=1&speed=4`; the query string wins. Participant builds
 * ignore the hash.
 */
export function withHashSwitches(search: URLSearchParams, hash: string, debugAllowed: boolean): URLSearchParams {
  const out = new URLSearchParams(search);
  if (!debugAllowed) return out;
  for (const word of hash.replace(/^#/, "").split("+")) {
    const m = /^(speed)(\d+(?:\.\d+)?)$|^(debug)$/.exec(word);
    if (!m) continue;
    const [key, value] = m[1] ? ["speed", m[2]!] : ["debug", "1"];
    if (!out.has(key)) out.set(key, value);
  }
  return out;
}
