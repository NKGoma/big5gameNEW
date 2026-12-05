/**
 * Runs the Playwright suites of one app or all apps, each with its own config, dev server and
 * log server:
 *
 *   npm run test:e2e                       # all apps
 *   npm run test:e2e -- --app workshop     # one app
 *   npm run test:e2e -- --app museum -g "Mode C" --project=desktop
 *
 * Other arguments are passed on to `playwright test`. Traces are off unless asked for.
 */
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { appArg, withoutAppArg } from "./app-arg.ts";
import { REPO_ROOT } from "./e2e/shared.ts";

const args = process.argv.slice(2);
const apps = appArg(args, { fallback: "all" });
const rest = withoutAppArg(args);
if (!rest.some((a) => a.startsWith("--trace"))) rest.push("--trace", "off");

let failed = false;
for (const app of apps) {
  console.log(`\n=== e2e: ${app} ===`);
  const r = spawnSync("npx", ["playwright", "test", "-c", join("apps", app, "playwright.config.ts"), ...rest], {
    cwd: REPO_ROOT,
    stdio: "inherit",
  });
  if (r.status !== 0) failed = true;
}
process.exit(failed ? 1 : 0);
