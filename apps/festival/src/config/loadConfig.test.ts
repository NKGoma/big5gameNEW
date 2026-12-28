import { describe, expect, it } from "vitest";
import baseConfig from "../../public/research.config.json";
import { resolveConfig, withHashSwitches } from "./loadConfig.ts";

const q = (s: string) => new URLSearchParams(s);

describe("festival config", () => {
  it("the shipped config is valid: one session, 9 min making, 5 min delivery, 4 of 8 pieces, modules off", () => {
    const { config } = resolveConfig(baseConfig, q(""), false);
    expect(config).toMatchObject({
      mode: "F",
      makingMs: 540_000,
      deliveryMs: 300_000,
      piecesRequired: 4,
      piecesMax: 8,
      floatTestMs: 30_000,
      groupDecisionWaitMs: 6000,
      proximityRadius: 0.15,
      timeScale: 1,
    });
    expect(config).not.toHaveProperty("day");
    expect(config).not.toHaveProperty("afternoonMs");
    expect(config.modules).toEqual({ echoes: false, compensation: false, conflicts: false });
  });

  it("?day= is gone: it no longer changes anything", () => {
    expect(resolveConfig(baseConfig, q("day=2"), false).config).toEqual(resolveConfig(baseConfig, q(""), false).config);
  });

  it("?speed= only in debug-capable builds", () => {
    expect(resolveConfig(baseConfig, q("speed=10"), false).config.timeScale).toBe(1);
    expect(resolveConfig(baseConfig, q("speed=10"), true).config.timeScale).toBe(10);
    expect(() => resolveConfig(baseConfig, q("speed=0"), true)).toThrow(/speed/);
  });
});

describe("hash switches (debug-capable builds only)", () => {
  const q = (search: string, hash: string, allowed = true) =>
    withHashSwitches(new URLSearchParams(search), hash, allowed).toString();
  it("words in the hash become the development parameters; the query string wins", () => {
    expect(q("", "#debug+speed4")).toBe("debug=1&speed=4");
    expect(q("speed=2", "#speed4")).toBe("speed=2");
    expect(q("pid=x", "#nothing+day2")).toBe("pid=x");
  });
  it("participant builds ignore the hash", () => {
    expect(q("", "#debug+speed4", false)).toBe("");
  });
});
