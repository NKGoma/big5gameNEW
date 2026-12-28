import { Graphics, type Renderer, type Texture } from "pixi.js";
import type { Cab } from "@little-worlds/schema";
import { mix, shade } from "../city/solids.ts";
import type { VehicleKind } from "../sim/traffic.ts";

/** Everything that moves, drawn from above as vectors and turned into small textures once. All face right (+x). */
export type Bake = (g: Graphics, res?: number) => Texture;

export function baker(renderer: Renderer): Bake {
  return (g, res = 3) => {
    const t = renderer.generateTexture({ target: g, resolution: res, antialias: true, defaultAnchor: anchor(g) });
    g.destroy();
    return t;
  };
}
/** The texture's anchor is the drawing's origin. */
function anchor(g: Graphics) {
  const b = g.getLocalBounds();
  return { x: -b.x / b.width, y: -b.y / b.height };
}

const GLASS = 0x5d8496;
const GLINT = 0xb9dbe0;

/** Lower body and cabin are separate, so that the cabin leans a little like the houses do. */
export interface VehicleArt {
  body: Graphics;
  cabin: Graphics | null;
}

export function vehicle(kind: VehicleKind, color: number): VehicleArt {
  const dark = shade(color, 0.78);
  const light = mix(color, 0xffffff, 0.35);
  const body = new Graphics();
  const cabin = new Graphics();
  const wheels = (l: number, w: number) => {
    for (const x of [-l * 0.62, l * 0.62]) for (const y of [-w, w]) body.roundRect(x - 6, y - 2.5, 12, 5, 2).fill(0x34303b);
  };
  const shell = (l: number, w: number, r: number) => {
    body.roundRect(-l, -w, l * 2, w * 2, r).fill(dark);
    body.roundRect(-l + 1.2, -w + 1.2, l * 2 - 2.4, w * 2 - 3, r - 1).fill(color);
    body
      .roundRect(l - 4, -w + 2.5, 3.4, 5, 1.5)
      .roundRect(l - 4, w - 7.5, 3.4, 5, 1.5)
      .fill(0xfff4cf);
    body
      .roundRect(-l + 0.6, -w + 2.5, 2.6, 5, 1.2)
      .roundRect(-l + 0.6, w - 7.5, 2.6, 5, 1.2)
      .fill(0xb8433b);
  };
  const glass = (x0: number, x1: number, w0: number, w1: number) => cabin.poly([x0, -w0, x1, -w1, x1, w1, x0, w0]).fill(GLASS);
  switch (kind) {
    case "car":
    case "hatch": {
      const l = kind === "car" ? 28 : 25;
      wheels(l, 13);
      shell(l, 13.5, 7);
      body.roundRect(l * 0.36, -9, l * 0.42, 18, 4).fill({ color: light, alpha: 0.45 });
      const back = kind === "car" ? -17 : -21;
      cabin.roundRect(back, -11.4, 29 + (-17 - back), 22.8, 6).fill(dark);
      glass(6, 13.5, 8.6, 10.4);
      cabin.poly([6.6, -7.4, 9, -8, 9, 1, 6.6, 1]).fill({ color: GLINT, alpha: 0.7 });
      glass(back + 1.4, back + 6, 9.4, 8.2);
      cabin.roundRect(back + 6, -9, -back - 0.5, 18, 4).fill(light);
      cabin.roundRect(back + 8, -7, -back - 8, 14, 3).fill(mix(light, color, 0.5));
      break;
    }
    case "van": {
      wheels(32, 14);
      shell(32, 14.5, 6);
      cabin.roundRect(-30, -13, 48, 26, 4).fill(light);
      cabin.roundRect(-27, -10, 42, 20, 3).fill(mix(light, color, 0.3));
      for (let i = 0; i < 3; i++) cabin.rect(-20 + i * 12, -10, 1.6, 20).fill(mix(light, color, 0.7));
      glass(18, 24, 11, 10);
      break;
    }
    case "pickup": {
      wheels(30, 13.5);
      shell(30, 14, 5);
      body.roundRect(-27, -10.5, 28, 21, 2).fill(shade(color, 0.58));
      for (const [x, y, c] of [
        [-20, -5, 0xc99a68],
        [-10, 3, 0xd8ad78],
        [-20, 5, 0x7ea35a],
      ] as const)
        body.roundRect(x - 5, y - 4.5, 10, 9, 1.5).fill(c);
      cabin.roundRect(2, -11.5, 17, 23, 4).fill(light);
      glass(17, 22, 9.5, 8.5);
      break;
    }
    case "bus": {
      wheels(56, 16);
      shell(56, 17, 6);
      cabin.roundRect(-54, -15, 106, 30, 4).fill(light);
      cabin.roundRect(-51, -12, 98, 24, 3).fill(mix(light, color, 0.35));
      for (let i = 0; i < 4; i++)
        cabin
          .roundRect(-42 + i * 23, -6, 13, 12, 2)
          .fill(mix(light, 0xffffff, 0.35))
          .stroke({ color, width: 1, alpha: 0.6 });
      glass(48, 54, 13, 13);
      break;
    }
    case "scooter": {
      body.roundRect(-13, -2.2, 26, 4.4, 2).fill(0x34303b);
      body.roundRect(-9, -4, 15, 8, 3.5).fill(color);
      body.roundRect(7, -7.5, 3, 15, 1.5).fill(0x56606a);
      body.ellipse(-2, 0, 5, 8).fill(0x5b7fa6);
      cabin.circle(0, 0, 5.2).fill(light).circle(1.6, 0, 3.2).fill(GLASS);
      break;
    }
  }
  return { body, cabin: kind === "scooter" ? cabin : cabin };
}

