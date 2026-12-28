import { LANDSCAPES, type SequenceEvent, type SequenceFile } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { testConfig } from "../../test/fixtures.ts";
import { SEQUENCES, WEATHER_TEXTS } from "../data.ts";
import { WONDER_NAMES } from "../camera/subjects.ts";
import { fillWonder } from "../camera/targeting.ts";

/**
 * Sequence rules (wind traveller PRD §6, §15): exact counts, window rules, no overlaps, 2 of 4 SU
 * lead to an interruption, 2 unannounced interruptions; NU and SU cues matched in presentation and
 * caption length. One test per sequence file. Since the photo journey (R-K2) every NU and SU caption
 * and card line is a template naming the event's target wonder; lengths are compared with the
 * longest name filled in.
 */
const config = testConfig();
/** The longest wonder name: the template lengths are compared with it filled in. */
const LONGEST = Object.keys(WONDER_NAMES).sort(
  (a, b) => WONDER_NAMES[b]!.split(" ").length - WONDER_NAMES[a]!.split(" ").length,
)[0]!;
const words = (id: string | null) => (id ? fillWonder(WEATHER_TEXTS[id]!, LONGEST).trim().split(/\s+/).length : 0);

/** The event's windows in landscape clock ms: [baseline start, end of recovery]. */
export function span(e: SequenceEvent, c = config): { start: number; end: number } {
  const start = e.onsetMs - c.baselineMs;
  if (e.type === "BI") return { start, end: e.onsetMs + c.interruptionMs + c.recoveryMs };
  const interruption = e.outcome === "interruption" ? c.interruptionMs : 0;
  return { start, end: e.onsetMs + c.resolutionMs + interruption + c.recoveryMs };
}

const files = Object.values(SEQUENCES) as SequenceFile[];

