import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import { BoatDesignSchema, EventBatchSchema, SafeIdSchema, validateEvent, type AnyGameEvent } from "@little-worlds/schema";
import Fastify, { type FastifyInstance } from "fastify";
import type { ProfileStore, StorageAdapter } from "./storage.ts";

export interface ServerOptions {
  storage: StorageAdapter;
  /** Festival boat designs (GET/PUT /profile/:studyId/:pid). Absent: the routes answer 404. */
  profiles?: ProfileStore;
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
    methods: ["POST", "GET", "PUT"],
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

  // Festival (PRD §4.1, §10): the cosmetic boat design only, from the two-day festival (day 2 sailed the
  // boat made on day 1). Lantern Night is one session and no longer calls it; kept for old builds.
  const profileParams = (p: unknown): { studyId: string; pid: string } | null => {
    const { studyId, pid } = p as { studyId?: string; pid?: string };
    if (!SafeIdSchema.safeParse(studyId).success) return null;
    if (typeof pid !== "string" || pid.length === 0 || pid.length > 128 || /\p{Cc}/u.test(pid)) return null;
    return { studyId: studyId!, pid };
  };
  app.get("/profile/:studyId/:pid", async (req, reply) => {
    const k = profileParams(req.params);
    if (!k) return reply.code(400).send({ error: "invalid study or participant id" });
    const design = opts.profiles ? await opts.profiles.get(k.studyId, k.pid) : null;
    if (!design) return reply.code(404).send({ error: "no profile" });
    return reply.code(200).send(design);
  });
  app.put("/profile/:studyId/:pid", async (req, reply) => {
    const k = profileParams(req.params);
    if (!k) return reply.code(400).send({ error: "invalid study or participant id" });
    const design = BoatDesignSchema.safeParse(req.body);
    if (!design.success) return reply.code(400).send({ error: "expected { boatColor, lanternColor, sail } only" });
    if (!opts.profiles) return reply.code(404).send({ error: "profiles are not kept by this server" });
    await opts.profiles.put(k.studyId, k.pid, design.data);
    return reply.code(204).send();
  });

  return app;
}
