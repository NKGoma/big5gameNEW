import { DEFAULT_BOAT } from "@little-worlds/schema";
import { describe, expect, it, vi } from "vitest";
import baseConfig from "../../public/research.config.json";
import { resolveConfig } from "./loadConfig.ts";
import { loadProfile, saveProfile } from "./profile.ts";

const q = (s: string) => new URLSearchParams(s);

describe("festival config", () => {
  it("the shipped config is valid: day 1, 10 min afternoon, modules off, time scale 1", () => {
    const { config } = resolveConfig(baseConfig, q(""), false);
    expect(config).toMatchObject({
      mode: "F",
      day: 1,
      afternoonMs: 600_000,
      groupDecisionWaitMs: 6000,
      proximityRadius: 0.15,
      timeScale: 1,
    });
    expect(config.modules).toEqual({ echoes: false, compensation: false, conflicts: false });
  });

  it("?day= picks the day; anything but 1 or 2 is an error", () => {
    expect(resolveConfig(baseConfig, q("day=2"), false).config.day).toBe(2);
    expect(() => resolveConfig(baseConfig, q("day=3"), false)).toThrow(/day/);
  });

  it("?speed= only in debug-capable builds", () => {
    expect(resolveConfig(baseConfig, q("speed=10"), false).config.timeScale).toBe(1);
    expect(resolveConfig(baseConfig, q("speed=10"), true).config.timeScale).toBe(10);
    expect(() => resolveConfig(baseConfig, q("speed=0"), true)).toThrow(/speed/);
  });
});

describe("profile (cosmetic boat design only)", () => {
  const cfg = { profileEndpoint: "https://log.example.org/profile/", studyId: "s1" };

  it("PUTs the design and GETs it back by study and pid; no endpoint, no request", async () => {
    const f = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(DEFAULT_BOAT), { status: 200 }));
    expect(await saveProfile(cfg, "p 1", DEFAULT_BOAT, f as unknown as typeof fetch)).toBe(true);
    expect(f.mock.calls[0]![0]).toBe("https://log.example.org/profile/s1/p%201");
    expect(await loadProfile(cfg, "p 1", f as unknown as typeof fetch)).toEqual(DEFAULT_BOAT);
    const none = vi.fn();
    expect(await loadProfile({ ...cfg, profileEndpoint: "" }, "p", none)).toBeNull();
    expect(none).not.toHaveBeenCalled();
  });

  it("anything else is no profile: not found, bad JSON, extra fields, network errors", async () => {
    expect(await loadProfile(cfg, "p", async () => new Response("", { status: 404 }))).toBeNull();
    expect(await loadProfile(cfg, "p", async () => new Response(JSON.stringify({ ...DEFAULT_BOAT, extra: 1 })))).toBeNull();
    expect(await loadProfile(cfg, "p", async () => new Response("{"))).toBeNull();
    expect(
      await loadProfile(cfg, "p", async () => {
        throw new Error("offline");
      }),
    ).toBeNull();
  });
});
