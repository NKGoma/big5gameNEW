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
  others?: () => { id: string; at: Point; color: string }[];
  /** 0 at the start of the afternoon, 1 at sunset: the only sign of time (PRD §5.1, no countdown). */
  daylight?: () => number;
  reducedMotion: boolean;
  /** A tap on the water, in map units. */
  onWaterTap: (p: Point) => void;
}

const GRASS = 0x9fc78a;
const WATER = 0x3f8aa0;
const WATER_LIGHT = 0x63aec2;
const WOOD = 0x8a5f3a;

function boatShape(design: { hull: number; lantern: number; sail: BoatDesign["sail"] | "plain" }): Container {
  const c = new Container();
  const g = new Graphics();
  // in map units: about 3% of the map wide
  g.ellipse(0, 0, 0.016, 0.007).fill(design.hull).stroke({ width: 0.0015, color: 0x3c2d22, alpha: 0.4 });
  if (design.sail !== "plain") {
    const sail = new Graphics();
    if (design.sail === "twin") {
      sail.poly([0.002, -0.004, 0.002, -0.026, 0.014, -0.006]).fill(0xfbf4e6);
      sail.poly([-0.002, -0.004, -0.002, -0.022, -0.012, -0.006]).fill(0xf4ead6);
    } else if (design.sail === "curved") {
      sail.moveTo(0.001, -0.004).quadraticCurveTo(0.02, -0.016, 0.001, -0.028).closePath().fill(0xfbf4e6);
    } else {
      sail.poly([0.001, -0.004, 0.001, -0.028, 0.015, -0.005]).fill(0xfbf4e6);
    }
    c.addChild(sail);
  }
  const glow = new Graphics().circle(0.015, -0.004, 0.009).fill({ color: design.lantern, alpha: 0.35 });
  const lamp = new Graphics().circle(0.015, -0.004, 0.0035).fill(design.lantern);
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

  const land = new Graphics().rect(0, 0, 1, MAP_HEIGHT).fill(GRASS);
  for (const [x, y, r] of [
    [0.12, 0.05, 0.06],
    [0.9, 0.56, 0.07],
    [0.32, 0.58, 0.05],
    [0.7, 0.04, 0.05],
    [0.04, 0.5, 0.05],
  ] as const)
    land.circle(x, y, r).fill({ color: 0x8dba79, alpha: 0.7 });
  world.addChild(land);

  const canals = new Graphics();
  for (const [a, b] of EDGES) canals.moveTo(nodePoint(a).x, nodePoint(a).y).lineTo(nodePoint(b).x, nodePoint(b).y);
  canals.stroke({ width: 0.034, color: WATER, cap: "round", join: "round" });
  for (const [a, b] of EDGES) canals.moveTo(nodePoint(a).x, nodePoint(a).y).lineTo(nodePoint(b).x, nodePoint(b).y);
  canals.stroke({ width: 0.02, color: WATER_LIGHT, alpha: 0.5, cap: "round", join: "round" });
  canals.circle(CENTER.x, CENTER.y, 0.05).fill(WATER).circle(CENTER.x, CENTER.y, 0.034).fill({ color: WATER_LIGHT, alpha: 0.5 });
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
    [0.5, 0.1],
    [0.5, 0.52],
  ] as const)
    trees.circle(x, y, 0.018).fill(0x6e9e5b).circle(x - 0.006, y - 0.006, 0.008).fill({ color: 0xa9d18f, alpha: 0.7 });
  world.addChild(trees);

  // docks: a wooden pier and a lantern post at every open dock; lantern strings around the square
  const docks = new Graphics();
  for (const id of deps.openDocks) {
    const p = nodePoint(id);
    if (id === "square") {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        docks.circle(p.x + Math.cos(a) * 0.062, p.y + Math.sin(a) * 0.062, 0.004).fill(0xffcf70);
      }
      continue;
    }
    docks.roundRect(p.x - 0.022, p.y - 0.008, 0.044, 0.016, 0.003).fill(WOOD);
    docks.circle(p.x + 0.026, p.y - 0.012, 0.01).fill({ color: 0xffcf70, alpha: 0.35 }).circle(p.x + 0.026, p.y - 0.012, 0.004).fill(0xffcf70);
  }
  world.addChild(docks);

  const othersLayer = new Container();
  world.addChild(othersLayer);
  const otherShapes = new Map<string, Container>();

  const player = boatShape({ hull: hexNumber(BOAT_HEX[deps.design.boatColor]), lantern: hexNumber(LANTERN_HEX[deps.design.lanternColor]), sail: deps.design.sail });
  world.addChild(player);

  // shimmer on the water (none with reduced motion)
  const shimmer = new Graphics();
  world.addChild(shimmer);

  // the sky: a warm veil that deepens towards sunset
  const sky = new Graphics();
  app.stage.addChild(sky);

  let last = deps.boat();
  const lastOther = new Map<string, Point>();
  let t = 0;
  const tick = () => {
    t += app.ticker.deltaMS;
    const p = deps.boat();
    player.position.set(p.x, p.y);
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
      s.position.set(o.at.x, o.at.y);
    }
    for (const [id, s] of otherShapes)
      if (!seen.has(id)) {
        s.destroy();
        otherShapes.delete(id);
        lastOther.delete(id);
      }

    shimmer.clear();
    if (!deps.reducedMotion) {
      for (let i = 0; i < EDGES.length; i += 2) {
        const [a, b] = EDGES[i]!;
        const f = (Math.sin(t / 1400 + i) + 1) / 2;
        const x = nodePoint(a).x + (nodePoint(b).x - nodePoint(a).x) * f;
        const y = nodePoint(a).y + (nodePoint(b).y - nodePoint(a).y) * f;
        shimmer.circle(x, y, 0.003).fill({ color: 0xffffff, alpha: 0.35 });
      }
    }

    const d = Math.min(1, Math.max(0, deps.daylight?.() ?? 0));
    sky.clear().rect(0, 0, app.screen.width, app.screen.height).fill({ color: 0xff9a4d, alpha: 0.05 + d * 0.28 });
  };
  const resize = () => world.scale.set(app.screen.width);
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
