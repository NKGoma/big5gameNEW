import type { BoatDesign, DockId } from "@little-worlds/schema";
import { Application, Container, Graphics } from "pixi.js";
import { BOAT_HEX, LANTERN_HEX, hexNumber } from "../boat/colors.ts";
import { CENTER, EDGES, MAP_HEIGHT, nodePoint, type Point } from "../canals/graph.ts";

export interface MapSceneDeps {
  design: BoatDesign;
  openDocks: readonly DockId[];
  /** The player's boat, read every frame. */
  boat: () => Point;
  /** Other boats on the water (villagers), read every frame. */
  others?: () => readonly { id: string; at: Point; color: string }[];
  /** 0 at the start of the afternoon, 1 at sunset: the only sign of time (PRD §5.1, no countdown). */
  daylight?: () => number;
  /** Lanterns of the sunset release (empty before it), read every frame. */
  lanterns?: () => readonly { id: string; at: Point; rise: number; player: boolean }[];
  /**
   * Phase C (spec §4): the docks lit so far. Given, only the string lanterns next to a lit dock
   * shine, and every lit dock glows; absent (phase A), every string shines.
   */
  lit?: () => readonly DockId[];
  /** 0 at the start of phase A, 1 at the treasurer's bell (evening). */
  dusk?: () => number;
  reducedMotion: boolean;
  /** A tap on the water, in map units. */
  onWaterTap: (p: Point) => void;
}

const GRASS = 0x9fc78a;
const WATER = 0x3f8aa0;
const WATER_LIGHT = 0x63aec2;
const WOOD = 0x8a5f3a;

/**
 * Drawing units: 1/1000 of the map width (K units per map unit). Pixi picks the number of segments
 * of a circle from its radius in local units, so drawing in map units (radii of 0.01) would turn
 * every circle into a diamond.
 */
const K = 1000;

function boatShape(design: { hull: number; lantern: number; sail: BoatDesign["sail"] | "plain" }): Container {
  const c = new Container();
  const g = new Graphics();
  // about 4% of the map wide
  g.moveTo(-22, -2)
    .quadraticCurveTo(0, 16, 22, -2)
    .closePath()
    .fill(design.hull)
    .stroke({ width: 1.5, color: 0x3c2d22, alpha: 0.45 });
  if (design.sail !== "plain") {
    const sail = new Graphics();
    if (design.sail === "twin") {
      sail.poly([2, -4, 2, -34, 18, -6]).fill(0xfbf4e6);
      sail.poly([-2, -4, -2, -28, -15, -6]).fill(0xf4ead6);
    } else if (design.sail === "curved") {
      sail.moveTo(1, -4).quadraticCurveTo(26, -20, 1, -36).closePath().fill(0xfbf4e6);
    } else {
      sail.poly([1, -4, 1, -36, 20, -5]).fill(0xfbf4e6);
    }
    sail.rect(-1, -38, 2, 36).fill(0x7a5533);
    c.addChild(sail);
  }
  const glow = new Graphics().circle(19, -8, 12).fill({ color: design.lantern, alpha: 0.35 });
  const lamp = new Graphics().circle(19, -8, 4.5).fill(design.lantern);
  c.addChild(glow, g, lamp);
  return c;
}

/**
 * Draws the canal map with PixiJS and animates the boats from game state. It only reads state;
 * taps on the water go back through `onWaterTap`. Map units are scaled to the canvas width.
 */
