import { describe, expect, it } from "vitest";
import baseConfig from "../../public/research.config.json";
import { resolveConfig, withHashSwitches } from "./loadConfig.ts";

const q = (s: string) => new URLSearchParams(s);

describe("research.config.json and URL switches", () => {
  it("the shipped development config is valid and has the PRD §11 defaults", () => {
    const { config } = resolveConfig(baseConfig, q(""), false);
    expect(config).toMatchObject({
      mode: "K",
      version: "A",
      sequencePolicy: "counterbalanced",
      retest: false,
      idleThresholdMs: 15_000,
      kiteIdleMs: 45_000,
      landscapeMs: 300_000,
      baselineMs: 30_000,
      resolutionMs: 20_000,
      interruptionMs: 8_000,
      recoveryMs: 45_000,
      cursorHz: 30,
      timeScale: 1,
    });
  });

  it("speed, version and sequence only in debug-capable builds", () => {
    const sw = q("speed=8&version=B&sequence=S2");
    expect(resolveConfig(baseConfig, sw, false).config).toMatchObject({
      timeScale: 1,
      version: "A",
      sequencePolicy: "counterbalanced",
    });
    expect(resolveConfig(baseConfig, sw, true).config).toMatchObject({ timeScale: 8, version: "B", sequencePolicy: "S2" });
    expect(() => resolveConfig(baseConfig, q("speed=0"), true)).toThrow(/speed/);
    expect(() => resolveConfig(baseConfig, q("version=C"), true)).toThrow(/version/);
    expect(() => resolveConfig(baseConfig, q("sequence=S3"), true)).toThrow(/sequence/);
  });

  it("an interruption longer than 8 s is refused (PRD §12.1)", () => {
    expect(() => resolveConfig({ ...baseConfig, interruptionMs: 9_000 }, q(""), false)).toThrow(/invalid/);
  });

  it("hash switches for playtest pages; the query string wins; participant builds ignore them", () => {
    expect(Object.fromEntries(withHashSwitches(q(""), "#debug+speed4+B+S2", true))).toEqual({
      debug: "1",
      speed: "4",
      version: "B",
      sequence: "S2",
    });
    expect(withHashSwitches(q("version=A"), "#B", true).get("version")).toBe("A");
    expect([...withHashSwitches(q(""), "#debug+B", false)]).toEqual([]);
  });
});
