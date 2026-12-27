import { RadioStationSchema, RobinVersionSchema, TaxiConfigSchema, type TaxiConfig } from "@little-worlds/schema";
import { ConfigError, applyCommonOverrides, type CommonOverrides } from "@little-worlds/ui-kit";

/**
 * Validates research.config.json and applies the URL overrides: the common ones (`study`, `pid`,
 * `debug`, `devices=all` in development) plus, in debug-capable builds only, `speed=<n>` (the city
 * runs n times faster; logged as `timeScale`), `station=<id>` (a fixed start station) and `robin=A|B`
 * (a fixed version of Robin's script).
 * Participant builds ignore them.
 */
export function resolveConfig(base: unknown, search: URLSearchParams, debugAllowed: boolean): CommonOverrides<TaxiConfig> {
  const parsed = TaxiConfigSchema.safeParse(base);
  if (!parsed.success) throw new ConfigError(`research.config.json is invalid: ${parsed.error.message}`);
  const out = applyCommonOverrides({ ...parsed.data }, search, debugAllowed);
  if (!debugAllowed) return out;
  const speed = search.get("speed");
  if (speed !== null) {
    const n = Number(speed);
    if (!(n > 0 && n <= 100)) throw new ConfigError(`invalid speed "${speed}" (0 < speed ≤ 100)`);
    out.config.timeScale = n;
  }
  const station = search.get("station");
  if (station !== null) {
    const s = RadioStationSchema.safeParse(station);
    if (!s.success) throw new ConfigError(`invalid station "${station}"`);
    out.config.startStationPolicy = s.data;
  }
  const robin = search.get("robin");
  if (robin !== null) {
    const v = RobinVersionSchema.safeParse(robin);
    if (!v.success) throw new ConfigError(`invalid robin "${robin}" (A or B)`);
    out.config.robin = { ...out.config.robin, script: v.data };
  }
  return out;
}

/**
 * Debug-capable builds only: switches written as words in the URL hash, joined with "+", for hosts
 * that cannot pass a query string (`#debug+speed4`). The query string wins. Participant builds
 * ignore the hash.
 */
export function withHashSwitches(search: URLSearchParams, hash: string, debugAllowed: boolean): URLSearchParams {
  const out = new URLSearchParams(search);
  if (!debugAllowed) return out;
  for (const word of hash.replace(/^#/, "").split("+")) {
    const speed = /^speed(\d+(?:\.\d+)?)$/.exec(word);
    if (word === "debug" && !out.has("debug")) out.set("debug", "1");
    else if (speed && !out.has("speed")) out.set("speed", speed[1]!);
  }
  return out;
}
