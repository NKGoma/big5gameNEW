import { KiteConfigSchema, SequenceIdSchema, type KiteConfig } from "@little-worlds/schema";
import { ConfigError, applyCommonOverrides, type CommonOverrides } from "@little-worlds/ui-kit";

/**
 * Validates research.config.json and applies the URL overrides: the common ones (`study`, `pid`,
 * `debug`, `devices=all` in development) plus, in debug-capable builds only, `speed=<n>` (the
 * landscape clock runs n times faster; logged as `timeScale`), `version=A|B` and `sequence=S1|S2|R1|R2`
 * (to playtest one version or sequence). Participant builds ignore them.
 */
export function resolveConfig(base: unknown, search: URLSearchParams, debugAllowed: boolean): CommonOverrides<KiteConfig> {
  const parsed = KiteConfigSchema.safeParse(base);
  if (!parsed.success) throw new ConfigError(`research.config.json is invalid: ${parsed.error.message}`);
  const out = applyCommonOverrides({ ...parsed.data }, search, debugAllowed);
  if (!debugAllowed) return out;
  const speed = search.get("speed");
  if (speed !== null) {
    const n = Number(speed);
    if (!(n > 0 && n <= 100)) throw new ConfigError(`invalid speed "${speed}" (0 < speed ≤ 100)`);
    out.config.timeScale = n;
  }
  const version = search.get("version");
  if (version !== null) {
    if (version !== "A" && version !== "B") throw new ConfigError(`invalid version "${version}" (use A or B)`);
    out.config.version = version;
  }
  const sequence = search.get("sequence");
  if (sequence !== null) {
    const s = SequenceIdSchema.safeParse(sequence);
    if (!s.success) throw new ConfigError(`invalid sequence "${sequence}" (use S1, S2, R1 or R2)`);
    out.config.sequencePolicy = s.data;
  }
  return out;
}

/**
 * Debug-capable builds only: switches written as words in the URL hash, joined with "+", for hosts
 * that cannot pass a query string (a playtest page): `#debug`, `#speed4`, `#B` (version B), `#S2`
 * (a sequence). The query string wins. Participant builds ignore the hash.
 */
export function withHashSwitches(search: URLSearchParams, hash: string, debugAllowed: boolean): URLSearchParams {
  const out = new URLSearchParams(search);
  if (!debugAllowed) return out;
  for (const word of hash.replace(/^#/, "").split("+")) {
    let kv: [string, string] | null = null;
    const speed = /^speed(\d+(?:\.\d+)?)$/.exec(word);
    if (word === "debug") kv = ["debug", "1"];
    else if (speed) kv = ["speed", speed[1]!];
    else if (word === "A" || word === "B") kv = ["version", word];
    else if (/^(S1|S2|R1|R2)$/.test(word)) kv = ["sequence", word];
    if (kv && !out.has(kv[0])) out.set(kv[0], kv[1]);
  }
  return out;
}
