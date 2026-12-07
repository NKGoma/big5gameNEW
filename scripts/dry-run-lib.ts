/** Shared helpers of the dry runs (museum and workshop): local servers and the server's log. */
import { spawn, type ChildProcess } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function start(cmd: string, args: string[], env: Record<string, string>, cwd = ROOT): ChildProcess {
  // own process group, so stop() also ends the processes these tools spawn
  const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "pipe"], detached: true });
  child.stderr?.on("data", (d: Buffer) => {
    const s = d.toString();
    if (/error/i.test(s)) process.stderr.write(`[${cmd}] ${s}`);
  });
  return child;
}

export function stop(child: ChildProcess): void {
  try {
    if (child.pid) process.kill(-child.pid, "SIGTERM");
  } catch {
    // already gone
  }
}

export async function waitFor(url: string, timeoutMs = 60_000): Promise<void> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`timed out waiting for ${url}`);
}

/** Every line the log server wrote for a study (all days). */
export async function serverLines(dataDir: string, study: string): Promise<string[]> {
  const dir = join(dataDir, study);
  let files: string[];
  try {
    files = (await readdir(dir)).filter((f) => f.endsWith(".ndjson")).sort();
  } catch {
    return [];
  }
  const lines: string[] = [];
  for (const f of files) lines.push(...(await readFile(join(dir, f), "utf8")).split("\n").filter((l) => l.trim()));
  return lines;
}
