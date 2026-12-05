import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import { EventBatchSchema, validateEvent, type AnyGameEvent } from "@little-worlds/schema";
import Fastify, { type FastifyInstance } from "fastify";
import type { StorageAdapter } from "./storage.ts";

export interface ServerOptions {
  storage: StorageAdapter;
  /** Exact origins allowed to POST cross-origin. Empty = no cross-origin access. */
  allowedOrigins: readonly string[];
  /** Requests per IP per minute. */
  rateLimitPerMinute?: number;
  trustProxy?: boolean;
  logger?: boolean;
}

export async function buildServer(opts: ServerOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger ?? false,
    bodyLimit: 1024 * 1024,
    trustProxy: opts.trustProxy ?? false,
  });

  // sendBeacon posts text/plain (CORS-safelisted, no preflight); parse it as JSON too.
  app.addContentTypeParser("text/plain", { parseAs: "string" }, (_req, body, done) => {
    try {
      done(null, JSON.parse(body as string));
    } catch {
      const err = new Error("invalid JSON") as Error & { statusCode: number };
      err.statusCode = 400;
      done(err, undefined);
    }
  });

  await app.register(cors, {
    origin: opts.allowedOrigins.length > 0 ? [...opts.allowedOrigins] : false,
    methods: ["POST"],
  });
  await app.register(rateLimit, { max: opts.rateLimitPerMinute ?? 300, timeWindow: "1 minute" });

  app.get("/health", async () => ({ ok: true }));

  app.post("/events", async (req, reply) => {
    const batch = EventBatchSchema.safeParse(req.body);
    if (!batch.success) return reply.code(400).send({ error: "expected { events: [...] } with 1–500 events" });

    const valid: AnyGameEvent[] = [];
    let rejected = 0;
    for (const raw of batch.data.events) {
      const r = validateEvent(raw);
      if (r.ok) valid.push(r.event);
      else rejected++;
    }
    if (rejected > 0) req.log.warn({ rejected }, "invalid events rejected");
    if (valid.length === 0) return reply.code(400).send({ accepted: 0, duplicates: 0, rejected });

    const { stored, duplicates } = await opts.storage.append(valid);
    return reply.code(200).send({ accepted: stored, duplicates, rejected });
  });

  return app;
}