/**
 * The two cabs (PRD §4.1): the same size, the same number of colors and details, the same polish.
 * "plain": a sleek modern cab. "mural": an older, rounder one with a hand-painted seaside mural.
 */
export function cab(which: Cab): VehicleArt {
  const body = new Graphics();
  const cabin = new Graphics();
  for (const x of [-18, 18]) for (const y of [-14, 14]) body.roundRect(x - 6.5, y - 2.8, 13, 5.6, 2).fill(0x2e2a35);
  if (which === "plain") {
    body.roundRect(-29, -14.5, 58, 29, 8).fill(0xc99123);
    body.roundRect(-27.8, -13.4, 55.6, 26, 7).fill(0xf6c544);
    // sculpted hood, a dark stripe along the sides, slim lights
    body.poly([10, -9.5, 26, -7, 27.5, 0, 26, 7, 10, 9.5]).fill(0xffd86b);
    body.poly([13, -1, 27, -0.8, 27, 0.8, 13, 1]).fill(0xe5ae2f);
    for (const y of [-12.4, 10.6]) body.roundRect(-20, y, 40, 1.9, 0.9).fill(0x3a3541);
    body.roundRect(-26, -7, 9, 14, 3).fill(0xffd86b);
    body.poly([24, -12, 28.6, -8, 28.6, -4.6, 25.6, -8]).poly([24, 12, 28.6, 8, 28.6, 4.6, 25.6, 8]).fill(0xfffbe6);
    body.roundRect(-28.8, -11.5, 2.4, 23, 1.2).fill(0xd0453e);
    cabin.roundRect(-16, -11.8, 29, 23.6, 6.5).fill(0x3a3541);
    cabin.poly([6.5, -9, 13, -10.4, 13, 10.4, 6.5, 9]).fill(0x4d7385);
    cabin.poly([7, -8, 10, -8.8, 10, 0, 7, 0]).fill({ color: GLINT, alpha: 0.75 });
    cabin.poly([-15.4, -9.6, -11, -8.4, -11, 8.4, -15.4, 9.6]).fill(0x4d7385);
    cabin.roundRect(-10.6, -9.4, 16.6, 18.8, 4).fill(0xf6c544);
    cabin.roundRect(-9, -7.8, 13.4, 15.6, 3).fill(0xffd86b);
    sign(cabin, 0x3a3541, 0xffffff);
  } else {
    body.roundRect(-29, -14.5, 58, 29, 12).fill(0x3d7f8c);
    body.roundRect(-27.8, -13.4, 55.6, 26, 11).fill(0x6fc0c4);
    // hood: a rising sun over waves
    body
      .moveTo(12, 0)
      .arc(12, 0, 9, -Math.PI / 2, Math.PI / 2)
      .fill(0xf6c544);
    for (let i = -2; i <= 2; i++)
      body.poly([20, i * 4.4 - 1.1, 25.5, i * 5 - 0.6, 25.5, i * 5 + 0.6, 20, i * 4.4 + 1.1]).fill(0xf08a5d);
    // sides: waves and a fish
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) body.circle(-21 + i * 7, s * 11.4, 3.1).fill(i % 2 ? 0xf6efe0 : 0x3f8f94);
      body.ellipse(20, s * 11, 3.6, 1.8).fill(0xe56b6f);
    }
    // trunk: flowers
    for (const [x, y, c] of [
      [-23, -6, 0xe56b6f],
      [-21, 1, 0xf6c544],
      [-24, 7, 0xffffff],
    ] as const) {
      for (let k = 0; k < 5; k++) body.circle(x + Math.cos(k * 1.2566) * 2.4, y + Math.sin(k * 1.2566) * 2.4, 1.6).fill(c);
      body.circle(x, y, 1.3).fill(0x8a5a3c);
    }
    body.circle(26.4, -8.6, 2.5).circle(26.4, 8.6, 2.5).fill(0xfffbe6);
    body.roundRect(-28.6, -10, 2.2, 5, 1).roundRect(-28.6, 5, 2.2, 5, 1).fill(0xd0453e);
    cabin.roundRect(-16, -11.8, 29, 23.6, 9).fill(0x3d7f8c);
    cabin.poly([6.5, -8.6, 12.6, -9.6, 12.6, 9.6, 6.5, 8.6]).fill(0x4d7385);
    cabin.poly([7, -7.8, 10, -8.4, 10, 0, 7, 0]).fill({ color: GLINT, alpha: 0.75 });
    cabin.poly([-15, -8.8, -11, -7.8, -11, 7.8, -15, 8.8]).fill(0x4d7385);
    // roof: night blue sea with a whale and stars
    cabin.roundRect(-10.6, -9.4, 16.6, 18.8, 5.5).fill(0xf2a65a);
    cabin.roundRect(-9.2, -8, 13.8, 16, 4.5).fill(0x35618e);
    cabin.ellipse(-2.4, 4.4, 4.6, 2.5).fill(0xf6efe0);
    cabin.poly([-6.4, 4.4, -9, 2.4, -9, 6.4]).fill(0xf6efe0);
    for (const [x, y] of [
      [-6, -5.4],
      [2, -6],
      [2.6, 5.4],
    ] as const)
      cabin.circle(x, y, 0.9).fill(0xffe9a3);
    sign(cabin, 0xf6c544, 0x35618e);
  }
  return { body, cabin };
}

