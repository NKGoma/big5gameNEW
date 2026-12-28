/**
 * Tiny Museum logging endpoint.
 *
 * Environment:
 *   PORT                (default 8787)
 *   HOST                (default 127.0.0.1)
 *   DATA_DIR            (default server/data)
 *   ALLOWED_ORIGINS     comma-separated; default: allowedOrigins from RESEARCH_CONFIG
 *   RESEARCH_CONFIG     path to research.config.json (default apps/museum/public/research.config.json)
 *   RATE_LIMIT_PER_MIN  requests per IP per minute (default 300)
 *   TRUST_PROXY         "1" when running behind a reverse proxy (for correct client IPs)
 */
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildServer } from "./app.ts";
import { FileProfileStore, FileStorage } from "./storage.ts";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");

async function allowedOrigins(): Promise<string[]> {
  if (process.env.ALLOWED_ORIGINS !== undefined) {
    return process.env.ALLOWED_ORIGINS.split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  const path = resolve(process.env.RESEARCH_CONFIG ?? join(root, "apps", "museum", "public", "research.config.json"));
  try {
    const cfg = JSON.parse(await readFile(path, "utf8")) as { allowedOrigins?: string[] };
    return cfg.allowedOrigins ?? [];
  } catch {
    return [];
  }
}

async function main(): Promise<void> {
  const origins = await allowedOrigins();
  const dataDir = resolve(process.env.DATA_DIR ?? join(root, "server", "data"));
  const app = await buildServer({
    storage: new FileStorage(dataDir),
    profiles: new FileProfileStore(dataDir),
    allowedOrigins: origins,
    rateLimitPerMinute: Number(process.env.RATE_LIMIT_PER_MIN ?? 300),
    trustProxy: process.env.TRUST_PROXY === "1",
    logger: true,
  });
  const port = Number(process.env.PORT ?? 8787);
  const host = process.env.HOST ?? "127.0.0.1";
  await app.listen({ port, host });
  app.log.info({ dataDir, allowedOrigins: origins }, "tiny-museum log server ready");
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
