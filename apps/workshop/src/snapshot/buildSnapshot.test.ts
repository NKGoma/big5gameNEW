import { StationSnapshotSchema, TOOL_IDS, type ToolId } from "@little-worlds/schema";
import { describe, expect, it } from "vitest";
import { PROJECTS, projectForStation } from "../projects/projects.ts";
import { cleanStart, homeHook, type StationTraceState, type ToolLoc } from "../stations/types.ts";
import { buildSnapshot } from "./buildSnapshot.ts";

const sailboat = projectForStation(1); // saw, hammer, clamp, brush; extras: screwdriver, sanding_block

function withTools(over: Partial<Record<ToolId, ToolLoc>>, rest: Partial<StationTraceState> = {}): StationTraceState {
  const s = cleanStart(1);
  return { ...s, tools: { ...s.tools, ...over }, ...rest };
}

const at = (place: "bench" | "floor" | "toy" | "other"): ToolLoc => ({ at: place, x: 50, y: 50 });

describe("buildSnapshot", () => {
  it("the clean start: everything stored, nothing open, no scraps", () => {
    const snap = buildSnapshot(cleanStart(1), sailboat, "leave", 1000);
    expect(snap).toEqual({
      stationId: 1,
      trigger: "leave",
      toolsRequired: 4,
      requiredToolsStored: 4,
      requiredToolsOnHomeHook: 4,
      extraToolsOut: 0,
      toolLocations: Object.fromEntries(TOOL_IDS.map((t) => [t, "hook"])),
      tinsOpen: 0,
      scrapsSpawned: 0,
      scrapsRemaining: 0,
      clutterItems: 0,
      sandingScrapsSpawned: 0,
      sandingScrapsRemaining: 0,
      sandingBlockOut: false,
      msSinceTestPressed: null,
    });
    expect(StationSnapshotSchema.safeParse(snap).success).toBe(true);
  });

  it("reports every tool location", () => {
    const snap = buildSnapshot(
      withTools({ saw: at("bench"), hammer: at("floor"), clamp: at("toy"), brush: at("other") }),
      sailboat,
      "leave",
      0,
    );
    expect(snap.toolLocations).toEqual({
      hammer: "floor",
      screwdriver: "hook",
      brush: "other",
      clamp: "toy",
      saw: "bench",
      sanding_block: "hook",
    });
    expect(snap.requiredToolsStored).toBe(0);
    expect(snap.requiredToolsOnHomeHook).toBe(0);
    expect(snap.clutterItems).toBe(4);
  });

  it("any hook counts as stored; only the own hook counts as home", () => {
    // saw and hammer swap hooks; clamp on its own hook; brush on the bench
    const snap = buildSnapshot(
      withTools({
        saw: { at: "hook", hook: homeHook("hammer") },
        hammer: { at: "hook", hook: homeHook("saw") },
        brush: at("bench"),
      }),
      sailboat,
      "leave",
      0,
    );
    expect(snap.requiredToolsStored).toBe(3);
    expect(snap.requiredToolsOnHomeHook).toBe(1);
  });

  it("counts extra (non-required) tools out separately; the sanding block apart from them", () => {
    const snap = buildSnapshot(withTools({ screwdriver: at("floor"), sanding_block: at("bench") }), sailboat, "leave", 0);
    expect(snap.extraToolsOut).toBe(1);
    expect(snap.sandingBlockOut).toBe(true);
    expect(snap.requiredToolsStored).toBe(4);
    expect(snap.clutterItems).toBe(1);
    expect(StationSnapshotSchema.safeParse(snap).success).toBe(true);
    // the same tool is required at station 2, so it is not "extra" there
    const loco = buildSnapshot({ ...withTools({ screwdriver: at("floor") }), stationId: 2 }, projectForStation(2), "leave", 0);
    expect(loco.extraToolsOut).toBe(0);
    expect(loco.requiredToolsStored).toBe(3);
  });

  it("counts open tins and remaining scraps (bench and floor, not the bin)", () => {
    const scraps = [
      { id: 0, loc: { at: "bench" as const, x: 1, y: 1 } },
      { id: 1, loc: { at: "floor" as const, x: 1, y: 1 } },
      { id: 2, loc: { at: "bin" as const, x: 1, y: 1 } },
    ];
    for (const [tins, open] of [
      [{ fasteners: false, paint: false }, 0],
      [{ fasteners: true, paint: false }, 1],
      [{ fasteners: false, paint: true }, 1],
      [{ fasteners: true, paint: true }, 2],
    ] as const) {
      const snap = buildSnapshot(withTools({}, { tins: { ...tins }, scraps, scrapsSpawned: 6 }), sailboat, "test", 0);
      expect(snap.tinsOpen).toBe(open);
      expect(snap.scrapsSpawned).toBe(6);
      expect(snap.scrapsRemaining).toBe(2);
      expect(snap.clutterItems).toBe(open + 2);
    }
  });

  it("msSinceTestPressed is the time since Test, or null before it", () => {
    expect(buildSnapshot(withTools({}, { testPressedAt: 5000 }), sailboat, "leave", 12_345.6).msSinceTestPressed).toBe(7346);
    expect(buildSnapshot(withTools({}, { testPressedAt: 5000 }), sailboat, "test", 5000).msSinceTestPressed).toBe(0);
    expect(buildSnapshot(withTools({}), sailboat, "leave", 9000).msSinceTestPressed).toBeNull();
  });

  it("is a pure function: same state, same snapshot, input untouched", () => {
    const s = withTools({ saw: at("toy") }, { tins: { fasteners: true, paint: false } });
    const copy = structuredClone(s);
    expect(buildSnapshot(s, sailboat, "leave", 10)).toEqual(buildSnapshot(s, sailboat, "leave", 10));
    expect(s).toEqual(copy);
  });

  it("every project's snapshot has the constant denominator of 4", () => {
    for (const p of PROJECTS) expect(buildSnapshot(cleanStart(p.stationId), p, "leave", 0).toolsRequired).toBe(4);
  });

  it("keeps sanding out of the residue: saw scraps only in scraps*, sanding scraps and the block reported apart", () => {
    const scraps = [
      ...[0, 1, 2, 3, 4, 5].map((id) => ({ id, loc: { at: (id < 4 ? "bin" : "bench") as "bin" | "bench", x: 1, y: 1 } })),
      ...[6, 7, 8].map((id) => ({
        id,
        loc: { at: (id === 6 ? "bin" : "floor") as "bin" | "floor", x: 1, y: 1 },
        source: "sanding" as const,
      })),
    ];
    const snap = buildSnapshot(withTools({ sanding_block: at("bench") }, { scraps, scrapsSpawned: 9 }), sailboat, "leave", 0);
    expect(snap).toMatchObject({
      scrapsSpawned: 6,
      scrapsRemaining: 2,
      extraToolsOut: 0,
      clutterItems: 2,
      sandingScrapsSpawned: 3,
      sandingScrapsRemaining: 2,
      sandingBlockOut: true,
    });
    expect(StationSnapshotSchema.safeParse(snap).success).toBe(true);
  });
});
