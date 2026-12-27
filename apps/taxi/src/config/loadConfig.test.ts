import { describe, expect, it } from "vitest";
import base from "../../public/research.config.json";
import { resolveConfig, withHashSwitches } from "./loadConfig.ts";

const q = (s: string) => new URLSearchParams(s);

describe("research.config.json", () => {
  it("is valid, with the PRD's defaults", () => {
    const { config } = resolveConfig(base, q(""), false);
    expect(config).toMatchObject({
      mode: "T",
      fares: 10,
      script: "data/shift-script.json",
      breakMs: [90_000, 135_000, 105_000, 95_000],
      logbookWindowMs: [30_000, 25_000, 25_000, 25_000],
      tokensPerFare: 20,
      tokenEuro: 0.05,
      strandedBonus: 8,
      shortOfMoney: 3,
      voucherTokens: 10,
      messageWindowMs: 20_000,
      setbackMs: { jam: 15_000, flat: 8000 },
      pathSampleHz: 10,
      puzzleMaxMs: 30_000,
      routeLengthTolerance: 0.05,
      radioStations: ["pop", "rock", "jazz", "classical", "folk", "talk", "off"],
      startStationPolicy: "counterbalanced",
      idleThresholdMs: 20_000,
      allowedDevices: ["desktop"],
      timeScale: 1,
    });
  });

  it("refuses a puzzle box that stays shut longer than 45 s, a setback over 15 s and another number of fares", () => {
    expect(() => resolveConfig({ ...base, puzzleMaxMs: 45_001 }, q(""), false)).toThrow(/invalid/);
    expect(() => resolveConfig({ ...base, fares: 7 }, q(""), false)).toThrow(/invalid/);
    expect(() => resolveConfig({ ...base, setbackMs: { jam: 15_001, flat: 8000 } }, q(""), false)).toThrow(/invalid/);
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
