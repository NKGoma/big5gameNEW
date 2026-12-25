/**
 * `--app museum|workshop|festival|kite|taxi` for the shared scripts. Without it, the default keeps the existing
 * museum commands working.
 */
export const APPS = ["museum", "workshop", "festival", "kite", "taxi"] as const;
export type AppName = (typeof APPS)[number];

export function appArg(
  argv: readonly string[],
  opts: { allowed?: readonly AppName[]; fallback?: AppName | "all" } = {},
): AppName[] {
  const allowed = opts.allowed ?? APPS;
  const i = argv.indexOf("--app");
  const raw = i >= 0 ? argv[i + 1] : argv.find((a) => a.startsWith("--app="))?.slice("--app=".length);
  if (raw === undefined || raw === "all") {
    const fb = raw === "all" ? "all" : (opts.fallback ?? "museum");
    return fb === "all" ? [...allowed] : [fb];
  }
  if (!(allowed as readonly string[]).includes(raw)) {
    throw new Error(`--app must be one of ${allowed.join(", ")}${allowed.length > 1 ? " or all" : ""} (got "${raw}")`);
  }
  return [raw as AppName];
}

/** argv without `--app <name>` / `--app=<name>`, to pass the rest on to another tool. */
export function withoutAppArg(argv: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--app") i++;
    else if (!argv[i]!.startsWith("--app=")) out.push(argv[i]!);
  }
  return out;
}
