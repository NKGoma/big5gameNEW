import { BoatDesignSchema, type BoatDesign, type FestivalConfig } from "@little-worlds/schema";

/**
 * The cosmetic boat design kept between the two days (festival PRD §4.1, §10):
 * `GET/PUT <profileEndpoint>/<studyId>/<pid>`. Nothing else carries over. Every failure is
 * silent: day 2 then sails the default design.
 */
function profileUrl(config: Pick<FestivalConfig, "profileEndpoint" | "studyId">, pid: string): string | null {
  const base = config.profileEndpoint.trim().replace(/\/+$/, "");
  if (!base) return null;
  return `${base}/${encodeURIComponent(config.studyId)}/${encodeURIComponent(pid)}`;
}

export async function loadProfile(
  config: Pick<FestivalConfig, "profileEndpoint" | "studyId">,
  pid: string,
  fetchImpl: typeof fetch = (...a) => globalThis.fetch(...a),
  timeoutMs = 2500,
): Promise<BoatDesign | null> {
  const url = profileUrl(config, pid);
  if (!url) return null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetchImpl(url, { cache: "no-store", signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const parsed = BoatDesignSchema.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function saveProfile(
  config: Pick<FestivalConfig, "profileEndpoint" | "studyId">,
  pid: string,
  design: BoatDesign,
  fetchImpl: typeof fetch = (...a) => globalThis.fetch(...a),
): Promise<boolean> {
  const url = profileUrl(config, pid);
  if (!url) return false;
  try {
    const res = await fetchImpl(url, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(BoatDesignSchema.parse(design)),
      keepalive: true,
    });
    return res.ok;
  } catch {
    return false;
  }
}
