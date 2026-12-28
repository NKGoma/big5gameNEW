import type { ClientRect, CollisionDetection } from "@dnd-kit/core";
import { describe, expect, it } from "vitest";
import { ITEM_COVER_SHARE, collision } from "./StationScreen.tsx";

type Args = Parameters<CollisionDetection>[0];

const rect = (left: number, top: number, width: number, height: number): ClientRect => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});

/** A scene with the toy, the bench and one requested item (100 × 100 px at 400, 100). */
const ZONES: Record<string, ClientRect> = {
  scene: rect(0, 0, 1000, 600),
  bench: rect(50, 250, 700, 150),
  toy: rect(300, 180, 200, 200),
  "item:top": rect(800, 100, 60, 100),
};

function args(pointer: { x: number; y: number }, held: ClientRect, kind: "tool" | "scrap" = "tool", disabled = false): Args {
  const containers = Object.keys(ZONES).map((id) => ({
    id,
    disabled: id.startsWith("item:") && disabled,
    data: { current: {} },
  }));
  return {
    active: { id: "x", data: { current: kind === "tool" ? { kind, tool: "saw" } : { kind, id: 0 } }, rect: { current: {} } },
    collisionRect: held,
    droppableRects: new Map(Object.entries(ZONES)),
    droppableContainers: containers,
    pointerCoordinates: pointer,
  } as unknown as Args;
}

const first = (a: Args) => collision(a)[0]?.id;

describe("drop collision (playtest: requested items were missed by real players)", () => {
  it("the pointer over an item: the item, before the scene behind it", () => {
    expect(first(args({ x: 830, y: 150 }, rect(810, 120, 40, 120)))).toBe("item:top");
  });

  it("the pointer beside the item, the held tool covering it: the item", () => {
    // held by the handle: the pointer is above the item, the blade covers most of it
    expect(first(args({ x: 830, y: 80 }, rect(805, 70, 50, 120)))).toBe("item:top");
  });

  it(`the held tool covering less than ${ITEM_COVER_SHARE * 100}% of the item: where the pointer is`, () => {
    // 10 of the item's 60 px width and 50 of its 100 px height: about 8%
    expect(first(args({ x: 740, y: 300 }, rect(720, 150, 90, 160)))).toBe("bench");
  });

  it("the pointer over the toy always wins, whatever the held tool covers", () => {
    const covering = rect(300, 100, 600, 300);
    expect(first(args({ x: 400, y: 250 }, covering))).toBe("toy");
  });

  it("only tools: a scrap covering an item goes where the pointer is", () => {
    expect(first(args({ x: 830, y: 80 }, rect(805, 70, 50, 120), "scrap"))).toBe("scene");
  });

  it("a made item (its drop area disabled) is never chosen by cover", () => {
    expect(first(args({ x: 830, y: 80 }, rect(805, 70, 50, 120), "tool", true))).toBe("scene");
  });
});