export function drawMap(app: Application, deps: MapSceneDeps): () => void {
  const world = new Container();
  app.stage.addChild(world);

  const land = new Graphics().rect(0, 0, K, MAP_HEIGHT * K).fill(GRASS);
  for (const [x, y, r] of [
    [0.12, 0.05, 0.06],
    [0.9, 0.56, 0.07],
    [0.32, 0.58, 0.05],
    [0.7, 0.04, 0.05],
    [0.04, 0.5, 0.05],
  ] as const)
    land.circle(x * K, y * K, r * K).fill({ color: 0x8dba79, alpha: 0.7 });
  world.addChild(land);

  const canals = new Graphics();
  const path = () => {
    for (const [a, b] of EDGES)
      canals.moveTo(nodePoint(a).x * K, nodePoint(a).y * K).lineTo(nodePoint(b).x * K, nodePoint(b).y * K);
  };
  path();
  canals.stroke({ width: 26, color: WATER, cap: "round", join: "round" });
  path();
  canals.stroke({ width: 15, color: WATER_LIGHT, alpha: 0.5, cap: "round", join: "round" });
  canals
    .circle(CENTER.x * K, CENTER.y * K, 46)
    .fill(WATER)
    .circle(CENTER.x * K, CENTER.y * K, 32)
    .fill({ color: WATER_LIGHT, alpha: 0.5 });
  world.addChild(canals);

  // trees along the banks (fixed positions)
  const trees = new Graphics();
  for (const [x, y] of [
    [0.27, 0.12],
    [0.73, 0.12],
    [0.27, 0.5],
    [0.73, 0.5],
    [0.15, 0.31],
    [0.85, 0.31],
    [0.56, 0.12],
    [0.44, 0.5],
  ] as const)
    trees
      .circle(x * K, y * K, 18)
      .fill(0x6e9e5b)
      .circle(x * K - 6, y * K - 6, 8)
      .fill({ color: 0xa9d18f, alpha: 0.7 });
  world.addChild(trees);

  // docks: a wooden pier and a lantern post at every open dock; lantern strings around the square
  const docks = new Graphics();
  for (const id of deps.openDocks) {
    const n = nodePoint(id);
    const p = { x: n.x * K, y: n.y * K };
    if (id === "square") {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        docks.circle(p.x + Math.cos(a) * 60, p.y + Math.sin(a) * 60, 4).fill(0xffcf70);
      }
      continue;
    }
    docks.roundRect(p.x - 22, p.y - 8, 44, 16, 3).fill(WOOD);
    docks
      .circle(p.x + 26, p.y - 12, 10)
      .fill({ color: 0xffcf70, alpha: 0.35 })
      .circle(p.x + 26, p.y - 12, 4)
      .fill(0xffcf70);
  }
  world.addChild(docks);

  // lantern strings between neighboring docks, with their reflections on the water (PRD §11)
  const strings = new Graphics(); // drawn above the evening sky (added below), so it glows at dusk
  const STRING_COLORS = [0xffcf70, 0xff9f6b, 0xffe3a3, 0xf7a8b8, 0xb8e0c8];
  const ringEdges = EDGES.filter(
    ([a, b]) => !a.startsWith("ring_") && !b.startsWith("ring_") && a !== "square" && b !== "square",
  );
  const stringLanterns = ringEdges.flatMap(([a, b], e) => {
    const A = nodePoint(a);
    const B = nodePoint(b);
    // the string hangs on the outer side of the canal
    const mx = (A.x + B.x) / 2 - CENTER.x;
    const my = (A.y + B.y) / 2 - CENTER.y;
    const len = Math.hypot(mx, my) || 1;
    const off = { x: (mx / len) * 0.028, y: (my / len) * 0.028 };
    return [1, 2, 3, 4, 5].map((k) => {
      const f = k / 6;
      const sag = Math.sin(f * Math.PI) * 0.012;
      return {
        x: A.x + (B.x - A.x) * f + off.x,
        y: A.y + (B.y - A.y) * f + off.y + sag,
        color: STRING_COLORS[(e * 5 + k) % STRING_COLORS.length]!,
        phase: e * 1.3 + k * 0.7,
        /** The dock this lantern hangs nearer to (it shines once that dock is lit). */
        near: (f < 0.5 ? a : b) as string,
      };
    });
  });
  const wake = new Graphics();
  world.addChild(wake);
  const trail: Point[] = [];

  const othersLayer = new Container();
  world.addChild(othersLayer);
  const otherShapes = new Map<string, Container>();

  const player = boatShape({
    hull: hexNumber(BOAT_HEX[deps.design.boatColor]),
    lantern: hexNumber(LANTERN_HEX[deps.design.lanternColor]),
    sail: deps.design.sail,
  });
  world.addChild(player);

  // shimmer on the water (none with reduced motion)
  const shimmer = new Graphics();
  world.addChild(shimmer);

  // the sky: a warm veil that deepens towards sunset, then dusk
  const sky = new Graphics();
  app.stage.addChild(sky);
  // the release: every lantern rises the same way (above the sky veil, so they glow at dusk)
  const lanternLayer = new Graphics();
  const lanternWorld = new Container();
  lanternWorld.addChild(strings, lanternLayer);
  app.stage.addChild(lanternWorld);
  const playerLantern = hexNumber(LANTERN_HEX[deps.design.lanternColor]);

  let last = deps.boat();
  const lastOther = new Map<string, Point>();
  let t = 0;
  const tick = () => {
    t += app.ticker.deltaMS;
    const p = deps.boat();
    player.position.set(p.x * K, p.y * K);
    if (Math.hypot(p.x - last.x, p.y - last.y) > 1e-5) player.scale.x = p.x < last.x ? -1 : 1;
    last = p;

    const others = deps.others?.() ?? [];
    const seen = new Set<string>();
    for (const o of others) {
      seen.add(o.id);
      let s = otherShapes.get(o.id);
      if (!s) {
        s = boatShape({ hull: hexNumber(o.color), lantern: 0xffcf70, sail: "plain" });
        s.scale.set(0.85);
        otherShapes.set(o.id, s);
        othersLayer.addChild(s);
      }
      const prev = lastOther.get(o.id);
      if (prev && Math.abs(o.at.x - prev.x) > 1e-5) s.scale.x = (o.at.x < prev.x ? -1 : 1) * 0.85;
      lastOther.set(o.id, o.at);
      s.position.set(o.at.x * K, o.at.y * K);
    }
    for (const [id, s] of otherShapes)
      if (!seen.has(id)) {
        s.destroy();
        otherShapes.delete(id);
        lastOther.delete(id);
      }

    // the strings glow more as the light fades
    const evening = Math.max(Math.min(1, Math.max(0, deps.daylight?.() ?? 0)), Math.min(1, Math.max(0, deps.dusk?.() ?? 0)));
    strings.clear();
    const lit = deps.lit ? new Set<string>(deps.lit()) : null;
    if (lit)
      for (const d of lit) {
        const q = nodePoint(d as DockId);
        const pulse = deps.reducedMotion ? 0 : Math.sin(t / 900) * 2;
        strings.circle(q.x * K, q.y * K, 30 + pulse).fill({ color: 0xffcf70, alpha: 0.22 + evening * 0.15 });
      }
    for (const l of stringLanterns) {
      if (lit && !lit.has(l.near)) continue;
      const bob = deps.reducedMotion ? 0 : Math.sin(t / 1100 + l.phase) * 1.5;
      const x = l.x * K;
      const y = l.y * K + bob;
      strings
        .ellipse(x, y + 16, 4, 7)
        .fill({ color: l.color, alpha: 0.12 + evening * 0.2 })
        .circle(x, y, 9)
        .fill({ color: l.color, alpha: 0.15 + evening * 0.35 })
        .roundRect(x - 3.5, y - 4.5, 7, 9, 2.5)
        .fill(l.color);
    }

    // a soft wake behind the player's boat while it moves
    wake.clear();
    if (!deps.reducedMotion) {
      trail.push(p);
      if (trail.length > 24) trail.shift();
      for (let i = 0; i < trail.length - 1; i += 4) {
        const q = trail[i]!;
        const moved = Math.hypot(p.x - q.x, p.y - q.y);
        if (moved < 1e-4) continue;
        const age = (trail.length - i) / trail.length;
        wake.circle(q.x * K, q.y * K + 6, 8 + age * 10).stroke({ width: 1.5, color: 0xffffff, alpha: 0.25 * (1 - age) });
      }
    }

    shimmer.clear();
    if (!deps.reducedMotion) {
      for (let i = 0; i < EDGES.length; i += 2) {
        const [a, b] = EDGES[i]!;
        const f = (Math.sin(t / 1400 + i) + 1) / 2;
        const x = nodePoint(a).x + (nodePoint(b).x - nodePoint(a).x) * f;
        const y = nodePoint(a).y + (nodePoint(b).y - nodePoint(a).y) * f;
        shimmer.circle(x * K, y * K, 3).fill({ color: 0xffffff, alpha: 0.35 });
      }
    }

    const d = Math.min(1, Math.max(0, deps.daylight?.() ?? 0));
    sky
      .clear()
      .rect(0, 0, app.screen.width, app.screen.height)
      .fill({ color: 0xff9a4d, alpha: 0.05 + d * 0.28 });
    const dusk = Math.min(1, Math.max(0, deps.dusk?.() ?? 0));
    if (dusk > 0) sky.rect(0, 0, app.screen.width, app.screen.height).fill({ color: 0x2b2f5c, alpha: dusk * 0.45 });

    lanternLayer.clear();
    for (const l of deps.lanterns?.() ?? []) {
      // with reduced motion the lanterns hang still, halfway up
      const rise = deps.reducedMotion ? 0.5 : l.rise;
      const x = l.at.x * K + (deps.reducedMotion ? 0 : Math.sin(t / 900 + l.at.x * 40) * 6 * rise);
      const y = (l.at.y - rise * 0.22) * K;
      const color = l.player ? playerLantern : 0xffcf70;
      lanternLayer
        .circle(x, y, 16)
        .fill({ color, alpha: 0.3 })
        .roundRect(x - 6, y - 8, 12, 16, 4)
        .fill(color);
    }
  };
  const resize = () => {
    world.scale.set(app.screen.width / K);
    lanternWorld.scale.set(app.screen.width / K);
  };
  resize();
  app.renderer.on("resize", resize);
  app.ticker.add(tick);

  app.stage.eventMode = "static";
  app.stage.hitArea = app.screen;
  const onTap = (e: { global: { x: number; y: number } }) => {
    const s = app.screen.width;
    deps.onWaterTap({ x: e.global.x / s, y: e.global.y / s });
  };
  app.stage.on("pointertap", onTap);

  return () => {
    app.ticker.remove(tick);
    app.renderer.off("resize", resize);
    app.stage.off("pointertap", onTap);
  };
}
