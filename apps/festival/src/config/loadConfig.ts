import { FestivalConfigSchema, type FestivalConfig } from "@little-worlds/schema";
import { ConfigError, applyCommonOverrides, type CommonOverrides } from "@little-worlds/ui-kit";

/**
 * Validates research.config.json and applies the URL overrides: the common ones (`study`, `pid`,
 * `debug`, `devices=all` in development) plus `day=1|2` (festival PRD §9) and, in debug-capable
 * builds only, `speed=<n>` (the afternoon clock runs n times faster; logged as `timeScale`).
 */
export function resolveConfig(base: unknown, search: URLSearchParams, debugAllowed: boolean): CommonOverrides<FestivalConfig> {
  const parsed = FestivalConfigSchema.safeParse(base);
  if (!parsed.success) throw new ConfigError(`research.config.json is invalid: ${parsed.error.message}`);
  const out = applyCommonOverrides({ ...parsed.data }, search, debugAllowed);
  const day = search.get("day");
  if (day !== null) {
    if (day !== "1" && day !== "2") throw new ConfigError(`invalid day "${day}" (use day=1 or day=2)`);
    out.config.day = day === "1" ? 1 : 2;
  }
  const speed = search.get("speed");
  if (speed !== null && debugAllowed) {
    const n = Number(speed);
    if (!(n > 0 && n <= 100)) throw new ConfigError(`invalid speed "${speed}" (0 < speed ≤ 100)`);
    out.config.timeScale = n;
  }
  return out;
}

/**
 * Debug-capable builds only: development switches written as words in the URL hash (`#day2`,
 * `#debug`, `#speed4`, combined with "+"), for hosts that cannot pass a query string (a playtest
 * page). They become the same parameters as `?day=2&debug=1&speed=4`; the query string wins.
 * Participant builds ignore the hash.
 */
export function withHashSwitches(search: URLSearchParams, hash: string, debugAllowed: boolean): URLSearchParams {
  const out = new URLSearchParams(search);
  if (!debugAllowed) return out;
  for (const word of hash.replace(/^#/, "").split("+")) {
    const m = /^(day)([12])$|^(speed)(\d+(?:\.\d+)?)$|^(debug)$/.exec(word);
    if (!m) continue;
    const [key, value] = m[1] ? ["day", m[2]!] : m[3] ? ["speed", m[4]!] : ["debug", "1"];
    if (!out.has(key)) out.set(key, value);
  }
  return out;
}
