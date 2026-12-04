import type { AnyGameEvent } from "@tiny-museum/schema";
import { describe, expect, it, vi } from "vitest";
import { FakeTime } from "../../test/fakes.ts";
import { STORAGE_PREFIX, Transport, type TransportDeps } from "./transport.ts";

function ev(seq: number, sessionId = "00000000-0000-4000-8000-000000000001"): AnyGameEvent {
  return {
    v: 1,
    studyId: "s",
    participantId: "p",
    sessionId,
    mode: "C",
    seq,
    t: seq,
    wall: "2026-12-04T12:00:00.000Z",
    type: "save_image",
    payload: {},
  };
}

class MemStorage implements Storage {
  private m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  clear() {
    this.m.clear();
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
}

function setup(over: Partial<TransportDeps> = {}, endpoint = "https://log.example/events") {
  const time = new FakeTime();
  const storage = new MemStorage();
  const bodies: unknown[] = [];
  let status = 200;
  const fetchFn = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return new Response("{}", { status });
  });
  const deps: TransportDeps = {
    fetch: fetchFn as unknown as typeof fetch,
    sendBeacon: null,
    storage,
    timers: time,
    now: () => time.t,
    ...over,
  };
  const transport = new Transport({ endpoint, sessionId: "00000000-0000-4000-8000-000000000001" }, deps);
  return {
    transport,
    time,
    storage,
    bodies,
    fetchFn,
    setStatus: (s: number) => {
      status = s;
    },
  };
}

const KEY = STORAGE_PREFIX + "00000000-0000-4000-8000-000000000001";

describe("Transport", () => {
  it("sends nothing and stores nothing before enable() (consent gate)", async () => {
    const { transport, storage, fetchFn } = setup();
    transport.enqueue(ev(0));
    await transport.flush(true);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(storage.getItem(KEY)).toBeNull();
  });

  it("discard() drops everything (consent declined)", async () => {
    const { transport, fetchFn, storage } = setup();
    transport.enqueue(ev(0));
    transport.discard();
    transport.enable();
    await transport.flush(true);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(transport.pending).toHaveLength(0);
    expect(storage.getItem(KEY)).toBeNull();
  });

  it("mirrors the queue to localStorage once enabled and clears it after a successful POST", async () => {
    const { transport, storage, bodies } = setup();
    transport.enqueue(ev(0));
    transport.enable();
    transport.enqueue(ev(1));
    expect(JSON.parse(storage.getItem(KEY) ?? "[]")).toHaveLength(2);
    await transport.flush();
    expect(bodies).toEqual([{ events: [ev(0), ev(1)] }]);
    expect(storage.getItem(KEY)).toBeNull();
    expect(transport.pending).toHaveLength(0);
  });

  it("flushes every 5 s", async () => {
    const { transport, time, fetchFn } = setup();
    transport.enable();
    transport.enqueue(ev(0));
    time.advance(4_999);
    expect(fetchFn).not.toHaveBeenCalled();
    time.advance(1);
    expect(fetchFn).toHaveBeenCalledOnce();
  });

  it("retries with exponential backoff on server errors and keeps events", async () => {
    const { transport, time, fetchFn, setStatus } = setup();
    transport.enable();
    transport.enqueue(ev(0));
    setStatus(503);
    await transport.flush();
    expect(transport.pending).toHaveLength(1);
    await transport.flush(); // within backoff (1 s): skipped
    expect(fetchFn).toHaveBeenCalledTimes(1);
    time.t += 1_000;
    await transport.flush();
    expect(fetchFn).toHaveBeenCalledTimes(2);
    time.t += 1_000; // backoff now 2 s
    await transport.flush();
    expect(fetchFn).toHaveBeenCalledTimes(2);
    setStatus(200);
    time.t += 1_000;
    await transport.flush();
    expect(transport.pending).toHaveLength(0);
  });

  it("drops a batch the server rejects as invalid (4xx) instead of retrying forever", async () => {
    const { transport, setStatus } = setup();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    transport.enable();
    transport.enqueue(ev(0));
    setStatus(400);
    await transport.flush();
    expect(transport.pending).toHaveLength(0);
    warn.mockRestore();
  });

  it("retries when fetch throws (offline)", async () => {
    const { transport } = setup({ fetch: (async () => Promise.reject(new Error("offline"))) as unknown as typeof fetch });
    transport.enable();
    transport.enqueue(ev(0));
    await transport.flush();
    expect(transport.pending).toHaveLength(1);
  });

  it("uses sendBeacon with a CORS-safelisted text/plain body on pagehide", async () => {
    const beacons: Blob[] = [];
    const { transport, storage } = setup({
      sendBeacon: (_u, d) => {
        beacons.push(d);
        return true;
      },
    });
    transport.enable();
    transport.enqueue(ev(0));
    transport.enqueue(ev(1));
    transport.flushBeacon();
    expect(beacons).toHaveLength(1);
    expect(beacons[0]?.type).toMatch(/^text\/plain/);
    expect(JSON.parse(await beacons[0]!.text())).toEqual({ events: [ev(0), ev(1)] });
    expect(transport.pending).toHaveLength(0);
    expect(storage.getItem(KEY)).toBeNull();
  });

  it("keeps events in storage when sendBeacon refuses", () => {
    const { transport, storage } = setup({ sendBeacon: () => false });
    transport.enable();
    transport.enqueue(ev(0));
    transport.flushBeacon();
    expect(transport.pending).toHaveLength(1);
    expect(JSON.parse(storage.getItem(KEY) ?? "[]")).toHaveLength(1);
  });

  it("resends queues left behind by earlier page loads, then removes them", async () => {
    const { transport, storage, bodies } = setup();
    const oldKey = STORAGE_PREFIX + "00000000-0000-4000-8000-0000000000aa";
    storage.setItem(oldKey, JSON.stringify([ev(5, "00000000-0000-4000-8000-0000000000aa")]));
    transport.enable();
    await vi.waitFor(() => expect(storage.getItem(oldKey)).toBeNull());
    expect(bodies[0]).toEqual({ events: [ev(5, "00000000-0000-4000-8000-0000000000aa")] });
  });

  it("works without storage (memory only)", async () => {
    const { transport, bodies } = setup({ storage: null });
    transport.enable();
    transport.enqueue(ev(0));
    await transport.flush();
    expect(bodies).toHaveLength(1);
  });

  it("survives a throwing storage", async () => {
    const bad = new MemStorage();
    bad.setItem = () => {
      throw new Error("QuotaExceeded");
    };
    const { transport } = setup({ storage: bad });
    transport.enable();
    expect(() => transport.enqueue(ev(0))).not.toThrow();
    expect(transport.pending).toHaveLength(1);
  });

  it("with an empty endpoint only echoes to the console", async () => {
    const debug = vi.spyOn(console, "debug").mockImplementation(() => undefined);
    const { transport, fetchFn } = setup({}, "");
    transport.enable();
    transport.enqueue(ev(0));
    await transport.flush(true);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(debug).toHaveBeenCalled();
    debug.mockRestore();
  });

  it("flushAll drains a large queue in batches", async () => {
    const { transport, bodies } = setup();
    transport.enable();
    for (let i = 0; i < 450; i++) transport.enqueue(ev(i));
    const ok = await transport.flushAll(10_000);
    expect(ok).toBe(true);
    expect(bodies.map((b) => (b as { events: unknown[] }).events.length)).toEqual([200, 200, 50]);
  });
});