function sign(g: Graphics, box: number, stripe: number) {
  g.roundRect(-4.6, -5, 5.2, 10, 1.8).fill(box);
  for (let i = 0; i < 4; i++) g.rect(-3.8 + (i % 2) * 1.9, -4 + i * 2, 1.9, 2).fill(stripe);
}

/** Dashboard figures as drawn on the shelf of the radio (also in the car lot, as SVG in lot/art.tsx). */
export interface Look {
  top: number;
  hair: number;
  skin: number;
  legs: number;
  hat?: number;
}
export const PEOPLE: readonly Look[] = [
  { top: 0xd9604c, hair: 0x4b3b33, skin: 0xf0c9a4, legs: 0x3f5f78 },
  { top: 0x3f8f94, hair: 0x2e2a35, skin: 0x9c6b4a, legs: 0xf6efe0 },
  { top: 0xf2d58f, hair: 0xb5651d, skin: 0xf3d3b5, legs: 0x5b7fa6 },
  { top: 0x6e8f5e, hair: 0xe9dfca, skin: 0xe6b994, legs: 0x7b5c44, hat: 0xe9dcc0 },
  { top: 0xb8688f, hair: 0x2e2a35, skin: 0x7a4f35, legs: 0x3a3541 },
  { top: 0xffffff, hair: 0x8a5a3c, skin: 0xf0c9a4, legs: 0xd9604c },
  { top: 0x5b7fa6, hair: 0x2e2a35, skin: 0xc68e68, legs: 0xc9a57b, hat: 0xe3a73f },
  { top: 0xe3a73f, hair: 0x5d4037, skin: 0x8d5a3b, legs: 0x3f6f78 },
  { top: 0xe9b7a0, hair: 0xd4a24c, skin: 0xf3d3b5, legs: 0x6e8f5e },
  { top: 0x7c93a8, hair: 0xf4f1e8, skin: 0xe6b994, legs: 0x56606a },
  { top: 0xc65f49, hair: 0x2e2a35, skin: 0xb07a55, legs: 0xf2d58f, hat: 0xd9604c },
  { top: 0x9cc7cf, hair: 0x8a3b2a, skin: 0xf0c9a4, legs: 0x4b3b33 },
];

