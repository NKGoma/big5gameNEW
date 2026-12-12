import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AnyGameEvent } from "@little-worlds/schema";
import { afterEach, describe, expect, it } from "vitest";
import { buildServer } from "./app.ts";
import { FileProfileStore, FileStorage, MemoryProfileStore, MemoryStorage, profileFileName } from "./storage.ts";

function ev(seq: number, over: Partial<AnyGameEvent> = {}): AnyGameEvent {
  return {
    v: 1,
    studyId: "pilot",
    participantId: "p1",
    sessionId: "00000000-0000-4000-8000-000000000001",
    mode: "C",
    seq,
    t: seq * 10,
    wall: "2026-12-04T12:00:00.000Z",
    type: "save_image",
    payload: {},
    ...over,
  } as AnyGameEvent;
}

const dirs: string[] = [];
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});

describe("POST /events", () => {
  it("stores valid events and deduplicates on (sessionId, seq)", async () => {
    const storage = new MemoryStorage();
    const app = await buildServer({ storage, allowedOrigins: [] });
    const r1 = await app.inject({ method: "POST", url: "/events", payload: { events: [ev(0), ev(1)] } });
    expect(r1.statusCode).toBe(200);
    expect(r1.json()).toEqual({ accepted: 2, duplicates: 0, rejected: 0 });
    const r2 = await app.inject({ method: "POST", url: "/events", payload: { events: [ev(1), ev(2)] } });
    expect(r2.json()).toEqual({ accepted: 1, duplicates: 1, rejected: 0 });
    expect(storage.events.map((e) => e.seq)).toEqual([0, 1, 2]);
  });

  it("accepts text/plain bodies (sendBeacon)", async () => {
    const storage = new MemoryStorage();
    const app = await buildServer({ storage, allowedOrigins: [] });
    const r = await app.inject({
      method: "POST",
      url: "/events",
      headers: { "content-type": "text/plain;charset=UTF-8" },
      payload: JSON.stringify({ events: [ev(0)] }),
    });
    expect(r.statusCode).toBe(200);
    expect(storage.events).toHaveLength(1);
  });

  it("rejects invalid events individually and malformed bodies entirely", async () => {
    const storage = new MemoryStorage();
    const app = await buildServer({ storage, allowedOrigins: [] });
    const bad = { ...ev(1), payload: { score: 1 } };
    const r = await app.inject({ method: "POST", url: "/events", payload: { events: [ev(0), bad] } });
    expect(r.json()).toEqual({ accepted: 1, duplicates: 0, rejected: 1 });
    expect((await app.inject({ method: "POST", url: "/events", payload: { events: [bad] } })).statusCode).toBe(400);
    expect((await app.inject({ method: "POST", url: "/events", payload: { nope: 1 } })).statusCode).toBe(400);
    const notJson = await app.inject({
      method: "POST",
      url: "/events",
      headers: { "content-type": "text/plain" },
      payload: "{oops",
    });
    expect(notJson.statusCode).toBe(400);
  });

  it("refuses path-unsafe study ids", async () => {
    const storage = new MemoryStorage();
    const app = await buildServer({ storage, allowedOrigins: [] });
    const r = await app.inject({ method: "POST", url: "/events", payload: { events: [ev(0, { studyId: "../etc" })] } });
    expect(r.statusCode).toBe(400);
    expect(storage.events).toHaveLength(0);
  });

  it("restricts CORS to allowed origins", async () => {
    const app = await buildServer({ storage: new MemoryStorage(), allowedOrigins: ["https://game.example"] });
    const ok = await app.inject({
      method: "OPTIONS",
      url: "/events",
      headers: { origin: "https://game.example", "access-control-request-method": "POST" },
    });
    expect(ok.headers["access-control-allow-origin"]).toBe("https://game.example");
    const no = await app.inject({
      method: "OPTIONS",
      url: "/events",
      headers: { origin: "https://evil.example", "access-control-request-method": "POST" },
    });
    expect(no.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("rate-limits per IP", async () => {
    const app = await buildServer({ storage: new MemoryStorage(), allowedOrigins: [], rateLimitPerMinute: 3 });
    const codes: number[] = [];
    for (let i = 0; i < 4; i++)
      codes.push((await app.inject({ method: "POST", url: "/events", payload: { events: [ev(i)] } })).statusCode);
    expect(codes).toEqual([200, 200, 200, 429]);
  });
});

describe("FileStorage", () => {
  it("appends NDJSON per study and day, idempotent across restarts", async () => {
    const dir = await mkdtemp(join(tmpdir(), "tm-"));
    dirs.push(dir);
    const today = () => new Date("2026-12-04T10:00:00Z");
    const s1 = new FileStorage(dir, today);
    expect(await s1.append([ev(0), ev(1)])).toEqual({ stored: 2, duplicates: 0 });
    const s2 = new FileStorage(dir, today); // "restart"
    expect(await s2.append([ev(1), ev(2), ev(0, { studyId: "other" })])).toEqual({ stored: 2, duplicates: 1 });
    expect(await readdir(dir)).toEqual(expect.arrayContaining(["pilot", "other"]));
    const lines = (await readFile(join(dir, "pilot", "2026-12-04.ndjson"), "utf8")).trim().split("\n");
    expect(lines.map((l) => (JSON.parse(l) as AnyGameEvent).seq)).toEqual([0, 1, 2]);
  });

  it("serializes concurrent appends so duplicates are never stored twice", async () => {
    const dir = await mkdtemp(join(tmpdir(), "tm-"));
    dirs.push(dir);
    const s = new FileStorage(dir);
    const results = await Promise.all([s.append([ev(0)]), s.append([ev(0)]), s.append([ev(0)])]);
    expect(results.reduce((n, r) => n + r.stored, 0)).toBe(1);
  });
});

describe("GET/PUT /profile/:studyId/:pid (festival boat design)", () => {
  const design = { boatColor: "plum", lanternColor: "rose", sail: "twin" };

  it("stores the design and returns it for the same study and participant only", async () => {
    const dir = await mkdtemp(join(tmpdir(), "lw-profile-"));
    dirs.push(dir);
    const app = await buildServer({ storage: new MemoryStorage(), profiles: new FileProfileStore(dir), allowedOrigins: [] });
    expect((await app.inject({ method: "GET", url: "/profile/pilot/p%201" })).statusCode).toBe(404);
    const put = await app.inject({ method: "PUT", url: "/profile/pilot/p%201", payload: design });
    expect(put.statusCode).toBe(204);
    const got = await app.inject({ method: "GET", url: "/profile/pilot/p%201" });
    expect(got.statusCode).toBe(200);
    expect(got.json()).toEqual(design);
    expect((await app.inject({ method: "GET", url: "/profile/other/p%201" })).statusCode).toBe(404);
    expect((await app.inject({ method: "GET", url: "/profile/pilot/p2" })).statusCode).toBe(404);
    // the file name is a hash of the pid, never the pid itself
    expect(await readdir(join(dir, "pilot", "profiles"))).toEqual([profileFileName("p 1")]);
  });

  it("accepts cosmetic fields only and refuses unsafe ids", async () => {
    const app = await buildServer({ storage: new MemoryStorage(), profiles: new MemoryProfileStore(), allowedOrigins: [] });
    const bad = await app.inject({ method: "PUT", url: "/profile/pilot/p1", payload: { ...design, tokens: 12 } });
    expect(bad.statusCode).toBe(400);
    expect((await app.inject({ method: "PUT", url: "/profile/pilot/p1", payload: { ...design, sail: "jet" } })).statusCode).toBe(
      400,
    );
    expect((await app.inject({ method: "GET", url: "/profile/..%2Fx/p1" })).statusCode).toBe(400);
  });
});
