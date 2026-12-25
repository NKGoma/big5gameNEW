import { describe, expect, it } from "vitest";
import base from "../../public/research.config.json";
import { resolveConfig, withHashSwitches } from "./loadConfig.ts";

const q = (s: string) => new URLSearchParams(s);

describe("research.config.json", () => {
  it("is valid, with the PRD's defaults", () => {
    const { config } = resolveConfig(base, q(""), false);
    expect(config).toMatchObject({
      mode: "T",
      fares: 8,
      breaksAfterFares: [1, 3, 6, 8],
      puzzleMaxMs: 60_000,
      routeLengthTolerance: 0.05,
      radioStations: ["pop", "rock", "jazz", "classical", "folk", "talk", "off"],
      startStationPolicy: "counterbalanced",
      idleThresholdMs: 20_000,
      allowedDevices: ["desktop"],
      timeScale: 1,
    });
  });

  it("refuses a puzzle box that stays shut longer than 60 s and other fares or breaks", () => {
    expect(() => resolveConfig({ ...base, puzzleMaxMs: 60_001 }, q(""), false)).toThrow(/invalid/);
    expect(() => resolveConfig({ ...base, fares: 7 }, q(""), false)).toThrow(/invalid/);
    expect(() => resolveConfig({ ...base, breaksAfterFares: [1, 2, 6, 8] }, q(""), false)).toThrow(/invalid/);
  });

  it("URL switches: pid, study, debug, speed, station; the last three only where debugging is allowed", () => {
    const dev = resolveConfig(base, q("pid=p7&study=s1&debug=1&speed=4&station=jazz"), true);
    expect(dev.participantId).toBe("p7");
    expect(dev.debug).toBe(true);
    expect(dev.config).toMatchObject({ studyId: "s1", timeScale: 4, startStationPolicy: "jazz" });
    const research = resolveConfig(base, q("pid=p7&study=s1&debug=1&speed=4&station=jazz"), false);
    expect(research.debug).toBe(false);
    expect(research.config).toMatchObject({ timeScale: 1, startStationPolicy: "counterbalanced" });
    expect(() => resolveConfig(base, q("speed=0"), true)).toThrow(/invalid speed/);
    expect(() => resolveConfig(base, q("station=polka"), true)).toThrow(/invalid station/);
  });

  it("hash words", () => {
    expect(withHashSwitches(q(""), "#debug+speed4", true).toString()).toBe("debug=1&speed=4");
    expect(withHashSwitches(q("speed=2"), "#debug+speed4", true).get("speed")).toBe("2");
    expect(withHashSwitches(q(""), "#debug+speed4", false).toString()).toBe("");
  });
});
