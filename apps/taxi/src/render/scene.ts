import { mulberry32 } from "@little-worlds/measurement";
import { Container, Graphics, Sprite, Text, type Application, type Texture } from "pixi.js";
import { type City, type Mover } from "../city/build.ts";
import { SHORE, isSea } from "../city/coast.ts";
import { mix } from "../city/solids.ts";
import { ROAD_HALF, nearestRoad, progressOn } from "../city/geometry.ts";
import { DINER, FARES, LIGHTS, NEIGHBORS, NODES, SCHOOL_ZONES, edge, placeAt, pointAt, type Path } from "../city/plan.ts";
import { CAR, forwardSpeed } from "../sim/car.ts";
import { LINE } from "../sim/lights.ts";
import type { World } from "../sim/world.ts";
import {
  PEOPLE,
  baker,
  balloon,
  boat,
  cab as cabArt,
  dog,
  ferry,
  gull,
  person,
  pigeon,
  sitter,
  softSpot,
  swimmer,
  vehicle,
} from "./art.ts";
import { PALETTE, createGround } from "./ground.ts";
import { CAMERA_HEIGHT, createSolids } from "./solidsMesh.ts";
import type { Vehicle } from "../sim/traffic.ts";
import type { SceneView } from "./view.ts";

/** How much of the street the screen shows, top to bottom, standing still; a little more at speed. */
const VIEW_HEIGHT = 740;
const VIEW_HEIGHT_FAST = 970;
/** Shown further out while somebody of the script waits by the road ahead. */
const LOOKOUT_VIEW = 1.45;
/** And its middle lies this much farther up the street. */
const LOOKOUT_LEAD = 190;
/** Where the plate with a street's name stands: this far from the crossing. */
const PLATE_AT = 190;

const LIGHT = [
  [0, 0xffeccb],
  [0.3, 0xffffff],
  [0.6, 0xfff6e2],
  [0.8, 0xffdcae],
  [1, 0xf3b59c],
] as const;
/** The light by the hour of the shift: the same for every player. */
function daylight(d: number): number {
  const i = Math.max(
    1,
    LIGHT.findIndex(([t]) => t >= d),
  );
  const [t0, c0] = LIGHT[i - 1]!;
  const [t1, c1] = LIGHT[i]!;
  return mix(c0, c1, (d - t0) / (t1 - t0));
}

export interface Scene {
  frame(dt: number): void;
  /** A soft knock against a wall or a car. */
  bump(speed: number): void;
  destroy(): void;
}

interface Floater {
  s: Sprite;
  life: number;
  ttl: number;
  vx: number;
  vy: number;
  grow: number;
  alpha: number;
}

