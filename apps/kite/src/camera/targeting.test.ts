import { describe, expect, it } from "vitest";
import weather from "../../data/weather-events.json" with { type: "json" };
import { aimFor } from "./camera.ts";
import { WONDERS, WONDER_NAMES, wondersOf } from "./subjects.ts";
import { chooseTarget, fillWonder, shortName } from "./targeting.ts";

const texts = weather.texts as Record<string, string>;
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

describe("event targeting (photo journey spec §5.1)", () => {
  it("the one wonder still missing, wherever the camera is", () => {
    for (const w of WONDERS) {
      const other = wondersOf(w.landscape).find((o) => o.id !== w.id)!;
      const aim = aimFor(other)!; // the camera looks at the photographed one
      expect(chooseTarget(w.landscape, new Set([other.id]), aim.kite, aim.viewpoint)).toEqual({
        target: w.id,
        targetPhotographed: false,
      });
    }
  });

  it("with both missing or both photographed: the one nearest the camera", () => {
    for (const w of WONDERS) {
      const aim = aimFor(w)!;
      expect(chooseTarget(w.landscape, new Set(), aim.kite, aim.viewpoint)).toEqual({ target: w.id, targetPhotographed: false });
      const both = new Set(wondersOf(w.landscape).map((x) => x.id));
      expect(chooseTarget(w.landscape, both, aim.kite, aim.viewpoint)).toEqual({ target: w.id, targetPhotographed: true });
    }
  });

  it("is deterministic: the same album and camera give the same target", () => {
    const kite = { x: 0.5, y: 0.45 };
    for (const l of ["meadow", "coast", "summit"] as const)
      expect(chooseTarget(l, new Set(), kite, 1)).toEqual(chooseTarget(l, new Set(), kite, 1));
  });
});

describe("captions name the target (photo journey spec §5.2)", () => {
  it("fills {wonder} and {Wonder}", () => {
    expect(fillWonder("Mist is gathering near {wonder}.", "lighthouse")).toBe("Mist is gathering near the lighthouse.");
    expect(fillWonder("{Wonder}: mist gathering.", "lighthouse")).toBe("Lighthouse: mist gathering.");
    expect(shortName("windmill")).toBe("Old windmill");
    expect(fillWonder("The wind has settled.", null)).toBe("The wind has settled.");
  });

  it("NU and SU cue templates match within 2 words with the longest wonder name filled in", () => {
    const longest = WONDERS.map((w) => w.id).sort((a, b) => words(WONDER_NAMES[b]!) - words(WONDER_NAMES[a]!))[0]!;
    for (const [nu, su] of [
      ["nu_cue_wonder", "su_cue_wonder"],
      ["nu_cue_r_wonder", "su_cue_r_wonder"],
      ["nu_card_wonder", "su_card_wonder"],
      ["nu_card_wonder_r", "su_card_wonder_r"],
    ] as const) {
      const a = words(fillWonder(texts[nu]!, longest));
      const b = words(fillWonder(texts[su]!, longest));
      expect(Math.abs(a - b), `${nu}/${su}`).toBeLessThanOrEqual(2);
    }
  });

  it("the spec's wording (TO VERIFY)", () => {
    // the spec's NU line ("…The light might change.") is 3 words shorter than its SU line, beyond
    // its own ±2 rule: "for a moment" (as in the SU line) evens them (OPEN_QUESTIONS, R-K2)
    expect(texts.nu_cue_wonder).toBe("Clouds are drifting toward {wonder}. The light might change for a moment.");
    expect(texts.su_cue_wonder).toBe("Mist is gathering near {wonder}. It might hide it for a moment.");
    expect(texts.su_res_wonder_calm).toBe("The mist has thinned.");
    expect(texts.bi_indicator).toBe("The wind will be back in a moment");
  });
});
