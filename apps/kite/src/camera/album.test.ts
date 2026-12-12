import { describe, expect, it } from "vitest";
import { POLAROID_MS, createAlbum, wondersDone, type SnapContext, type WindowContext } from "./album.ts";
import { aimFor } from "./camera.ts";
import { WONDERS, wondersOf } from "./subjects.ts";

function setup() {
  const logged: { type: string; payload: Record<string, unknown> }[] = [];
  let now = 0;
  const timers: { at: number; fn: () => void }[] = [];
  const album = createAlbum({
    logger: { log: (type: string, payload: Record<string, unknown>) => logged.push({ type, payload }) } as never,
    now: () => now,
    timers: {
      setTimeout: (fn, ms) => {
        const t = { at: now + ms, fn };
        timers.push(t);
        return t;
      },
      clearTimeout: (h) => {
        const i = timers.indexOf(h as never);
        if (i >= 0) timers.splice(i, 1);
      },
    },
  });
  const advance = (ms: number) => {
    now += ms;
    for (const t of timers.filter((x) => x.at <= now)) {
      timers.splice(timers.indexOf(t), 1);
      t.fn();
    }
  };
  return { album, logged, advance };
}

const at = (id: string, windowContext: WindowContext = "none", hidden: string[] = []): SnapContext => {
  const w = WONDERS.find((x) => x.id === id)!;
  const aim = aimFor(w)!;
  return {
    landscape: w.landscape,
    subjects: wondersOf(w.landscape),
    kite: aim.kite,
    view: aim.viewpoint,
    hidden: new Set(hidden),
    windowContext,
  };
};

describe("Snap and the album (photo journey spec §3)", () => {
  it("a wonder in frame: one photo, logged; nothing in frame: nothing happens, the press is logged", () => {
    const { album, logged } = setup();
    expect(album.snap(at("windmill"))?.id).toBe("windmill");
    expect(logged[0]).toMatchObject({
      type: "photo_snap",
      payload: { subjectId: "windmill", subjectType: "wonder", landscape: "meadow", isRetake: false, movementType: "snap" },
    });
    expect(logged[0]!.payload.inFramePct as number).toBeGreaterThanOrEqual(0.6);
    expect(album.store.getState().photos.windmill?.takes).toBe(1);
    const empty = { ...at("windmill"), kite: { x: 0.5, y: 0.08 } };
    expect(album.snap(empty)).toBeNull();
    expect(logged[1]!.payload).toMatchObject({ subjectId: "none", subjectType: "none", covered: false });
    expect(album.store.getState().shots).toBe(1);
  });

  it("the feedback is identical for every photo, in every window", () => {
    const shapes = (["baseline", "cue", "interruption", "recovery", "none"] as const).map((w) => {
      const { album, advance } = setup();
      album.snap(at("ponies", w));
      const p = album.store.getState().polaroid!;
      advance(POLAROID_MS - 1);
      const still = album.store.getState().polaroid !== null;
      advance(1);
      return { ms: p.until, still, after: album.store.getState().polaroid };
    });
    for (const s of shapes) expect(s).toEqual(shapes[0]);
    expect(shapes[0]).toEqual({ ms: POLAROID_MS, still: true, after: null });
  });

  it("retakes are logged and the album keeps the latest photo", () => {
    const { album, logged } = setup();
    album.snap(at("lighthouse"));
    album.snap(at("lighthouse", "recovery"));
    expect(logged.map((e) => e.payload.isRetake)).toEqual([false, true]);
    expect(album.store.getState().photos.lighthouse?.takes).toBe(2);
    expect(wondersDone(album.store.getState().photos)).toBe(1);
  });

  it("a wonder under the mist cannot be photographed (the press is logged as covered)", () => {
    const { album, logged } = setup();
    expect(album.snap(at("stone_arch", "interruption", ["stone_arch"]))).toBeNull();
    expect(logged[0]!.payload).toMatchObject({
      subjectId: "stone_arch",
      subjectType: "none",
      covered: true,
      windowContext: "interruption",
    });
    expect(album.store.getState().photos).toEqual({});
  });

  it("album open and close are logged with the wonders done", () => {
    const { album, logged, advance } = setup();
    album.snap(at("windmill"));
    album.openAlbum();
    advance(2_500);
    album.closeAlbum();
    expect(logged.slice(1)).toEqual([
      { type: "album_open", payload: { wondersDone: 1 } },
      { type: "album_close", payload: { openMs: 2_500, wondersDone: 1 } },
    ]);
  });
});
