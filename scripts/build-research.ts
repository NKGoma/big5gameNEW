/**
 * The participant build of a location from its production settings (workshop M8):
 *
 *   npm run build:research -- --app workshop
 *   npm run build:research -- --app festival    (one folder per day: apps/festival/dist/day1, day2)
 *   npm run build:research -- --app kite        (apps/kite/dist)
 *
 * Checks `apps/<app>/deploy/` (research.config.json and consent.json) with check-deploy and
 * refuses to build while anything is not ready (the TO VERIFY research settings: study id,
 * consent text and version, log endpoint, origins, completion link). Then builds the app and puts
 * the production files into `apps/<app>/dist/` in place of the development ones from `public/`.
 * The museum is configured in `apps/museum/public/`. The festival has a deploy folder per day
 * (`deploy/day1`, `deploy/day2`): it is built once with relative paths and copied into
 * `dist/day1` and `dist/day2`, each with its day's settings, to host at two addresses.
 */
import { spawnSync } from "node:child_process";
import { copyFile, cp, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { appArg, type AppName } from "./app-arg.ts";
import { checkDeployDir } from "./check-deploy.ts";
import { ROOT } from "./dry-run-lib.ts";

const FILES = ["research.config.json", "consent.json"];

async function main(): Promise<void> {
  const [app] = appArg(process.argv.slice(2), { allowed: ["workshop", "festival", "kite"], fallback: "workshop" }) as [AppName];
  const deployDir = join(ROOT, "apps", app, "deploy");
  const { errors, warnings } = await checkDeployDir(deployDir, process.env, app);
  for (const w of warnings) console.warn(`warning: ${w}`);
  if (errors.length > 0) {
    console.error(`Refusing to build for participants (${deployDir}):\n  - ${errors.join("\n  - ")}`);
    process.exit(1);
  }
  if (app === "festival") return festival(deployDir);
  const build = spawnSync("npm", ["run", "build", "-w", `@little-worlds/${app}`], { cwd: ROOT, stdio: "inherit" });
  if (build.status !== 0) process.exit(build.status ?? 1);
  const dist = join(ROOT, "apps", app, "dist");
  await stat(dist);
  for (const f of FILES) await copyFile(join(deployDir, f), join(dist, f));
  console.log(`Participant build ready: ${dist} (settings from ${deployDir})`);
}

async function festival(deployDir: string): Promise<void> {
  const appDir = join(ROOT, "apps", "festival");
  const dist = join(appDir, "dist");
  const tmp = join(dist, ".build");
  await rm(dist, { recursive: true, force: true });
  const tsc = spawnSync("npx", ["tsc", "-p", "."], { cwd: appDir, stdio: "inherit" });
  if (tsc.status !== 0) process.exit(tsc.status ?? 1);
  const build = spawnSync("npx", ["vite", "build", "--base=./", "--outDir", tmp, "--emptyOutDir"], {
    cwd: appDir,
    stdio: "inherit",
  });
  if (build.status !== 0) process.exit(build.status ?? 1);
  for (const day of ["day1", "day2"]) {
    const out = join(dist, day);
    await cp(tmp, out, { recursive: true });
    for (const f of FILES) await copyFile(join(deployDir, day, f), join(out, f));
  }
  await rm(tmp, { recursive: true, force: true });
  console.log(`Participant builds ready: ${join(dist, "day1")} and ${join(dist, "day2")} (settings from ${deployDir})`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