describe("sequence files", () => {
  it("S1 and S2 (main) and R1 and R2 (retest) exist", () => {
    expect(Object.keys(SEQUENCES).sort()).toEqual(["R1", "R2", "S1", "S2"]);
  });

  it("R1 and R2 have the structure of S1 and S2 with other captions and the other cue visual", () => {
    for (const [r, s] of [
      ["R1", "S1"],
      ["R2", "S2"],
    ] as const) {
      const structure = (f: SequenceFile) => f.events.map((e) => [e.eventId, e.landscape, e.onsetMs, e.type, e.outcome]);
      expect(structure(SEQUENCES[r])).toEqual(structure(SEQUENCES[s]));
      const own = (f: SequenceFile) =>
        new Set(
          [
            ...f.events.flatMap((e) => [e.cueText, e.resolveText, e.cueCard, e.resolveCard, e.endCard]),
            ...Object.values(f.landscapeCard),
          ].filter(Boolean),
        );
      const shared = [...own(SEQUENCES[r])].filter((id) => own(SEQUENCES[s]).has(id));
      expect(shared, `${r} shares texts with ${s}`).toEqual([]);
      expect(SEQUENCES[r].presentation.visual).not.toBe(SEQUENCES[s].presentation.visual);
      // the same strength of change: only the look differs
      expect({ ...SEQUENCES[r].presentation, visual: null }).toEqual({ ...SEQUENCES[s].presentation, visual: null });
    }
  });

  for (const seq of files) {
    describe(seq.id, () => {
      const ev = seq.events;
      it("12 events: 4 NU, 4 SU (2 of them lead to an interruption), 2 unannounced interruptions", () => {
        const nu = ev.filter((e) => e.type === "NU");
        const su = ev.filter((e) => e.type === "SU");
        const bi = ev.filter((e) => e.type === "BI");
        expect(nu).toHaveLength(4);
        expect(su).toHaveLength(4);
        expect(bi).toHaveLength(2);
        expect(su.filter((e) => e.outcome === "interruption")).toHaveLength(2);
        expect(su.filter((e) => e.outcome === "calm")).toHaveLength(2);
        expect(nu.every((e) => e.outcome === "pleasant" || e.outcome === "none")).toBe(true);
        expect(nu.filter((e) => e.outcome === "pleasant")).toHaveLength(2);
        expect(bi.every((e) => e.outcome === "interruption")).toBe(true);
        // 10 scheduled windows; with the 2 announced interruptions, 12 events
        expect(ev.length + su.filter((e) => e.outcome === "interruption").length).toBe(12);
      });

      it("ids are e01… in time order; 4 events per landscape counting interruptions", () => {
        const order = [...ev].sort(
          (a, b) => LANDSCAPES.indexOf(a.landscape) - LANDSCAPES.indexOf(b.landscape) || a.onsetMs - b.onsetMs,
        );
        expect(order.map((e) => e.eventId)).toEqual(ev.map((_, k) => `e${String(k + 1).padStart(2, "0")}`));
        for (const l of LANDSCAPES) {
          const own = ev.filter((e) => e.landscape === l);
          const count = own.length + own.filter((e) => e.type === "SU" && e.outcome === "interruption").length;
          expect(count, l).toBe(4);
        }
      });

      it("windows never overlap and each has a full baseline inside the landscape", () => {
        for (const l of LANDSCAPES) {
          const own = ev.filter((e) => e.landscape === l).map((e) => span(e));
          own.forEach((w, k) => {
            expect(w.start).toBeGreaterThanOrEqual(0);
            if (k > 0) expect(w.start).toBeGreaterThanOrEqual(own[k - 1]!.end);
          });
        }
      });

      it("text ids exist; cues and captions only on NU and SU; the card changes at the end of an announced interruption only", () => {
        for (const e of ev) {
          for (const id of [e.cueText, e.resolveText, e.cueCard, e.resolveCard, e.endCard])
            if (id) expect(WEATHER_TEXTS[id], id).toBeDefined();
          if (e.type === "BI")
            expect([e.cueText, e.resolveText, e.cueCard, e.resolveCard, e.endCard]).toEqual([null, null, null, null, null]);
          else {
            expect(e.cueText?.startsWith(e.type.toLowerCase() + "_cue_")).toBe(true);
            expect(e.cueCard?.startsWith(`${e.type.toLowerCase()}_card_wonder`)).toBe(true);
            expect(e.resolveCard).not.toBeNull();
            expect(e.endCard === null).toBe(e.outcome !== "interruption");
          }
        }
        for (const l of LANDSCAPES) expect(WEATHER_TEXTS[seq.landscapeCard[l]]).toBeDefined();
      });

      it("every cue caption and cue card names the event's target wonder (photo journey spec §5.2)", () => {
        for (const e of ev.filter((x) => x.type !== "BI")) {
          expect(WEATHER_TEXTS[e.cueText!], e.eventId).toContain("{wonder}");
          expect(WEATHER_TEXTS[e.cueCard!], e.eventId).toContain("{Wonder}");
        }
      });
    });
  }

  it("NU and SU are matched: one presentation for every cue of a sequence, captions within 2 words of each other", () => {
    // every cue of a file shares the file's one presentation (the schema allows no other); the main
    // sequences share theirs, and so do the retest sequences
    expect(SEQUENCES.S1.presentation).toEqual(SEQUENCES.S2.presentation);
    expect(SEQUENCES.R1.presentation).toEqual(SEQUENCES.R2.presentation);
    const ids = Object.keys(WEATHER_TEXTS);
    for (const [a, b] of [
      ["nu_cue_wonder", "su_cue_wonder"],
      ["nu_cue_r_wonder", "su_cue_r_wonder"],
      ["nu_card_wonder", "su_card_wonder"],
      ["nu_card_wonder_r", "su_card_wonder_r"],
    ] as const) {
      const lengths = ids.filter((id) => id === a || id === b).map(words);
      expect(lengths).toHaveLength(2);
      expect(Math.max(...lengths) - Math.min(...lengths), `${a}/${b}`).toBeLessThanOrEqual(2);
    }
  });

  it("a landscape lasts landscapeMs or until its last window ends (summary for OPEN_QUESTIONS K2)", () => {
    const lengths = files.map((seq) =>
      LANDSCAPES.map((l) => Math.max(config.landscapeMs, ...seq.events.filter((e) => e.landscape === l).map((e) => span(e).end))),
    );
    for (const ls of lengths) for (const ms of ls) expect(ms).toBeLessThanOrEqual(config.landscapeMs + 70_000);
    expect(lengths).toEqual([
      [300_000, 300_000, 361_000],
      [361_000, 300_000, 300_000],
      [300_000, 300_000, 361_000],
      [361_000, 300_000, 300_000],
    ]);
  });
});