/** Four steps of a walk, from above: swinging arms and feet. */
export function person(look: Look, step: number): Graphics {
  const g = new Graphics();
  const s = [0, 1, 0, -1][step % 4]!;
  g.ellipse(2.5 + s * 5, -3.4, 4, 2.4)
    .ellipse(2.5 - s * 5, 3.4, 4, 2.4)
    .fill(shade(look.legs, 0.8));
  g.circle(1 - s * 4.6, -8.2, 2.4)
    .circle(1 + s * 4.6, 8.2, 2.4)
    .fill(look.skin);
  g.ellipse(0, 0, 5.4, 9).fill(shade(look.top, 0.84));
  g.ellipse(-0.4, -0.5, 4.6, 7.8).fill(look.top);
  g.circle(1.2, 0, 5.3).fill(look.skin);
  if (look.hat !== undefined) g.circle(0.6, 0, 6.6).fill(shade(look.hat, 0.86)).circle(0.4, -0.3, 4.4).fill(look.hat);
  else
    g.moveTo(0, 0)
      .arc(0.4, 0, 5.4, 0.9, Math.PI * 2 - 0.9)
      .fill(look.hair);
  return g;
}

/** Sitting on a chair, a bench or a towel. */
export function sitter(look: Look): Graphics {
  const g = new Graphics();
  g.ellipse(7, -3, 5.5, 2.4).ellipse(7, 3, 5.5, 2.4).fill(look.legs);
  g.ellipse(0, 0, 5.2, 8.2).fill(look.top);
  g.circle(1, 0, 5).fill(look.skin);
  g.moveTo(0, 0)
    .arc(0.2, 0, 5.1, 0.9, Math.PI * 2 - 0.9)
    .fill(look.hair);
  return g;
}

export function dog(step: number): Graphics {
  const s = step % 2 ? 1.6 : -1.6;
  return new Graphics()
    .ellipse(5 + s, -3, 2.4, 1.3)
    .ellipse(5 - s, 3, 2.4, 1.3)
    .ellipse(-5 - s, -3, 2.4, 1.3)
    .ellipse(-5 + s, 3, 2.4, 1.3)
    .fill(0x8a5a3c)
    .ellipse(0, 0, 8, 3.8)
    .fill(0xb98658)
    .poly([-7, 0, -13, s * 1.8, -7, 1.6])
    .fill(0xb98658)
    .circle(9, 0, 3.6)
    .fill(0xc99a68)
    .circle(12.2, 0, 1.4)
    .fill(0x3a3541)
    .ellipse(7.4, -3.4, 2, 1.4)
    .ellipse(7.4, 3.4, 2, 1.4)
    .fill(0x7b5c44);
}

export function gull(flap: number): Graphics {
  const w = [15, 11, 6, 11][flap]!;
  return new Graphics()
    .poly([2, -1.5, -2, -w, -7, -w - 3, -4, -2])
    .poly([2, 1.5, -2, w, -7, w + 3, -4, 2])
    .fill(0xf6f3ea)
    .poly([-2, -w, -7, -w - 3, -4.6, -w + 3])
    .poly([-2, w, -7, w + 3, -4.6, w - 3])
    .fill(0x8b949c)
    .ellipse(0, 0, 8, 2.8)
    .fill(0xffffff)
    .poly([8, -1, 11.5, 0, 8, 1])
    .fill(0xefb04a);
}