export function createScene(app: Application, city: City, world: World, view: SceneView, reducedMotion: boolean): Scene {
  const bake = baker(app.renderer);
  // decoration only (smoke, confetti of the waves): seeded like everything else
  const rnd = mulberry32(0xc17);
  app.renderer.background.color = PALETTE.deep;

  const root = app.stage.addChild(new Container()); // moves with the camera
  const ground = createGround(root, city);
  const waves = root.addChildAt(new Container(), 1);
  const marks = root.addChild(new Container());
  const lines = root.addChild(new Container());
  const lowMovers = root.addChild(new Container());
  const shadowLayer = app.stage.addChild(new Container());
  const actors = app.stage.addChild(new Container());
  const people = actors.addChild(new Container());
  const cars = actors.addChild(new Container());
  const solids = app.stage.addChild(new Container());
  const high = app.stage.addChild(new Container()); // projected by hand
  const sky = app.stage.addChild(new Container());
  const screen = app.stage.addChild(new Container());
  const mesh = createSolids(shadowLayer, solids, city.tiles, city.shadows);

  // ---- textures --------------------------------------------------------------------------------
  const walkFrames = PEOPLE.map((l) => [0, 1, 2, 3].map((k) => bake(person(l, k))));
  const sitters = PEOPLE.map((l) => bake(sitter(l)));
  const swimmers = PEOPLE.slice(0, 5).map((l) => bake(swimmer(l)));
  const dogs = [0, 1].map((k) => bake(dog(k)));
  const gulls = [0, 1, 2, 3].map((k) => bake(gull(k)));
  const pigeonTex = bake(pigeon());
  const balloons = [0xd9604c, 0xe3a73f, 0x3f8f94, 0xb8688f].map((c) => bake(balloon(c)));
  const spot = bake(softSpot(40, 0xffffff), 1);
  const cloudTex = bake(softSpot(260, 0x2b2540, 12), 0.25);
  const boxShadow = bake(new Graphics().roundRect(-30, -15, 60, 30, 9).fill({ color: 0x2b2540, alpha: 0.32 }), 1);
  const dotShadow = bake(new Graphics().ellipse(0, 0, 9, 8).fill({ color: 0x2b2540, alpha: 0.26 }), 2);
  // under someone of the script who waves at the roadside: the same for everybody
  const ringTex = bake(
    new Graphics().circle(0, 0, 27).fill({ color: 0xfffaf0, alpha: 0.55 }).stroke({ color: 0xfffaf0, width: 4 }),
    2,
  );
  const bagsTex = bake(
    new Graphics()
      .roundRect(-13, -9, 16, 13, 3)
      .fill(0x8a4f3a)
      .roundRect(-8, -12, 6, 4, 2)
      .stroke({ color: 0x5b3426, width: 2 })
      .roundRect(4, -5, 12, 11, 4)
      .fill(0x3f7f86)
      .roundRect(-6, 6, 14, 10, 3)
      .fill(0xd9a441),
    2,
  );
  const handTex = bake(new Graphics().roundRect(-3.5, -17, 7, 15, 3).fill(0x3f8f94).circle(0, -19, 5).fill(0xd9a077), 2);
  const mark = bake(new Graphics().roundRect(-5, -2.4, 10, 4.8, 2).fill(0x38323f), 2);
  const wave = bake(
    new Graphics()
      .moveTo(-13, 0)
      .quadraticCurveTo(-6.5, -7, 0, 0)
      .quadraticCurveTo(6.5, -7, 13, 0)
      .stroke({ color: 0xffffff, width: 2.6, cap: "round" }),
    2,
  );
  const brakeGlow = bake(softSpot(11, 0xff5a46, 6), 1);
  const lightBeam = bake(
    new Graphics()
      .poly([0, -8, 90, -30, 90, 30, 0, 8])
      .fill({ color: 0xfff1bd, alpha: 0.16 })
      .poly([0, -6, 60, -18, 60, 18, 0, 6])
      .fill({ color: 0xfff1bd, alpha: 0.18 }),
    1,
  );
  const boatTextures = new Map<string, Texture>();
  const parcels = new Map<string, { body: Texture; cabin: Texture }>();
  const vehicleTextures = (kind: Parameters<typeof vehicle>[0], color: number) => {
    const k = `${kind}:${color}`;
    let t = parcels.get(k);
    if (!t) {
      const a = vehicle(kind, color);
      parcels.set(k, (t = { body: bake(a.body), cabin: bake(a.cabin!) }));
    }
    return t;
  };

  // ---- the cab ---------------------------------------------------------------------------------
  let painted = view.cab;
  const paint = () => {
    const art = cabArt(view.cab);
    return [bake(art.body, 4), bake(art.cabin!, 4)] as const;
  };
  const [bodyTex, cabinTex] = paint();
  const cabNode = {
    shadow: new Sprite(boxShadow),
    beam: new Sprite(lightBeam),
    glow: [new Sprite(brakeGlow), new Sprite(brakeGlow)],
    body: new Sprite(bodyTex),
    cabin: new Sprite(cabinTex),
  };

  // ---- traffic and people ----------------------------------------------------------------------
  const vehicleSprite = (v: Pick<Vehicle, "kind" | "color" | "halfLength">) => {
    const t = vehicleTextures(v.kind, v.color);
    const shadow = new Sprite(boxShadow);
    shadow.scale.set(v.halfLength / 28, v.kind === "scooter" ? 0.4 : v.kind === "bus" ? 1.2 : 0.95);
    const body = new Sprite(t.body);
    const cabin = new Sprite(t.cabin);
    const glow = new Sprite(brakeGlow);
    glow.scale.set(1, v.kind === "scooter" ? 0.5 : 1.3);
    const all = [shadow, glow, body, cabin];
    for (const s of all) {
      s.visible = false;
      cars.addChild(s);
    }
    return { shadow, body, cabin, glow, all, lift: v.kind === "bus" || v.kind === "van" ? 30 : 17 };
  };
  const vehicleSprites = world.traffic.map(vehicleSprite);
  const CUTTER = { kind: "car", color: 0x4f79b8, halfLength: 28 } as const;
  const cutter = vehicleSprite(CUTTER);
  const QUEUED = [
    { kind: "hatch", color: 0xd97b66, halfLength: 25 },
    { kind: "car", color: 0xf4f1e8, halfLength: 28 },
    { kind: "van", color: 0x8fae7e, halfLength: 32 },
  ] as const;
  const queued = QUEUED.map(vehicleSprite);
  const hand = new Sprite(handTex);
  hand.anchor.set(0.5, 1);
  cars.addChild(cabNode.shadow, cabNode.beam, ...cabNode.glow, hand, cabNode.body, cabNode.cabin);
  const walkerSprites = world.walkers.map((w) => {
    const shadow = new Sprite(dotShadow);
    const body = new Sprite(walkFrames[w.look]![0]!);
    const extra = w.extra === "dog" ? new Sprite(dogs[0]!) : w.extra === "balloon" ? new Sprite(balloons[w.id % 4]!) : null;
    people.addChild(shadow, body);
    if (extra) (w.extra === "balloon" ? high : people).addChild(extra);
    const all = [shadow, body, ...(extra ? [extra] : [])];
    for (const s of all) s.visible = false;
    return { shadow, body, extra, all };
  });
  // a hand over their heads, seen from far down the street
  const callTex = bake(
    new Graphics()
      .moveTo(-9, 20)
      .lineTo(0, 36)
      .lineTo(9, 20)
      .fill(0xffffff)
      .circle(0, 0, 25)
      .fill(0xffffff)
      .circle(0, 0, 21)
      .fill(0xe08a2e)
      .roundRect(-8, -3, 16, 15, 6)
      .fill(0xffffff)
      .roundRect(-8, -13, 3.6, 13, 1.8)
      .roundRect(-3.7, -15, 3.6, 15, 1.8)
      .roundRect(0.6, -14, 3.6, 14, 1.8)
      .roundRect(4.9, -11, 3.4, 12, 1.7)
      .roundRect(-13, -2, 8, 4, 2)
      .fill(0xffffff),
    3,
  );
  const guestSprites = Array.from({ length: 6 }, () => {
    const s = {
      shadow: new Sprite(dotShadow),
      body: new Sprite(walkFrames[0]![0]!),
      bags: new Sprite(bagsTex),
      ring: new Sprite(ringTex),
      arm: new Sprite(handTex),
      call: new Sprite(callTex),
    };
    s.arm.anchor.set(0.5, 1);
    people.addChild(s.ring, s.shadow, s.arm, s.body, s.bags);
    high.addChild(s.call);
    return s;
  });

  // ---- things with a small loop of their own ---------------------------------------------------
  const movers = city.movers.map((m) => makeMover(m)).filter((m) => m !== null);
  function makeMover(m: Mover) {
    let s: Sprite;
    let layer = lowMovers;
    switch (m.kind) {
      case "boat":
      case "sailboat":
      case "rowboat":
        s = new Sprite(boatTexture(m.kind, m.color));
        break;
      case "ferry":
        s = new Sprite(bake(ferry(), 2));
        break;
      case "swimmer":
        s = new Sprite(swimmers[m.color % swimmers.length]!);
        break;
      case "sitter":
        s = new Sprite(sitters[m.color % sitters.length]!);
        break;
      case "smoke":
      case "kite":
        s = new Sprite(m.kind === "smoke" ? spot : kiteTexture(m.color));
        layer = high;
        break;
      default:
        return null;
    }
    s.visible = false;
    layer.addChild(s);
    return { m, s };
  }
  function boatTexture(kind: "boat" | "sailboat" | "rowboat", color: number): Texture {
    const k = `${kind}:${color}`;
    let t = boatTextures.get(k);
    if (!t) boatTextures.set(k, (t = bake(boat(kind, color), 2)));
    return t;
  }
  function kiteTexture(color: number): Texture {
    return bake(
      new Graphics()
        .poly([18, 0, 0, 11, -13, 0, 0, -11])
        .fill(color)
        .poly([18, 0, 0, 0, 0, -11])
        .fill({ color: 0xffffff, alpha: 0.35 })
        .moveTo(-13, 0)
        .lineTo(-34, 4)
        .stroke({ color, width: 2 }),
      2,
    );
  }
  // ---- signs -----------------------------------------------------------------------------------
  const signs = city.signs.map((d) => {
    const t = new Text({
      text: d.text,
      resolution: 3,
      style: {
        fontFamily: "Fredoka Variable, Trebuchet MS, sans-serif",
        fontWeight: "600",
        fontSize: d.size,
        fill: d.color,
        letterSpacing: d.size > 24 ? 2 : 0.5,
      },
    });
    t.anchor.set(0.5);
    t.visible = false;
    high.addChild(t);
    return { d, t, rotation: Math.cos(d.angle) < -0.02 ? d.angle + Math.PI : d.angle };
  });

  // the name of every street on a plate where it leaves a crossing, on both sides of every choice alike
  const plates = NODES.flatMap((n) =>
    NEIGHBORS.get(n)!.map((to) => {
      const e = edge(n, to);
      const p = pointAt(e.pts, e.cum, e.a === n ? PLATE_AT : e.length - PLATE_AT);
      const away = e.a === n ? p.angle : p.angle + Math.PI;
      const node = new Container();
      const text = new Text({
        text: e.street.name,
        resolution: 3,
        style: {
          fontFamily: "Fredoka Variable, Trebuchet MS, sans-serif",
          fontWeight: "600",
          fontSize: 21,
          fill: 0xffffff,
        },
      });
      text.anchor.set(0.5);
      const half = text.width / 2 + 12;
      node.addChild(
        new Graphics()
          .roundRect(-half, -16, half * 2, 32, 8)
          .fill(0x2f5f8c)
          .roundRect(-half + 3, -13, half * 2 - 6, 26, 6)
          .stroke({ color: 0xffffff, width: 1.6 }),
        text,
      );
      node.visible = false;
      high.addChild(node);
      return { node, x: p.x - Math.sin(away) * 104, y: p.y + Math.cos(away) * 104 };
    }),
  );

  // ---- traffic lights (one lamp for every way into a crossing) and the school zones ----------------
  const LAMP = { red: 0xf0402c, amber: 0xffb92e, green: 0x3fce74 } as const;
  /** The heads are drawn larger than life: they have to be seen before the crossing is on the screen. */
  const HEAD = 1.9;
  const bandTex = bake(new Graphics().roundRect(-9, -34, 18, 68, 7).fill(0xffffff), 2);
  const poolTex = bake(softSpot(70, 0xffffff, 10), 1);
  const lamps = [...LIGHTS].flatMap((n) =>
    NEIGHBORS.get(n)!.map((from) => {
      const e = edge(n, from);
      const p = pointAt(e.pts, e.cum, e.a === n ? LINE - 14 : e.length - LINE + 14);
      const toward = e.a === n ? p.angle + Math.PI : p.angle;
      const node = new Container();
      const bulbs = (["red", "amber", "green"] as const).map((c, i) => {
        const off = new Graphics().circle(0, (i - 1) * 17, 6.6).fill({ color: 0x5b565f });
        const on = new Graphics()
          .circle(0, (i - 1) * 17, 20)
          .fill({ color: LAMP[c], alpha: 0.22 })
          .circle(0, (i - 1) * 17, 13)
          .fill({ color: LAMP[c], alpha: 0.4 })
          .circle(0, (i - 1) * 17, 8)
          .fill(LAMP[c]);
        return { c, off, on };
      });
      node.addChild(
        new Graphics()
          .roundRect(-13, -29, 26, 58, 9)
          .fill(0x2f2b36)
          .roundRect(-13, -29, 26, 58, 9)
          .stroke({ color: 0xfffaf0, width: 2 }),
        ...bulbs.flatMap((b) => [b.off, b.on]),
      );
      node.visible = false;
      high.addChild(node);
      // the same color on the road, in the lane in front of the line
      const line = pointAt(e.pts, e.cum, e.a === n ? LINE + 58 : e.length - LINE - 58);
      const [lx, ly] = [line.x - Math.sin(toward) * 38, line.y + Math.cos(toward) * 38];
      const pool = new Sprite(poolTex);
      const band = new Sprite(bandTex);
      for (const g of [pool, band]) {
        g.position.set(lx, ly);
        g.rotation = line.angle;
        g.visible = false;
        marks.addChild(g);
      }
      pool.alpha = 0.5;
      band.alpha = 0.85;
      return { n, from, node, bulbs, pool, band, x: p.x - Math.sin(toward) * 112, y: p.y + Math.cos(toward) * 112 };
    }),
  );
  const zoneSigns = SCHOOL_ZONES.flatMap((z) => {
    const e = edge(...z.at);
    const paint = marks.addChild(new Graphics());
    for (let f = z.from; f <= z.to; f += 0.02) {
      const p = pointAt(e.pts, e.cum, e.length * f);
      paint.lineTo(p.x, p.y);
    }
    paint.stroke({ color: 0xd98a4f, width: ROAD_HALF * 2 - 10, alpha: 0.22 });
    return ([1, -1] as const).map((way) => {
      const p = pointAt(e.pts, e.cum, e.length * (way === 1 ? z.from : z.to));
      const a = way === 1 ? p.angle : p.angle + Math.PI;
      const node = new Container();
      const text = (words: string, y: number, size: number) => {
        const t = new Text({
          text: words,
          resolution: 3,
          style: { fontFamily: "Fredoka Variable, Trebuchet MS, sans-serif", fontWeight: "600", fontSize: size, fill: 0x2f2b36 },
        });
        t.anchor.set(0.5);
        t.y = y;
        return t;
      };
      node.addChild(
        new Graphics().circle(0, -8, 26).fill(0xffffff).circle(0, -8, 22).stroke({ color: 0xd2422f, width: 7 }),
        text("30", -8, 24),
        new Graphics()
          .roundRect(-34, 20, 68, 24, 6)
          .fill(0xf6c544)
          .roundRect(-34, 20, 68, 24, 6)
          .stroke({ color: 0x2f2b36, width: 1.6 }),
        text("School", 32, 17),
      );
      node.visible = false;
      high.addChild(node);
      return { node, x: p.x - Math.sin(a) * 106, y: p.y + Math.cos(a) * 106 };
    });
  });

  // ---- gulls, pigeons, clouds, waves -------------------------------------------------------------
  const flock = Array.from({ length: 34 }, (_, i) => {
    const p = SHORE[Math.floor(((i + 0.5) / 34) * SHORE.length)]!;
    const s = new Sprite(gulls[0]!);
    const shadow = new Sprite(dotShadow);
    s.visible = shadow.visible = false;
    sky.addChild(s);
    lowMovers.addChild(shadow);
    return {
      s,
      shadow,
      x: p.x + p.nx * 60,
      y: p.y + p.ny * 60,
      r: 120 + rnd() * 190,
      w: (0.25 + rnd() * 0.2) * (i % 2 ? 1 : -1),
      phase: rnd() * 6,
      z: 110 + rnd() * 120,
    };
  });
  const roosts = [...FARES.flatMap((f) => [f.pickup, f.destination]), DINER].map((place, i) => {
    const p = placeAt({ ...place, f: Math.min(0.92, place.f + 0.17) });
    const side = i % 2 ? 1 : -1;
    const birds = Array.from({ length: 7 }, (_, k) => {
      const s = new Sprite(pigeonTex);
      s.visible = false;
      people.addChild(s);
      return { s, dx: rnd() * 80 - 40, dy: rnd() * 18 - 9, a: rnd() * 6.28, away: rnd() * 6.28, phase: rnd() * 6, k };
    });
    return { x: p.x - Math.sin(p.angle) * 103 * side, y: p.y + Math.cos(p.angle) * 103 * side, angle: p.angle, birds, up: 0 };
  });
  const clouds = Array.from({ length: 9 }, () => {
    const s = new Sprite(cloudTex);
    s.scale.set(1.2 + rnd() * 1.3, 0.8 + rnd() * 0.7);
    s.alpha = 0.13;
    sky.addChildAt(s, 0);
    return { s, x: rnd() * 5200, y: rnd() * 4200 };
  });
  const waveSprites = Array.from({ length: 90 }, () => {
    const s = new Sprite(wave);
    s.visible = false;
    waves.addChild(s);
    return s;
  });
  const seaCells = new Map<string, boolean>();

  // ---- tire marks, smoke, speed lines ------------------------------------------------------------
  const markPool = Array.from({ length: 420 }, () => {
    const s = new Sprite(mark);
    s.visible = false;
    marks.addChild(s);
    return s;
  });
  let nextMark = 0;
  let lastMark = { x: 0, y: 0 };
  const smoke: Floater[] = Array.from({ length: 70 }, () => {
    const s = new Sprite(spot);
    s.visible = false;
    cars.addChild(s);
    return { s, life: 0, ttl: 1, vx: 0, vy: 0, grow: 0, alpha: 0 };
  });
  let nextSmoke = 0;
  const puff = (x: number, y: number, vx: number, vy: number, size: number, alpha: number, ttl: number) => {
    const f = smoke[nextSmoke++ % smoke.length]!;
    f.s.position.set(x, y);
    f.s.scale.set(size);
    f.s.visible = true;
    Object.assign(f, { life: 0, ttl, vx, vy, grow: size * 1.9, alpha });
  };
  const streaks = Array.from({ length: 16 }, (_, i) => {
    const s = new Sprite(bake(new Graphics().roundRect(-60, -1, 120, 2, 1).fill(0xffffff), 1));
    s.visible = false;
    screen.addChild(s);
    return { s, d: (i % 2 ? 1 : -1) * (150 + rnd() * 330), p: rnd() };
  });

  // ---- the GPS and the stop ----------------------------------------------------------------------
  const lineG = lines.addChild(new Graphics());
  const arrows = Array.from({ length: 26 }, () => {
    const s = new Sprite(bake(new Graphics().poly([-5, -6, 5, 0, -5, 6, -2, 0]).fill(0xffffff), 2));
    s.visible = false;
    lines.addChild(s);
    return s;
  });
  const stopRing = lines.addChildAt(
    new Graphics()
      .roundRect(-92, -ROAD_HALF + 6, 184, ROAD_HALF * 2 - 12, 26)
      .fill({ color: 0x35c2a5, alpha: 0.28 })
      .roundRect(-92, -ROAD_HALF + 6, 184, ROAD_HALF * 2 - 12, 26)
      .stroke({ color: 0xeafff7, width: 5, alpha: 0.95 }),
    0,
  );
  const pin = high.addChild(
    new Sprite(
      bake(
        new Graphics()
          .moveTo(0, 30)
          .bezierCurveTo(-24, 2, -20, -26, 0, -26)
          .bezierCurveTo(20, -26, 24, 2, 0, 30)
          .fill(0xffffff)
          .moveTo(0, 25)
          .bezierCurveTo(-19, 1, -16, -22, 0, -22)
          .bezierCurveTo(16, -22, 19, 1, 0, 25)
          .fill(0x20a98c)
          .circle(0, -5, 7.5)
          .fill(0xffffff),
      ),
    ),
  );
  // where the lost-and-found box is, while something lies on the back seat
  const boxPin = high.addChild(
    new Sprite(
      bake(
        new Graphics()
          .roundRect(-24, -24, 48, 42, 10)
          .fill(0xffffff)
          .poly([-8, 16, 8, 16, 0, 28])
          .fill(0xffffff)
          .roundRect(-20, -20, 40, 34, 7)
          .fill(0xb85c9e)
          .rect(-11, -6, 22, 14)
          .fill(0xfffaf0)
          .rect(-13, -11, 26, 5)
          .fill(0xf6c544),
      ),
    ),
  );
  const progress = new Map<Path, number>();
  let lineClock = 1;

  // ---- light by the time of day ------------------------------------------------------------------
  const tint = screen.addChildAt(new Graphics().rect(0, 0, 4, 4).fill(0xffffff), 0);
  tint.blendMode = "multiply";

  // ---- camera --------------------------------------------------------------------------------------
  const cam = { x: world.car.x, y: world.car.y, zoom: 1, lx: 0, ly: 0, fast: 0, far: 0, shake: 0 };
  let t = 0;
  let culled = { x: Infinity, y: Infinity, zoom: 0 };
  let runS = 0;
  const lift = (z: number) => CAMERA_HEIGHT / (CAMERA_HEIGHT - z);

  function frame(dt: number) {
    t += dt;
    const c = world.car;
    const w = app.screen.width;
    const h = app.screen.height;
    const v = Math.hypot(c.vx, c.vy);
    const ease = (k: number) => 1 - Math.exp(-dt * k);

    // the camera looks ahead of the cab and rises a little with the speed
    const lead = view.lookout ? LOOKOUT_LEAD : 0;
    cam.lx += (c.vx * 0.42 + Math.cos(c.heading) * lead - cam.lx) * ease(2.2);
    cam.ly += (c.vy * 0.36 + Math.sin(c.heading) * lead - cam.ly) * ease(2.2);
    cam.fast += (Math.min(1, v / (CAR.topSpeed + CAR.boostSpeed)) - cam.fast) * ease(1.6);
    cam.far += ((view.lookout ? 1 : 0) - cam.far) * ease(1.1);
    cam.shake *= Math.exp(-dt * 9);
    const shown = reducedMotion
      ? (VIEW_HEIGHT + VIEW_HEIGHT_FAST) / 2
      : VIEW_HEIGHT + (VIEW_HEIGHT_FAST - VIEW_HEIGHT) * cam.fast * cam.fast;
    cam.zoom = h / (shown * (1 + (LOOKOUT_VIEW - 1) * cam.far));
    cam.x = c.x + cam.lx + Math.sin(t * 61) * cam.shake;
    cam.y = c.y + cam.ly + Math.cos(t * 53) * cam.shake;
    for (const layer of [root, actors]) {
      layer.scale.set(cam.zoom);
      layer.position.set(w / 2 - cam.x * cam.zoom, h / 2 - cam.y * cam.zoom);
    }
    const hw = w / 2 / cam.zoom;
    const hh = h / 2 / cam.zoom;
    view.frame = { dx: cam.x - c.x, dy: cam.y - c.y, hw, hh };
    if (Math.abs(cam.x - culled.x) > 60 || Math.abs(cam.y - culled.y) > 60 || Math.abs(cam.zoom - culled.zoom) > 0.03) {
      ground.cull(cam.x, cam.y, hw + 130, hh + 130);
      culled = { x: cam.x, y: cam.y, zoom: cam.zoom };
    }
    ground.animate(reducedMotion ? 0 : t);
    mesh.update(cam, w, h);
    const inView = (x: number, y: number, pad = 60) => Math.abs(x - cam.x) < hw + pad && Math.abs(y - cam.y) < hh + pad;
    /** Screen position of something at height z. */
    const project = (s: Container, x: number, y: number, z: number, scale = 1) => {
      const k = lift(z) * cam.zoom;
      s.position.set(w / 2 + (x - cam.x) * k, h / 2 + (y - cam.y) * k);
      s.scale.set(k * scale);
    };
    /** Sprites on top of something `z` high lean with it. */
    const lean = (s: Sprite, x: number, y: number, z: number) =>
      s.position.set(x + (x - cam.x) * (lift(z) - 1), y + (y - cam.y) * (lift(z) - 1));

    // ---- the cab
    if (painted !== view.cab) {
      painted = view.cab;
      [cabNode.body.texture, cabNode.cabin.texture] = paint();
    }
    {
      const angle = c.heading;
      const kick = -c.slide * 0.0004;
      cabNode.shadow.position.set(c.x + 5, c.y + 6);
      cabNode.shadow.rotation = angle;
      cabNode.body.position.set(c.x, c.y);
      cabNode.body.rotation = angle;
      lean(cabNode.cabin, c.x, c.y, 18);
      // the cabin rolls outwards in corners and dips when braking
      const roll = Math.max(-2.4, Math.min(2.4, (c.steer * v) / 260 + kick * 40));
      cabNode.cabin.x += Math.sin(angle) * roll;
      cabNode.cabin.y -= Math.cos(angle) * roll;
      cabNode.cabin.rotation = angle;
      cabNode.beam.position.set(c.x + Math.cos(angle) * 27, c.y + Math.sin(angle) * 27);
      cabNode.beam.rotation = angle;
      cabNode.beam.alpha = 0.05 + view.dayTime * 0.95;
      const braking = world.hold || (world.input.down && forwardSpeed(c) > 10) || world.input.handbrake;
      cabNode.glow.forEach((g, i) => {
        const o = i ? 9 : -9;
        g.position.set(c.x - Math.cos(angle) * 28 - Math.sin(angle) * o, c.y - Math.sin(angle) * 28 + Math.cos(angle) * o);
        g.alpha = braking ? 0.95 : 0.18 + view.dayTime * 0.3;
      });
    }
    // ---- tire marks and smoke
    const slipping =
      Math.abs(c.slide) > (reducedMotion ? 130 : 85) ||
      (world.input.handbrake && v > 90) ||
      (world.input.down && forwardSpeed(c) > 260);
    if (slipping && !c.onCurb && Math.hypot(c.x - lastMark.x, c.y - lastMark.y) > 8) {
      lastMark = { x: c.x, y: c.y };
      for (const [lx, ly] of [
        [-18, -12],
        [-18, 12],
      ] as const) {
        const s = markPool[nextMark++ % markPool.length]!;
        const x = c.x + Math.cos(c.heading) * lx - Math.sin(c.heading) * ly;
        const y = c.y + Math.sin(c.heading) * lx + Math.cos(c.heading) * ly;
        s.position.set(x, y);
        s.rotation = Math.atan2(c.vy, c.vx);
        s.alpha = 0.5;
        s.visible = true;
        if (nextMark % (reducedMotion ? 6 : 2) === 0)
          puff(x, y, -c.vx * 0.06 + rnd() * 24 - 12, -c.vy * 0.06 + rnd() * 24 - 12, 0.2, 0.34, 0.75);
      }
    }
    runS += dt;
    if (runS > (c.boost > 0.4 ? 0.045 : 0.16) && c.throttle > 0.5) {
      runS = 0;
      const x = c.x - Math.cos(c.heading) * 30 - Math.sin(c.heading) * 8;
      const y = c.y - Math.sin(c.heading) * 30 + Math.cos(c.heading) * 8;
      if (!reducedMotion || c.boost < 0.4) puff(x, y, 0, 0, 0.07 + c.boost * 0.05, 0.3, 0.45);
    }
    for (const s of markPool) if (s.visible && (s.alpha -= dt * 0.035) <= 0) s.visible = false;
    for (const f of smoke) {
      if (!f.s.visible) continue;
      f.life += dt;
      const k = f.life / f.ttl;
      if (k >= 1) f.s.visible = false;
      else {
        f.s.x += f.vx * dt;
        f.s.y += f.vy * dt;
        f.s.scale.set(f.s.scale.x + f.grow * dt);
        f.s.alpha = f.alpha * (1 - k);
      }
    }
    // the wind on a straight road
    const rush = reducedMotion ? 0 : Math.max(0, c.boost - 0.15);
    const dir = Math.atan2(c.vy, c.vx);
    for (const s of streaks) {
      s.s.visible = rush > 0.02;
      if (!s.s.visible) continue;
      s.p = (s.p + dt * (1.4 + rush)) % 1;
      const along = (0.5 - s.p) * 1300 * cam.zoom;
      const across = s.d * cam.zoom;
      s.s.position.set(
        w / 2 + Math.cos(dir) * along - Math.sin(dir) * across,
        h / 2 + Math.sin(dir) * along + Math.cos(dir) * across,
      );
      s.s.rotation = dir;
      s.s.alpha = 0.34 * rush * Math.sin(s.p * Math.PI);
    }

    hand.visible = t < view.waveUntil;
    if (hand.visible) {
      hand.position.set(c.x + Math.sin(c.heading) * 11, c.y - Math.cos(c.heading) * 11);
      hand.rotation = c.heading + (reducedMotion ? 0 : Math.sin(t * 13) * 0.5);
    }

    // ---- traffic
    const drawVehicle = (
      s: ReturnType<typeof vehicleSprite>,
      q: Pick<Vehicle, "x" | "y" | "angle" | "braking" | "halfLength">,
      there = true,
    ) => {
      const on = there && inView(q.x, q.y, 90);
      for (const x of s.all) x.visible = on;
      if (!on) return;
      s.shadow.position.set(q.x + 5, q.y + 6);
      s.body.position.set(q.x, q.y);
      lean(s.cabin, q.x, q.y, s.lift);
      s.glow.position.set(q.x - Math.cos(q.angle) * q.halfLength, q.y - Math.sin(q.angle) * q.halfLength);
      s.glow.alpha = q.braking * 0.9;
      for (const x of s.all) x.rotation = q.angle;
    };
    const cast = view.cutter ? [view.cutter, ...view.queue] : view.queue;
    world.traffic.forEach((q, i) => {
      // the script's cars take their place in the lane
      const free = q.on && !cast.some((x) => Math.hypot(x.x - q.x, x.y - q.y) < 52);
      drawVehicle(vehicleSprites[i]!, q, free);
    });
    queued.forEach((s, i) => {
      const q = view.queue[i];
      if (q) drawVehicle(s, { ...QUEUED[i]!, ...q });
      else if (s.body.visible) for (const x of s.all) x.visible = false;
    });
    if (view.cutter) drawVehicle(cutter, { ...CUTTER, ...view.cutter });
    else if (cutter.body.visible) for (const x of cutter.all) x.visible = false;

    // ---- people
    world.walkers.forEach((p, i) => {
      const s = walkerSprites[i]!;
      const on = inView(p.x, p.y);
      for (const x of s.all) x.visible = on;
      if (!on) return;
      const jump = Math.sin(Math.min(1, p.hop) * Math.PI) * 9;
      const step = Math.floor(t * (p.hop > 0.3 ? 11 : 4.4) + p.id) % 4;
      const turn = Math.atan2(p.oy, p.ox);
      s.body.texture = walkFrames[p.look]![step]!;
      s.body.position.set(p.x, p.y - jump);
      s.body.rotation = p.hop > 0.35 ? turn : p.angle;
      s.body.scale.set(1 + jump * 0.012);
      s.shadow.position.set(p.x + 3 + jump * 0.4, p.y + 4);
      if (p.extra === "dog") {
        s.extra!.position.set(
          p.x + Math.cos(p.angle) * 24 + Math.sin(p.angle) * 7,
          p.y + Math.sin(p.angle) * 24 - Math.cos(p.angle) * 7,
        );
        (s.extra as Sprite).texture = dogs[Math.floor(t * 7 + p.id) % 2]!;
        s.extra!.rotation = p.angle + Math.sin(t * 2 + p.id) * 0.15;
      } else if (p.extra === "balloon") project(s.extra!, p.x + Math.sin(t * 1.3 + p.id) * 3, p.y, 52, 1.15);
      else if (p.extra === "umbrella" && s.extra) s.extra.visible = false;
    });
    guestSprites.forEach((s, i) => {
      const g = i < view.guests.length ? view.guests[i] : view.others[i - view.guests.length];
      s.shadow.visible = s.body.visible = g !== undefined;
      const calls = i >= view.guests.length && g?.waving === true;
      s.ring.visible = s.arm.visible = s.call.visible = calls;
      s.bags.visible = g?.bags === true && !g.walking;
      if (!g) return;
      s.body.texture =
        walkFrames[g.look % walkFrames.length]![g.walking ? Math.floor(t * 6) % 4 : g.waving ? Math.floor(t * 5) % 2 : 0]!;
      const hopUp = g.waving && !reducedMotion ? Math.abs(Math.sin(t * 4.2 + i)) * 4 : 0;
      s.body.position.set(g.x, g.y - hopUp);
      s.body.rotation = g.angle;
      const size = i >= view.guests.length ? 1.8 : 1.3;
      s.body.scale.set(size);
      s.shadow.position.set(g.x + 3, g.y + 4);
      if (s.bags.visible) {
        s.bags.scale.set(size / 1.3);
        s.bags.position.set(g.x + 30, g.y + 12);
      }
      if (!calls) return;
      const beat = reducedMotion ? 0 : Math.sin(t * 3.4);
      s.ring.position.set(g.x + (g.bags ? 9 : 0), g.y + 2);
      s.ring.scale.set(1.55 + beat * 0.18);
      s.arm.position.set(g.x - Math.sin(g.angle) * 15, g.y + Math.cos(g.angle) * 15 - hopUp);
      s.arm.scale.set(size);
      s.arm.rotation = reducedMotion ? 0.3 : Math.sin(t * 9) * 0.65;
      // over the pavement behind them, so that it hides neither the person nor the street
      project(s.call, g.x - Math.cos(g.angle) * 62, g.y - Math.sin(g.angle) * 62, 88 + beat * 5, 1.35);
      s.call.rotation = reducedMotion ? 0 : Math.sin(t * 9) * 0.16;
    });

    // ---- boats, bathers, smoke, kites
    for (const { m, s } of movers) {
      s.visible = inView(m.x, m.y, 190);
      if (!s.visible) continue;
      const a = reducedMotion ? 0 : t;
      switch (m.kind) {
        case "sitter":
          s.position.set(m.x, m.y);
          s.rotation = m.angle + Math.sin(a * 0.9 + m.phase) * 0.12;
          break;
        case "swimmer":
          s.position.set(m.x + Math.cos(a * 0.35 + m.phase) * 26, m.y + Math.sin(a * 0.35 + m.phase) * 14);
          s.rotation = a * 0.35 + m.phase + Math.PI / 2;
          break;
        case "rowboat":
          s.position.set(m.x + Math.cos(a * 0.13 + m.phase) * 46, m.y + Math.sin(a * 0.13 + m.phase) * 34);
          s.rotation = a * 0.13 + m.phase + Math.PI / 2;
          break;
        case "smoke": {
          const k = (a * 0.28 + m.phase) % 1;
          project(s, m.x + k * 20, m.y - k * 4, m.angle + k * 60, 0.16 + k * 0.34);
          s.alpha = 0.5 * (1 - k);
          break;
        }
        case "kite":
          project(s, m.x + Math.sin(a * 0.7 + m.phase) * 46, m.y + Math.sin(a * 1.4 + m.phase) * 18, 130);
          s.rotation = -0.8 + Math.sin(a * 0.7 + m.phase) * 0.5;
          break;
        default:
          s.position.set(m.x + Math.sin(a * 0.5 + m.phase) * 3, m.y + Math.cos(a * 0.62 + m.phase) * 3);
          s.rotation = m.angle + Math.sin(a * 0.55 + m.phase) * 0.045;
      }
    }
    for (const { d, t: label, rotation } of signs) {
      label.visible = inView(d.x, d.y, 160);
      if (!label.visible) continue;
      project(label, d.x, d.y, d.z);
      label.rotation = rotation;
    }

    for (const q of plates) {
      q.node.visible = inView(q.x, q.y, 160);
      if (q.node.visible) project(q.node, q.x, q.y, 46);
    }

    for (const q of lamps) {
      const on = inView(q.x, q.y, 160);
      q.node.visible = q.pool.visible = q.band.visible = on;
      if (!on) continue;
      project(q.node, q.x, q.y, 58, HEAD);
      const color = world.lamp?.(q.n, q.from) ?? "green";
      for (const b of q.bulbs) b.on.visible = b.c === color;
      q.pool.tint = q.band.tint = LAMP[color];
    }
    for (const q of zoneSigns) {
      q.node.visible = inView(q.x, q.y, 120);
      if (q.node.visible) project(q.node, q.x, q.y, 50);
    }

    // ---- birds
    for (const b of flock) {
      const a = b.phase + t * b.w;
      const x = b.x + Math.cos(a) * b.r;
      const y = b.y + Math.sin(a) * b.r * 0.7;
      b.s.visible = b.shadow.visible = inView(x, y, 120);
      if (!b.s.visible) continue;
      project(b.s, x, y, b.z, 1.1);
      b.s.rotation = a + (b.w > 0 ? Math.PI / 2 : -Math.PI / 2);
      const glide = Math.sin(t * 0.7 + b.phase) > 0.1;
      b.s.texture = gulls[glide || reducedMotion ? 0 : Math.floor(t * 9 + b.phase) % 4]!;
      b.shadow.position.set(x + b.z * 0.5, y + b.z * 0.6);
    }
    for (const r of roosts) {
      const on = inView(r.x, r.y, 330);
      const near = Math.hypot(c.x - r.x, c.y - r.y) < 120 + v * 0.35;
      r.up += ((near ? 1 : 0) - r.up) * ease(near ? 3.4 : 0.55);
      for (const b of r.birds) {
        b.s.visible = on;
        if (!on) continue;
        const peck = Math.floor(t * 1.6 + b.phase) % 3;
        const x = r.x + Math.cos(r.angle) * b.dx - Math.sin(r.angle) * b.dy + Math.cos(b.away) * r.up * 240;
        const y = r.y + Math.sin(r.angle) * b.dx + Math.cos(r.angle) * b.dy + Math.sin(b.away) * r.up * 200;
        b.s.position.set(x, y);
        b.s.texture = r.up > 0.06 ? gulls[Math.floor(t * 14 + b.phase) % 4]! : pigeonTex;
        b.s.tint = r.up > 0.06 ? 0xaab2bf : 0xffffff;
        b.s.scale.set(r.up > 0.06 ? 0.62 + r.up * 0.35 : 1);
        b.s.rotation = r.up > 0.06 ? b.away : b.a + peck * 0.35;
      }
    }
    // cloud shadows drift over the town
    for (const k of clouds) {
      const px = (((k.x + (reducedMotion ? 0 : t * 22) - cam.x) % 5200) + 5200) % 5200;
      const py = (((k.y + (reducedMotion ? 0 : t * 9) - cam.y) % 4200) + 4200) % 4200;
      k.s.position.set((px - 2600) * cam.zoom + w / 2, (py - 2100) * cam.zoom + h / 2);
    }
    // waves glitter where the sea is
    {
      const cell = 150;
      let n = 0;
      for (let gx = Math.floor((cam.x - hw) / cell); gx <= (cam.x + hw) / cell; gx++)
        for (let gy = Math.floor((cam.y - hh) / cell); gy <= (cam.y + hh) / cell && n < waveSprites.length; gy++) {
          const k = `${gx},${gy}`;
          const j = (((gx * 73856093) ^ (gy * 19349663)) >>> 0) % 997;
          const x = (gx + (j % 83) / 83) * cell;
          const y = (gy + (j % 61) / 61) * cell;
          let sea = seaCells.get(k);
          if (sea === undefined) seaCells.set(k, (sea = isSea(x, y) && isSea(x + 24, y + 12) && isSea(x - 24, y - 12)));
          if (!sea) continue;
          const s = waveSprites[n++]!;
          const a = (reducedMotion ? 0 : t * 0.5) + j;
          s.visible = true;
          s.position.set(x + Math.sin(a) * 10, y + Math.cos(a * 0.8) * 4);
          s.alpha = 0.2 + 0.32 * (0.5 + 0.5 * Math.sin(a * 1.7));
        }
      for (; n < waveSprites.length; n++) waveSprites[n]!.visible = false;
    }

    // ---- the way to go
    drawLines(dt, hw, hh, inView);
    boxPin.visible = view.markers.length > 0;
    if (boxPin.visible) project(boxPin, view.markers[0]!.x, view.markers[0]!.y, 86, 1.1);
    stopRing.visible = pin.visible = view.target !== null;
    if (view.target) {
      const p = view.target;
      const beat = reducedMotion ? 0 : Math.sin(t * 3.4);
      stopRing.position.set(p.x, p.y);
      stopRing.rotation = p.angle;
      stopRing.alpha = 0.8 + beat * 0.2;
      project(pin, p.x, p.y, 74 + beat * 6, 1.25);
      pin.visible = inView(p.x, p.y, 200);
    }

    // ---- morning, noon, evening: a warm glass over the picture
    tint.tint = daylight(view.dayTime);
    tint.scale.set(w / 4 + 1, h / 4 + 1);
  }

  function drawLines(dt: number, hw: number, hh: number, inView: (x: number, y: number, pad?: number) => boolean) {
    lineClock += dt;
    if (lineClock > 0.06) {
      lineClock = 0;
      lineG.clear();
      const ordered = [...view.lines].sort((a, b) => Number(a.main) - Number(b.main));
      for (const { path, main } of ordered) {
        const p = progressOn(path, world.car.x, world.car.y, progress.get(path) ?? 0, 900);
        const s0 = p.d < 420 ? p.s : (progress.get(path) ?? 0);
        progress.set(path, s0);
        const reach = Math.hypot(hw, hh) + 500;
        let drawing = false;
        for (let s = s0 + 34; s < path.length; s += 26) {
          const q = pointAt(path.pts, path.cum, s);
          if (Math.abs(q.x - world.car.x) > reach || Math.abs(q.y - world.car.y) > reach) {
            drawing = false;
            continue;
          }
          if (drawing) lineG.lineTo(q.x, q.y);
          else lineG.moveTo(q.x, q.y);
          drawing = true;
        }
        const line = { cap: "round" as const, join: "round" as const };
        if (main) lineG.stroke({ ...line, color: 0xffffff, width: 23, alpha: 0.75 });
        // Graphics keeps the path only until it is stroked: draw it again for the core
        drawing = false;
        for (let s = s0 + 34; s < path.length; s += 26) {
          const q = pointAt(path.pts, path.cum, s);
          if (Math.abs(q.x - world.car.x) > reach || Math.abs(q.y - world.car.y) > reach) {
            drawing = false;
            continue;
          }
          if (drawing) lineG.lineTo(q.x, q.y);
          else lineG.moveTo(q.x, q.y);
          drawing = true;
        }
        lineG.stroke({
          ...line,
          color: main ? (view.fastLane ? 0x20a98c : 0x2f86e8) : 0x9fd0f5,
          width: main ? 15 : 13,
          alpha: main ? 0.95 : 0.85,
        });
      }
    }
    // arrows run along both lines
    let n = 0;
    for (const { path } of view.lines) {
      const s0 = progress.get(path) ?? 0;
      const shift = reducedMotion ? 0 : (t * (view.fastLane ? 420 : 130)) % 110;
      for (let k = 0; k < 13 && n < arrows.length; k++) {
        const s = Math.ceil(s0 / 110) * 110 + k * 110 + shift;
        if (s > path.length - 40) break;
        const q = pointAt(path.pts, path.cum, s);
        const a = arrows[n++]!;
        a.visible = inView(q.x, q.y);
        a.position.set(q.x, q.y);
        a.rotation = q.angle;
      }
    }
    for (; n < arrows.length; n++) arrows[n]!.visible = false;
  }

  return {
    frame,
    bump(speed) {
      if (!reducedMotion) cam.shake = Math.min(7, cam.shake + speed / 60);
      const c = world.car;
      const r = nearestRoad(c.x, c.y);
      const a = r ? Math.atan2(c.y - r.y, c.x - r.x) : 0;
      for (let i = 0; i < 5; i++)
        puff(c.x + Math.cos(a) * 18, c.y + Math.sin(a) * 18, rnd() * 90 - 45, rnd() * 90 - 45, 0.13, 0.4, 0.5);
    },
    destroy() {
      mesh.destroy();
    },
  };
}
