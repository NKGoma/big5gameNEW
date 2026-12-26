import { describe, expect, it } from "vitest";
import { TEST_IDS, makeTestSession } from "../../test/fixtures.ts";
import { mulberry32, shuffle } from "@little-worlds/measurement";
import { computeAutofill } from "./autofill.ts";
import { createMuseumStore } from "./store.ts";

function setup() {
  const { session } = makeTestSession("C");
  session.start();
  const store = createMuseumStore(session.archiveOrder, session.logger);
  const types = () => session.logger.events().map((e) => e.type);
  return { session, store, s: () => store.getState(), types, order: session.archiveOrder };
}

describe("computeAutofill", () => {
  const order = ["a", "b", "c", "d", "e", "f", "g", "h"];
  it("fills empty slots with undisplayed favorites first (archive order), then the rest in archive order", () => {
    const wall = [null, "c", null, null, null, null];
    const steps = computeAutofill(wall, new Set(["g", "c", "e"]), order);
    expect(steps).toEqual([
      { slot: 0, artworkId: "e" },
      { slot: 2, artworkId: "g" },
      { slot: 3, artworkId: "a" },
      { slot: 4, artworkId: "b" },
      { slot: 5, artworkId: "d" },
    ]);
  });
  it("does nothing on a full wall", () => {
    expect(computeAutofill(["a", "b", "c", "d", "e", "f"], new Set(), order)).toEqual([]);
  });

  it("always yields exactly 6 filled slots with distinct artworks (random walls and favorites)", () => {
    const rng = mulberry32(99);
    for (let trial = 0; trial < 500; trial++) {
      const ids = shuffle(TEST_IDS, rng);
      const wall: (string | null)[] = Array.from({ length: 6 }, (_, i) => (rng() < 0.4 ? (ids[i] as string) : null));
      const favs = new Set(TEST_IDS.filter(() => rng() < 0.3));
      const order = shuffle(TEST_IDS, rng);
      const steps = computeAutofill(wall, favs, order);
      const filled = wall.slice();
      for (const s of steps) filled[s.slot] = s.artworkId;
      expect(filled.every((x) => x !== null)).toBe(true);
      expect(new Set(filled).size).toBe(6);
      // rule check: chosen favorites come first, in archive order
      const chosen = steps.map((s) => s.artworkId);
      const expectedFavs = order.filter((id) => favs.has(id) && !wall.includes(id)).slice(0, steps.length);
      expect(chosen.slice(0, expectedFavs.length)).toEqual(expectedFavs);
      const rest = chosen.slice(expectedFavs.length);
      const expectedRest = order.filter((id) => !favs.has(id) && !wall.includes(id)).slice(0, rest.length);
      expect(rest).toEqual(expectedRest);
    }
  });
});

describe("museum store", () => {
  it("places, replaces, swaps and removes, logging each with the right payload", () => {
    const { session, store, s, order } = setup();
    const [a, b, c] = order as [string, string, string];
    s().place(a, 0, "drag");
    s().place(b, 0, "tap"); // replaces a
    s().place(c, 3, "keyboard");
    s().place(b, 3, "drag"); // b is on the wall -> moved: swap(0, 3)
    s().remove(0);
    expect(store.getState().wall).toEqual([null, null, null, b, null, null]);
    const evs = session.logger.events().slice(-5);
    expect(evs.map((e) => [e.type, e.payload])).toEqual([
      ["slot_place", { artworkId: a, slot: 0, source: "drag", replacedArtworkId: null }],
      ["slot_place", { artworkId: b, slot: 0, source: "tap", replacedArtworkId: a }],
      ["slot_place", { artworkId: c, slot: 3, source: "keyboard", replacedArtworkId: null }],
      ["slot_swap", { slotA: 0, slotB: 3 }],
      ["slot_remove", { artworkId: c, slot: 0 }],
    ]);
  });

  it("auto-fill fills all 6 slots, logs autofill plus slot_place(source auto)", () => {
    const { session, s, order } = setup();
    s().toggleFavorite(order[10] as string, "inspect");
    s().place(order[0] as string, 2, "drag");
    const steps = s().autofill("button");
    expect(steps).toHaveLength(5);
    expect(s().wall.every((x) => x !== null)).toBe(true);
    expect(s().wall[0]).toBe(order[10]); // favorite first
    const fill = session.logger.events().find((e) => e.type === "autofill");
    expect(fill?.payload).toMatchObject({ trigger: "button" });
    const autos = session.logger.events().filter((e) => e.type === "slot_place" && e.payload.source === "auto");
    expect(autos).toHaveLength(5);
  });

  it("opening fills empty slots (on_open), logs the final state, and locks editing", () => {
    const { session, s, types } = setup();
    s().setWall("sage");
    s().openMuseum();
    expect(types().slice(-8)).toEqual(["autofill", ...Array(6).fill("slot_place"), "museum_open"]);
    const open = session.logger.events().at(-1);
    expect(open?.type === "museum_open" && open.payload.wall.every((x) => x !== null)).toBe(true);
    expect(open?.type === "museum_open" && open.payload.settings.wall).toBe("sage");
    const n = session.logger.events().length;
    s().place("aw_01", 0, "drag");
    s().setLighting("spotlights");
    expect(session.logger.events()).toHaveLength(n);
    s().unlock();
    s().setLighting("spotlights");
    expect(types().at(-1)).toBe("customize");
  });

  it("opening a full museum does not log an empty on_open autofill", () => {
    const { s, types } = setup();
    s().autofill("button");
    s().openMuseum();
    expect(types().filter((t) => t === "autofill")).toHaveLength(1);
  });

  it("favorites unlock nothing and never change the wall size", () => {
    const { s, order } = setup();
    for (const id of order) s().toggleFavorite(id, "thumb");
    expect(s().favorites).toEqual(order);
    expect(s().wall).toHaveLength(6);
    s().toggleFavorite(order[3] as string, "inspect");
    expect(s().favorites).not.toContain(order[3]);
  });

  it("customization logs every change and skips no-ops", () => {
    const { session, s } = setup();
    s().setWall("warm-white"); // default: no-op
    s().setWall("terracotta");
    s().setLighting("warm-evening");
    s().setFrame("gilded");
    s().setFrame("natural-wood", 2);
    s().toggleFurniture("bench");
    s().toggleFurniture("bench");
    const cust = session.logger
      .events()
      .filter((e) => e.type === "customize")
      .map((e) => e.payload);
    expect(cust).toEqual([
      { target: "wall", value: "terracotta" },
      { target: "lighting", value: "warm-evening" },
      { target: "frame", value: "gilded" },
      { target: "frame", value: "natural-wood", slot: 2 },
      { target: "furniture", value: "bench:on" },
      { target: "furniture", value: "bench:off" },
    ]);
    expect(s().settings.frames).toEqual(["gilded", "gilded", "natural-wood", "gilded", "gilded", "gilded"]);
  });

  it("archive toggles are logged once per change", () => {
    const { s, types } = setup();
    s().setArchiveOpen(true);
    s().setArchiveOpen(true);
    s().setArchiveOpen(false);
    expect(types().filter((t) => t === "archive_toggle")).toHaveLength(2);
    expect(s().archiveSeen).toBe(true);
  });
});