export function pigeon(): Graphics {
  return new Graphics()
    .ellipse(0, 0, 5, 3)
    .fill(0x8f98a6)
    .ellipse(-2, 0, 3.4, 3.4)
    .fill(0x737d8c)
    .circle(4.6, 0, 2)
    .fill(0x5f7f78);
}

export function boat(kind: "boat" | "sailboat" | "rowboat", color: number): Graphics {
  const g = new Graphics();
  if (kind === "rowboat") {
    g.poly([-16, -6, 8, -7, 17, 0, 8, 7, -16, 6])
      .fill(shade(color, 0.8))
      .poly([-13, -4, 7, -5, 13, 0, 7, 5, -13, 4])
      .fill(0xc99a68);
    g.rect(-6, -5, 3, 10).rect(3, -5, 3, 10).fill(0x9b6f4b);
    return g;
  }
  const L = kind === "boat" ? 46 : 40;
  g.poly([-L, -13, L * 0.4, -14, L * 0.8, -8, L, 0, L * 0.8, 8, L * 0.4, 14, -L, 13]).fill(kind === "boat" ? color : 0xfaf4e4);
  g.poly([-L + 4, -9.5, L * 0.4, -10.5, L * 0.84, 0, L * 0.4, 10.5, -L + 4, 9.5]).fill(kind === "boat" ? 0xe9d3a8 : 0xd8ad78);
  if (kind === "boat") {
    g.roundRect(-14, -8, 24, 16, 3).fill(0xfaf4e4).roundRect(4, -6, 5, 12, 1.5).fill(GLASS);
    g.circle(-28, 0, 5).stroke({ color: 0xd9604c, width: 2.6 });
  } else {
    g.poly([10, -1, -26, -4, 10, -16]).fill({ color, alpha: 0.95 });
    g.poly([12, -2, 33, 0, 12, -13]).fill({ color: 0xffffff, alpha: 0.95 });
    g.circle(11, 0, 2.2).fill(0x7b5c44);
  }
  return g;
}

export function ferry(): Graphics {
  const g = new Graphics();
  g.poly([-150, -44, 100, -44, 138, -26, 150, 0, 138, 26, 100, 44, -150, 44]).fill(0x35618e);
  g.poly([-146, -39, 98, -39, 132, -22, 142, 0, 132, 22, 98, 39, -146, 39]).fill(0xf6efe0);
  g.roundRect(-110, -30, 170, 60, 8).fill(0xffffff).roundRect(-104, -25, 158, 50, 6).fill(0xe4e9e6);
  g.roundRect(34, -22, 16, 44, 4).fill(GLASS);
  for (let i = 0; i < 6; i++)
    g.roundRect(-96 + i * 20, -21, 13, 5, 2)
      .roundRect(-96 + i * 20, 16, 13, 5, 2)
      .fill(0xe3a73f);
  g.circle(-30, 0, 15).fill(0xd9604c).circle(-30, 0, 10).fill(0x3a3541);
  g.roundRect(76, -14, 26, 28, 3).fill(0xb58a62);
  for (const y of [-34, 34]) for (let i = 0; i < 3; i++) g.ellipse(-80 + i * 60, y, 13, 4).fill(0xf08a5d);
  return g;
}

export function swimmer(look: Look): Graphics {
  return new Graphics()
    .ellipse(-3, 0, 9, 7)
    .fill({ color: 0xffffff, alpha: 0.4 })
    .circle(0, 0, 4.4)
    .fill(look.skin)
    .moveTo(0, 0)
    .arc(-0.5, 0, 4.5, 0.9, Math.PI * 2 - 0.9)
    .fill(look.top);
}

export function balloon(color: number): Graphics {
  return new Graphics().ellipse(0, 0, 8, 7).fill(color).ellipse(2.5, -2.5, 2.4, 1.6).fill({ color: 0xffffff, alpha: 0.75 });
}

/** A soft round spot (smoke, cloud shadows, glows). */
export function softSpot(r: number, color: number, layers = 9): Graphics {
  const g = new Graphics();
  for (let i = 0; i < layers; i++) g.circle(0, 0, r * (1 - i / layers)).fill({ color, alpha: 1.25 / layers });
  return g;
}
