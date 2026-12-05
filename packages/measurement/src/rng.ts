/**
 * Seeded randomization. The platform PRNG (Math dot random) is banned in measurement-relevant code
 * (enforced by ESLint and by test/no-math-random.test.ts).
 */

/** FNV-1a, 32-bit. Deterministic string -> uint32 hash. */
export function hashString(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: small, fast, seeded PRNG returning floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates shuffle into a new array. */
export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i] as T;
    out[i] = out[j] as T;
    out[j] = tmp;
  }
  return out;
}

export type SeedPolicy = "participant" | "session";

/**
 * "participant": hash(studyId + participantId), so a reload reproduces the same order.
 * "session": hash(sessionId), a fresh order on every load.
 * A ":" separator keeps ("ab","c") and ("a","bc") apart.
 */
export function computeSeed(policy: SeedPolicy, studyId: string, participantId: string, sessionId: string): number {
  return policy === "participant" ? hashString(`${studyId}:${participantId}`) : hashString(sessionId);
}

/**
 * The participant's archive order. The same permutation is used for the rating order
 * (Modes A and B) and the archive grid (Modes B and C). Ids are sorted first so that
 * reordering the manifest file does not change anyone's order.
 */
export function computeArchiveOrder(ids: readonly string[], seed: number): string[] {
  const sorted = ids.slice().sort();
  return shuffle(sorted, mulberry32(seed));
}

/** RFC 4122 v4 uuid from the platform CSPRNG (never the unseeded Math PRNG). */
export function uuidV4(cryptoImpl: Crypto = globalThis.crypto): string {
  if (typeof cryptoImpl.randomUUID === "function") return cryptoImpl.randomUUID();
  const b = cryptoImpl.getRandomValues(new Uint8Array(16));
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
