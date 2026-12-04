import { describe, expect, it } from "vitest";
import { TEST_IDS, makeTestSession } from "../../test/fixtures.ts";
import { computeArchiveOrder, computeSeed, hashString, mulberry32, shuffle, uuidV4 } from "./rng.ts";

describe("seeded randomization", () => {
  it("hashString is deterministic and spreads inputs", () => {
    expect(hashString("study:p1")).toBe(hashString("study:p1"));
    expect(hashString("study:p1")).not.toBe(hashString("study:p2"));
  });

  it("mulberry32 reproduces the same sequence for the same seed", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const xs = Array.from({ length: 10 }, () => a());
    const ys = Array.from({ length: 10 }, () => b());
    expect(xs).toEqual(ys);
    for (const x of xs) expect(x >= 0 && x < 1).toBe(true);
  });

  it("shuffle returns a permutation", () => {
    const out = shuffle(TEST_IDS, mulberry32(7));
    expect(out.slice().sort()).toEqual(TEST_IDS.slice().sort());
    expect(out).not.toEqual(TEST_IDS);
  });

  it("same (studyId, participantId) gives the same archive order across reloads", () => {
    const s1 = computeSeed("participant", "study", "p1", "session-a");
    const s2 = computeSeed("participant", "study", "p1", "session-b");
    expect(s1).toBe(s2);
    expect(computeArchiveOrder(TEST_IDS, s1)).toEqual(computeArchiveOrder(TEST_IDS, s2));
    // two simulated page loads (different sessionIds) -> same order
    const a = makeTestSession("C", {}, "participant-x").session;
    const b = makeTestSession("C", {}, "participant-x").session;
    expect(a.archiveOrder).toEqual(b.archiveOrder);
  });

  it("different participants usually get different orders", () => {
    const orders = new Set(
      Array.from({ length: 20 }, (_, i) =>
        computeArchiveOrder(TEST_IDS, computeSeed("participant", "s", `p${i}`, "x")).join(","),
      ),
    );
    expect(orders.size).toBe(20);
  });

  it("archive order does not depend on manifest order", () => {
    const seed = computeSeed("participant", "s", "p", "x");
    expect(computeArchiveOrder(TEST_IDS.slice().reverse(), seed)).toEqual(computeArchiveOrder(TEST_IDS, seed));
  });

  it("session seed policy depends on the session id only", () => {
    expect(computeSeed("session", "s", "p", "a")).toBe(computeSeed("session", "t", "q", "a"));
    expect(computeSeed("session", "s", "p", "a")).not.toBe(computeSeed("session", "s", "p", "b"));
  });

  it("uuidV4 produces valid v4 uuids", () => {
    expect(uuidV4()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    const fake = { getRandomValues: (b: Uint8Array) => b.fill(255) } as unknown as Crypto;
    expect(uuidV4(fake)).toMatch(/^ffffffff-ffff-4fff-bfff-ffffffffffff$/);
  });
});
