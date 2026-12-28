/**
 * The participant build of a location from its production settings (workshop M8):
 *
 *   npm run build:research -- --app workshop
 *   npm run build:research -- --app festival    (apps/festival/dist)
 *   npm run build:research -- --app kite        (apps/kite/dist)
 *   npm run build:research -- --app taxi        (apps/taxi/dist)
 *
 * Checks `apps/<app>/deploy/` (research.config.json and consent.json) with check-deploy and
 * refuses to build while anything is not ready (the TO VERIFY research settings: study id,
 * consent text and version, log endpoint, origins, completion link). Then builds the app and puts
 * the production files into `apps/<app>/dist/` in place of the development ones from `public/`.
 * The museum is configured in `apps/museum/public/`. Lantern Night is one session (R-F1): one
 * deploy folder, one build, like the workshop and the kite.
 */
import { spawnSync } from "node:child_process";
import { copyFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { appArg, type AppName } from "./app-arg.ts";
import { checkDeployDir } from "./check-deploy.ts";
import { ROOT } from "./dry-run-lib.ts";

const FILES = ["research.config.json", "consent.json"];

async function main(): Promise<void> {
  const [app] = appArg(process.argv.slice(2), { allowed: ["workshop", "festival", "kite", "taxi"], fallback: "workshop" }) as [
    AppName,
  ];
  const deployDir = join(ROOT, "apps", app, "deploy");
  const { errors, warnings } = await checkDeployDir(deployDir, process.env, app);
  for (const w of warnings) console.warn(`warning: ${w}`);
  if (errors.length > 0) {
    console.error(`Refusing to build for participants (${deployDir}):\n  - ${errors.join("\n  - ")}`);
    process.exit(1);
  }
  const build = spawnSync("npm", ["run", "build", "-w", `@little-worlds/${app}`], { cwd: ROOT, stdio: "inherit" });
  if (build.status !== 0) process.exit(build.status ?? 1);
  const dist = join(ROOT, "apps", app, "dist");
  await stat(dist);
  for (const f of FILES) await copyFile(join(deployDir, f), join(dist, f));
  console.log(`Participant build ready: ${dist} (settings from ${deployDir})`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
