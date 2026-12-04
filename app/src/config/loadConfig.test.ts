import { describe, expect, it } from "vitest";
import baseConfig from "../../public/research.config.json";
import manifest from "../../public/artworks/manifest.json";
import { ConfigError, completionUrl, parseManifest, resolveConfig } from "./loadConfig.ts";

describe("resolveConfig", () => {
  it("accepts the shipped research.config.json and defaults to Mode C", () => {
    const r = resolveConfig(baseConfig, new URLSearchParams(""), true);
    expect(r.config.mode).toBe("C");
    expect(r.participantId).toBeNull();
    expect(r.debug).toBe(false);
  });

  it("applies URL overrides", () => {
    const r = resolveConfig(baseConfig, new URLSearchParams("mode=a&study=pilot_1&pid=ABC123&debug=1"), true);
    expect(r.config.mode).toBe("A");
    expect(r.config.studyId).toBe("pilot_1");
    expect(r.participantId).toBe("ABC123");
    expect(r.debug).toBe(true);
  });

  it("ignores ?debug=1 when debug is not allowed (production)", () => {
    expect(resolveConfig(baseConfig, new URLSearchParams("debug=1"), false).debug).toBe(false);
  });

  it("rejects bad overrides", () => {
    expect(() => resolveConfig(baseConfig, new URLSearchParams("mode=D"), true)).toThrow(ConfigError);
    expect(() => resolveConfig(baseConfig, new URLSearchParams("study=../x"), true)).toThrow(ConfigError);
    expect(() => resolveConfig(baseConfig, new URLSearchParams(`pid=${"x".repeat(200)}`), true)).toThrow(ConfigError);
  });

  it("rejects an invalid config file", () => {
    expect(() => resolveConfig({ ...baseConfig, idleThresholdMs: -1 }, new URLSearchParams(""), true)).toThrow(ConfigError);
  });
});

describe("parseManifest", () => {
  it("accepts the shipped manifest", () => {
    expect(parseManifest(manifest).artworks).toHaveLength(24);
  });
  it("rejects a manifest with the wrong composition", () => {
    expect(() => parseManifest({ ...manifest, artworks: manifest.artworks.slice(1) })).toThrow(/expected 24/);
  });
});

describe("completionUrl", () => {
  it("fills placeholders", () => {
    expect(completionUrl("https://x.example/done?p={pid}&s={study}", { pid: "a b", study: "s1", session: "u" })).toBe(
      "https://x.example/done?p=a%20b&s=s1",
    );
  });
});
