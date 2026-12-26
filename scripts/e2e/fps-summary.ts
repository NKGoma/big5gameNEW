/**
 * Prints the frame rate the e2e sessions of one app actually got (their `perf_sample` events, as
 * stored by the e2e log server), so a CI run shows whether its machine could render the game:
 *
 *   npx tsx scripts/e2e/fps-summary.ts festival
 *
 * Diagnostic only: it never fails the build.
 */
import { readdir } from "node:fs/promises";
import { cpus } from "node:os";
import { APPS, e2eEnv, serverEvents, type AppName } from "./shared.ts";

const app = process.argv[2] as AppName;
if (!APPS.includes(app)) {
  console.error(`usage: fps-summary.ts <${APPS.join("|")}>`);
  process.exit(2);
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s[Math.floor((s.length - 1) / 2)]! + s[Math.ceil((s.length - 1) / 2)]!) / 2 : NaN;
};

const { dataDir } = e2eEnv(app);
const studies = await readdir(dataDir).catch(() => [] as string[]);
const all: number[] = [];
console.log(`${app}: ${cpus().length} CPUs; e2e data in ${dataDir}`);
for (const study of studies.sort()) {
  const fps = (await serverEvents(dataDir, study))
    .filter((e) => e.type === "perf_sample")
    .map((e) => (e.payload as { medianFps: number }).medianFps);
  if (fps.length === 0) continue;
  all.push(...fps);
  console.log(`  ${study}: median ${median(fps).toFixed(1)} fps, min ${Math.min(...fps).toFixed(1)} (${fps.length} samples)`);
}
console.log(all.length ? `all sessions: median ${median(all).toFixed(1)} fps over ${all.length} samples` : "no perf samples");
