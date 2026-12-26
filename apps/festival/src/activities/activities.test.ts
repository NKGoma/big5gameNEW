import { CONFIGURATIONS, type ActivityId } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { startedSession } from "../../test/fixtures.ts";
import { ACTIVITY_DEFS, EMOTES, QUIET_DEFS, SPOT_OCCUPANTS, activityPlan, emoteAt } from "./activities.ts";
import { createRun, type RunStore } from "./run.ts";

/** Plays a run to the end the same way whatever the spot: every tap, the first option, every scene watched. */
function playThrough(run: RunStore, advance: (ms: number) => void) {
  for (let guard = 0; guard < 100 && !run.getState().done; guard++) {
    const s = run.getState().step()!;
    if (s.kind === "tap") run.getState().tap();
    else if (s.kind === "choose") run.getState().choose(s.options[0]!.id);
    else advance(s.ms);
    advance(500);
  }
}

describe("matched configurations (PRD §5.2, guardrail D1 1)", () => {
  for (const { id } of ACTIVITY_DEFS) {
    it(`${id}: the same steps, duration and outcome at the solo, companion and group spots, at any watch length`, () => {
      for (const watchMs of [5_000, 10_000, 30_000, 60_000, 120_000]) {
        const [solo, ...others] = CONFIGURATIONS.map((c) => activityPlan(id, c, watchMs));
        for (const p of others) {
          expect(p.steps).toEqual(solo!.steps);
          expect(Math.abs(p.nominalMs - solo!.nominalMs)).toBeLessThanOrEqual(solo!.nominalMs * 0.05);
          expect(p.outcome).toBe(solo!.outcome);
        }
        expect(solo!.steps.filter((s) => s.kind === "watch" && s.linger).map((s) => (s as { ms: number }).ms)).toEqual([watchMs]);
      }
      // at the default (30 s) every activity lasts about 60-90 s (PRD §5.2)
      const nominal = activityPlan(id, "solo").nominalMs;
      expect(nominal).toBeGreaterThanOrEqual(60_000);
      expect(nominal).toBeLessThanOrEqual(90_000);
    });

    it(`${id}: played the same way, every spot logs the same completion and takes the same time`, () => {
      const results = CONFIGURATIONS.map((c) => {
        const { session, time, events } = startedSession();
        const run = createRun(
          {
            logger: session.logger,
            now: () => session.now(),
            timers: time,
            watch: () => session.activity.watch(),
            activeMsBetween: (a, b) => session.activity.activeMsBetween(a, b),
          },
          id as ActivityId,
          c,
        );
        playThrough(run, (ms) => time.advance(ms));
        const done = events().filter((e) => e.type === "activity_complete");
        expect(done).toHaveLength(1);
        return done[0]!.payload as { configuration: string; durationMs: number; activeMs: number; switched: boolean };
      });
      expect(results.map((r) => r.configuration)).toEqual([...CONFIGURATIONS]);
      expect(new Set(results.map((r) => r.durationMs)).size).toBe(1);
      expect(new Set(results.map((r) => r.activeMs)).size).toBe(1);
      // watch steps hold the tracker: no input during the whole run, yet all of it is active
      expect(results[0]!.activeMs).toBe(results[0]!.durationMs);
    });
  }

  it("companions only add presence: the solo spot is free, the others seat 1 and 3 regulars", () => {
    for (const { id } of ACTIVITY_DEFS) {
      expect(SPOT_OCCUPANTS[id].solo).toEqual([]);
      expect(SPOT_OCCUPANTS[id].companion).toHaveLength(1);
      expect(SPOT_OCCUPANTS[id].group).toHaveLength(3);
    }
  });

  it("emotes are the 3 generic ones, at fixed intervals, never at the start", () => {
    const seen = new Set<string>();
    for (let t = 0; t < 120_000; t += 250) {
      const e = emoteAt(t, 0);
      if (e) seen.add(e);
    }
    expect([...seen].sort()).toEqual([...EMOTES].sort());
    expect(emoteAt(0, 0)).toBeNull();
    expect(emoteAt(5_000, 1)).toBeNull();
  });

  it("moving to the solo spot keeps the progress and marks the run as switched", () => {
    const { session, time, events } = startedSession();
    const run = createRun(
      {
        logger: session.logger,
        now: () => session.now(),
        timers: time,
        watch: () => session.activity.watch(),
        activeMsBetween: (a, b) => session.activity.activeMsBetween(a, b),
      },
      "picnic",
      "group",
    );
    run.getState().tap();
    run.getState().moveTo("solo");
    expect(run.getState().tapsDone).toBe(1);
    playThrough(run, (ms) => time.advance(ms));
    const done = events().find((e) => e.type === "activity_complete")!;
    expect(done.payload).toMatchObject({ configuration: "group", switched: true });
  });
});

describe("quiet spots are a real activity of the same length (Lantern Night spec §2.2, guardrail LN 3)", () => {
  const median = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    const m = s.length / 2;
    return s.length % 2 ? s[Math.floor(m)]! : (s[m - 1]! + s[m]!) / 2;
  };
  for (const watchMs of [5_000, 30_000, 60_000])
    it(`each lasts the attractions' median ± 10% (closing scene ${watchMs / 1000} s)`, () => {
      const m = median(ACTIVITY_DEFS.map((a) => activityPlan(a.id, "solo", watchMs).nominalMs));
      for (const q of QUIET_DEFS) {
        const ms = activityPlan(q.id, "solo", watchMs).nominalMs;
        expect(ms, q.id).toBeGreaterThanOrEqual(m * 0.9);
        expect(ms, q.id).toBeLessThanOrEqual(m * 1.1);
      }
    });
  it("each has taps, a choice and watching, like the attractions", () => {
    for (const q of QUIET_DEFS) {
      const kinds = new Set(q.steps.map((s) => s.kind));
      expect([...kinds].sort(), q.id).toEqual(["choose", "tap", "watch"]);
    }
  });
});
