import type { KiteDesign, Landscape } from "@little-worlds/schema";
import { Application, Container, Graphics } from "pixi.js";
import { KITE_HEX, hexNumber } from "../art/colors.ts";
import { OUTLINES, tailAnchor } from "../art/shapes.ts";
import type { SkyPoint } from "../flight/flight.ts";
import { PARALLAX, frameBox, type Subject } from "../camera/camera.ts";
import { subjectsOf } from "../camera/subjects.ts";
import { SKY_SHARE } from "./geometry.ts";

/** The sky is the upper part of the view; the ground (and the flyer) below it. */
export { SKY_SHARE };

export interface SceneDeps {
  design: KiteDesign;
  reducedMotion: boolean;
  /** Read every frame. */
  frame: () => {
    landscape: Landscape;
    /** Viewpoint, possibly between two while the view pans (0..2). */
    view: number;
    kite: SkyPoint;
    /** The kite hangs (an interruption): 0..1 how far it has drooped. */
    hang: number;
    /** The cue's change: 0..1 how far in it is, its size, and a cloud bank or a band of mist. */
    clouds: { amount: number; size: number; visual: "clouds" | "mist" };
    /** A warm, pleasant change in the sky: 0..1. */
    glow: number;
    /** A subject is in the viewfinder: Snap would take a photo (the frame glows; photo journey spec §3). */
    framed: boolean;
    /** Subjects under a soft mist (the interruption's target; photo journey spec §5.2): 0..1 each. */
    covered: Readonly<Record<string, number>>;
    /** Golden light on a wonder after a pleasant resolution (its target), 0..1. */
    spotlight: { id: string; amount: number } | null;
  };
}

const SKY: Record<Landscape, [number, number]> = {
  meadow: [0x8cc4ea, 0xdcefd9],
  coast: [0x7db7e0, 0xe4f1f4],
  summit: [0x6f9fd2, 0xdde6f2],
};

/** Draws the landscape and the kite; returns the function that stops it. Nothing is logged here. */
export function drawScene(app: Application, deps: SceneDeps): () => void {
  const sky = new Graphics();
  const glow = new Graphics();
  const ambient = new Container();
  const bank = new Container();
  const mist = new Graphics();
  const ground = new Container();
  const string = new Graphics();
  const subjects = new Container();
  const veil = new Graphics();
  const light = new Graphics();
  const finder = new Graphics();
  const kite = new Container();
  const flyer = new Graphics();
  app.stage.addChild(sky, glow, ambient, bank, mist, ground, subjects, light, veil, finder, string, kite, flyer);

  // ambient clouds: three soft ones, always the same
  const puffs = [0.18, 0.55, 0.82].map((x, k) => {
    const g = cloud(0xffffff, 0.75);
    g.scale.set(0.8 + 0.2 * k);
    ambient.addChild(g);
    return { g, x, y: 0.12 + 0.09 * k };
  });
  // the cue: a bank of grey-white clouds
  const bankClouds = Array.from({ length: 7 }, (_, k) => {
    const g = cloud(0xeef1f6, 0.95);
    bank.addChild(g);
    return { g, k };
  });

  let landscapeDrawn: Landscape | null = null;
  let layers: { g: Graphics; depth: number }[] = [];
  let drawn: { s: Subject; g: Graphics }[] = [];
  let t = 0;
  let w = 0;
  let h = 0;

  const draw = () => {
    t += app.ticker.deltaMS;
    const f = deps.frame();
    if (app.screen.width !== w || app.screen.height !== h || f.landscape !== landscapeDrawn) {
      w = app.screen.width;
      h = app.screen.height;
      landscapeDrawn = f.landscape;
      layers = drawGround(ground, f.landscape, w, h);
      drawn = drawSubjects(subjects, subjectsOf(f.landscape), w, h);
      const [top, bottom] = SKY[f.landscape];
      sky.clear();
      const steps = 24;
      for (let i = 0; i < steps; i++) {
        sky.rect(0, (h * i) / steps, w, h / steps + 1).fill(mix(top, bottom, i / (steps - 1)));
      }
      flyer.clear();
      drawFlyer(flyer, w * 0.5, h * 0.9, h);
    }
    // parallax: the ground layers shift with the viewpoint
    for (const l of layers) l.g.x = -(f.view - 1) * w * PARALLAX * l.depth;
    // the subjects stand on their layers and move with them (camera.ts uses the same shift)
    veil.clear();
    light.clear();
    for (const d of drawn) {
      d.g.x = -(f.view - 1) * w * PARALLAX * d.s.depth;
      if (f.spotlight && f.spotlight.id === d.s.id) {
        const bx = (d.s.x - (f.view - 1) * PARALLAX * d.s.depth) * w;
        const pad = 0.02 * w;
        light
          .roundRect(bx - pad, d.s.y * h - pad, d.s.w * w + 2 * pad, d.s.h * h + 2 * pad, pad)
          .fill({ color: 0xffc46b, alpha: 0.28 * f.spotlight.amount });
      }
      const c = f.covered[d.s.id] ?? 0;
      if (c > 0) {
        const bx = (d.s.x - (f.view - 1) * PARALLAX * d.s.depth) * w;
        const pad = 0.025 * w;
        veil
          .roundRect(bx - pad, d.s.y * h - pad, d.s.w * w + 2 * pad, d.s.h * h + 2 * pad, pad)
          .fill({ color: 0xf2eef6, alpha: 0.9 * c });
      }
    }
    // the viewfinder beneath the kite; it glows while a subject is in frame (the same in every window)
    const fb = frameBox(f.kite);
    finder.clear();
    drawFinder(finder, fb.x * w, fb.y * h, fb.w * w, fb.h * h, f.framed);
    glow.clear();
    if (f.glow > 0) glow.rect(0, 0, w, h * SKY_SHARE).fill({ color: 0xffc46b, alpha: 0.2 * f.glow });

    const drift = deps.reducedMotion ? 0 : t / 1000;
    for (const p of puffs) {
      const x = (((p.x + drift * 0.004) % 1.2) - 0.1) * w;
      p.g.position.set(x, p.y * h);
      p.g.scale.set((w / 1280) * 0.9);
    }
    const isMist = f.clouds.visual === "mist";
    bank.alpha = f.clouds.amount * 0.95;
    bank.visible = f.clouds.amount > 0 && !isMist;
    // the retest cue: soft, pale bands of mist over the same share of the sky, drifting in alike
    mist.clear();
    if (isMist && f.clouds.amount > 0) {
      const span = f.clouds.size * w * 1.5 + w * 0.12;
      const x0 = w * 0.02 - (1 - f.clouds.amount) * w * 0.12;
      for (let k = 0; k < 4; k++) {
        const wave = deps.reducedMotion ? 0 : Math.sin(t / 3200 + k) * 8;
        mist
          .roundRect(x0 + k * w * 0.03 + wave, h * (0.06 + 0.045 * k), span - k * w * 0.05, h * 0.05, h * 0.025)
          .fill({ color: 0xf2eef6, alpha: 0.5 * f.clouds.amount });
      }
    }
    // the bank covers about `size` of the sky's width, drifting in from the left edge
    for (const c of bankClouds) {
      const span = f.clouds.size * w * 1.5;
      const x = w * 0.06 + (c.k / 6) * span + (deps.reducedMotion ? 0 : Math.sin(t / 3000 + c.k) * 6);
      c.g.position.set(x - (1 - f.clouds.amount) * w * 0.12, h * (0.07 + 0.05 * (c.k % 3)));
      c.g.scale.set((w / 1280) * 1.15);
    }

    // the kite: in the sky, hanging lower and swaying gently while the wind rests
    const sway = deps.reducedMotion ? 0 : Math.sin(t / 900) * (0.006 + 0.01 * f.hang);
    const bob = deps.reducedMotion ? 0 : Math.sin(t / 1300) * 0.004 * (1 - f.hang);
    const kx = (f.kite.x + sway) * w;
    const ky = (f.kite.y + bob + 0.07 * f.hang) * h * SKY_SHARE;
    drawKite(kite, deps.design, (w / 1280) * 0.62, f.hang);
    kite.position.set(kx, ky);
    kite.rotation = (deps.reducedMotion ? 0 : Math.sin(t / 1100) * 0.05) + 0.35 * f.hang;
    const hx = w * 0.5 + 8;
    const hy = h * 0.9 - h * 0.075;
    string.clear();
    string
      .moveTo(hx, hy)
      .quadraticCurveTo((hx + kx) / 2, Math.max(hy, ky) - (1 - f.hang) * 40 + f.hang * 60, kx, ky + 20)
      .stroke({ width: 1.4, color: 0x3b3a4a, alpha: 0.6 });
  };
  app.ticker.add(draw);
  return () => app.ticker.remove(draw);
}

/** The viewfinder: four corner brackets and a faint pane; warm while a subject is in frame. */
function drawFinder(g: Graphics, x: number, y: number, fw: number, fh: number, framed: boolean) {
  const color = framed ? 0xffd36e : 0xffffff;
  const k = Math.min(fw, fh) * 0.18;
  g.rect(x, y, fw, fh).fill({ color, alpha: framed ? 0.12 : 0.06 });
  for (const [cx, cy, dx, dy] of [
    [x, y, 1, 1],
    [x + fw, y, -1, 1],
    [x, y + fh, 1, -1],
    [x + fw, y + fh, -1, -1],
  ] as const)
    g.moveTo(cx + dx * k, cy)
      .lineTo(cx, cy)
      .lineTo(cx, cy + dy * k);
  g.stroke({ width: framed ? 3 : 2, color, alpha: framed ? 0.95 : 0.7 });
}

/** The landscape's subjects, each drawn inside its box (view units at the middle viewpoint). */
function drawSubjects(c: Container, list: readonly Subject[], w: number, h: number): { s: Subject; g: Graphics }[] {
  for (const ch of c.removeChildren()) ch.destroy();
  return list.map((s) => {
    const g = new Graphics();
    drawSubject(g, s.id, s.x * w, s.y * h, s.w * w, s.h * h);
    c.addChild(g);
    return { s, g };
  });
}

/** One subject in its box (x, y, width, height in pixels). */
export function drawSubject(g: Graphics, id: string, x: number, y: number, bw: number, bh: number) {
  const cx = x + bw / 2;
  switch (id) {
    case "windmill": {
      const top = y + bh * 0.42;
      g.poly([cx - bw * 0.22, y + bh, cx - bw * 0.14, top, cx + bw * 0.14, top, cx + bw * 0.22, y + bh]).fill(0xc9a77c);
      g.poly([cx - bw * 0.18, top, cx, top - bh * 0.08, cx + bw * 0.18, top]).fill(0x8a5f3a);
      g.rect(cx - bw * 0.05, y + bh * 0.8, bw * 0.1, bh * 0.2).fill(0x6b4a2e);
      const hub = { x: cx, y: top - bh * 0.02 };
      const r = Math.min(bw * 0.5, bh * 0.4);
      for (let k = 0; k < 4; k++) {
        const a = Math.PI / 8 + (k * Math.PI) / 2;
        const ex = hub.x + Math.cos(a) * r;
        const ey = hub.y + Math.sin(a) * r;
        const nx = -Math.sin(a) * r * 0.14;
        const ny = Math.cos(a) * r * 0.14;
        g.poly([hub.x, hub.y, ex, ey, ex + nx, ey + ny, hub.x + nx * 0.3, hub.y + ny * 0.3]).fill(0xf4efe6);
      }
      g.circle(hub.x, hub.y, r * 0.08).fill(0x6b4a2e);
      return;
    }
    case "ponies":
      for (const [k, px] of [0.28, 0.72].entries()) {
        const bx = x + bw * px;
        const by = y + bh * (0.45 + k * 0.05);
        const color = k === 0 ? 0x8a5f3a : 0xb08a5e;
        g.ellipse(bx, by, bw * 0.17, bh * 0.22).fill(color);
        for (const lx of [-0.12, -0.06, 0.06, 0.12]) g.rect(bx + bw * lx, by, bw * 0.025, bh * 0.5).fill(color);
        g.poly([
          bx + bw * 0.12,
          by - bh * 0.1,
          bx + bw * 0.22,
          by - bh * 0.45,
          bx + bw * 0.27,
          by - bh * 0.3,
          bx + bw * 0.17,
          by + bh * 0.05,
        ]).fill(color);
      }
      return;
    case "lighthouse":
      g.poly([cx - bw * 0.36, y + bh, cx - bw * 0.24, y + bh * 0.22, cx + bw * 0.24, y + bh * 0.22, cx + bw * 0.36, y + bh]).fill(
        0xf4efe6,
      );
      g.rect(cx - bw * 0.3, y + bh * 0.42, bw * 0.6, bh * 0.1).fill(0xd2614f);
      g.rect(cx - bw * 0.33, y + bh * 0.7, bw * 0.66, bh * 0.1).fill(0xd2614f);
      g.rect(cx - bw * 0.2, y + bh * 0.1, bw * 0.4, bh * 0.12).fill(0xffe9a8);
      g.poly([cx - bw * 0.32, y + bh * 0.1, cx, y, cx + bw * 0.32, y + bh * 0.1]).fill(0xd2614f);
      return;
    case "seal_rocks":
      g.poly([
        x,
        y + bh,
        x + bw * 0.15,
        y + bh * 0.35,
        x + bw * 0.4,
        y + bh * 0.2,
        x + bw * 0.55,
        y + bh * 0.55,
        x + bw * 0.75,
        y + bh * 0.3,
        x + bw,
        y + bh,
      ]).fill(0x7d7468);
      g.ellipse(x + bw * 0.3, y + bh * 0.22, bw * 0.08, bh * 0.16).fill(0x5d5a5f);
      g.ellipse(x + bw * 0.76, y + bh * 0.3, bw * 0.07, bh * 0.15).fill(0x5d5a5f);
      return;
    case "stone_arch":
      g.poly([
        x,
        y + bh,
        x + bw * 0.08,
        y + bh * 0.3,
        cx,
        y,
        x + bw * 0.92,
        y + bh * 0.3,
        x + bw,
        y + bh,
        x + bw * 0.74,
        y + bh,
        x + bw * 0.7,
        y + bh * 0.5,
        cx,
        y + bh * 0.32,
        x + bw * 0.3,
        y + bh * 0.5,
        x + bw * 0.26,
        y + bh,
      ]).fill(0xa08a74);
      return;
    case "mountain_lake":
      g.ellipse(cx, y + bh / 2, bw / 2, bh / 2).fill(0x5fa2c9);
      g.ellipse(cx - bw * 0.1, y + bh * 0.4, bw * 0.22, bh * 0.12).fill({ color: 0xffffff, alpha: 0.35 });
      return;
    default:
      g.circle(cx, y + bh / 2, Math.min(bw, bh) / 2).fill(0xf2a7c3);
  }
}

function cloud(color: number, alpha: number): Graphics {
  return new Graphics()
    .ellipse(0, 0, 60, 24)
    .ellipse(-40, 8, 40, 18)
    .ellipse(42, 8, 44, 18)
    .ellipse(10, -14, 34, 20)
    .fill({ color, alpha });
}

let kiteKey = "";
function drawKite(c: Container, design: KiteDesign, scale: number, hang: number) {
  const key = `${JSON.stringify(design)}:${scale.toFixed(3)}:${hang > 0.5 ? 1 : 0}`;
  if (key === kiteKey && c.children.length > 0) return;
  kiteKey = key;
  for (const ch of c.removeChildren()) ch.destroy();
  const main = hexNumber(KITE_HEX[design.colors[0]]);
  const accent = hexNumber(KITE_HEX[design.colors[1]]);
  const pts = OUTLINES[design.shape].flatMap(([x, y]) => [x * scale, y * scale]);
  const body = new Graphics().poly(pts).fill(main).stroke({ width: 1.5, color: 0x3b3a4a, alpha: 0.35 });
  const mask = new Graphics().poly(pts).fill(0xffffff);
  const pattern = new Graphics();
  if (design.pattern === "stripes")
    for (const x of [-36, -12, 12, 36]) pattern.rect((x - 5) * scale, -60 * scale, 10 * scale, 120 * scale);
  else if (design.pattern === "dots")
    for (const [x, y] of [
      [-14, -14],
      [14, -14],
      [0, 6],
      [-16, 22],
      [16, 22],
    ] as const)
      pattern.circle(x * scale, y * scale, 6 * scale);
  else if (design.pattern === "sun") pattern.circle(0, 0, 15 * scale);
  else pattern.poly(pts).stroke({ width: 6 * scale, color: accent });
  if (design.pattern !== "plain") pattern.fill(accent);
  pattern.mask = mask;
  const [tx, ty] = tailAnchor(design.shape);
  const tail = new Graphics();
  const sag = 1 + hang * 0.6;
  tail
    .moveTo(tx * scale, ty * scale)
    .bezierCurveTo(
      (tx + 14) * scale,
      (ty + 18 * sag) * scale,
      (tx - 14) * scale,
      (ty + 34 * sag) * scale,
      tx * scale,
      (ty + 52 * sag) * scale,
    )
    .stroke({
      width: design.tail === "streamer" ? 6 * scale : 1.5,
      color: design.tail === "streamer" ? accent : 0x3b3a4a,
      alpha: 0.8,
    });
  if (design.tail !== "streamer")
    for (const k of [0.35, 0.7, 1]) {
      const y = (ty + 52 * sag * k) * scale;
      if (design.tail === "ribbons")
        tail.roundRect((tx - 7) * scale, y - 3 * scale, 14 * scale, 6 * scale, 3 * scale).fill(accent);
      else
        tail
          .poly([(tx - 9) * scale, y - 6 * scale, tx * scale, y, (tx - 9) * scale, y + 6 * scale])
          .poly([(tx + 9) * scale, y - 6 * scale, tx * scale, y, (tx + 9) * scale, y + 6 * scale])
          .fill(accent);
    }
  c.addChild(tail, body, mask, pattern);
}

function drawFlyer(g: Graphics, x: number, y: number, h: number) {
  const s = h / 800;
  g.circle(x, y - 70 * s, 11 * s).fill(0x5b4636);
  g.roundRect(x - 12 * s, y - 58 * s, 24 * s, 40 * s, 8 * s).fill(0x5f7fa8);
  g.rect(x - 10 * s, y - 20 * s, 7 * s, 22 * s).fill(0x3e4a5c);
  g.rect(x + 3 * s, y - 20 * s, 7 * s, 22 * s).fill(0x3e4a5c);
  g.moveTo(x + 10 * s, y - 52 * s)
    .lineTo(x + 18 * s, y - 62 * s)
    .stroke({ width: 5 * s, color: 0x5f7fa8 });
}

/** The ground of a landscape in layers (far to near); each layer moves with the viewpoint by its depth. */
function drawGround(c: Container, landscape: Landscape, w: number, h: number): { g: Graphics; depth: number }[] {
  for (const ch of c.removeChildren()) ch.destroy();
  const base = h * SKY_SHARE;
  const out: { g: Graphics; depth: number }[] = [];
  const layer = (depth: number) => {
    const g = new Graphics();
    c.addChild(g);
    out.push({ g, depth });
    return g;
  };
  const wide = w * 1.6;
  const x0 = -w * 0.3;
  if (landscape === "meadow") {
    hills(layer(0.3), x0, wide, base - h * 0.04, h * 0.08, 0x9cc98a, 3);
    hills(layer(0.6), x0, wide, base + h * 0.02, h * 0.07, 0x84bb6e, 4);
    const near = layer(1);
    near.rect(x0, base + h * 0.08, wide, h).fill(0x74ad5c);
    for (let i = 0; i < 40; i++) {
      const fx = x0 + (((i * 97) % 160) / 160) * wide;
      const fy = base + h * (0.12 + ((i * 37) % 17) / 100);
      near.circle(fx, fy, h * 0.005).fill([0xf6e27a, 0xffffff, 0xf2a7c3][i % 3]!);
    }
  } else if (landscape === "coast") {
    const sea = layer(0.2);
    sea.rect(x0, base - h * 0.02, wide, h * 0.12).fill(0x4f9bc4);
    for (let i = 0; i < 12; i++)
      sea.rect(x0 + (i / 12) * wide, base + h * (0.01 + (i % 3) * 0.025), w * 0.05, 2).fill({ color: 0xffffff, alpha: 0.5 });
    const cliff = layer(0.6);
    cliff
      .poly([
        x0 + wide * 0.62,
        base + h * 0.1,
        x0 + wide * 0.7,
        base - h * 0.06,
        x0 + wide * 0.86,
        base - h * 0.08,
        x0 + wide,
        base + h * 0.1,
      ])
      .fill(0xb9a07a);
    const beach = layer(1);
    beach.rect(x0, base + h * 0.1, wide, h).fill(0xe8d6a8);
    beach.rect(x0, base + h * 0.1, wide, h * 0.015).fill({ color: 0xffffff, alpha: 0.6 });
  } else {
    const far = layer(0.25);
    peaks(far, x0, wide, base, h * 0.3, 0x93a9c6, 5, true);
    const mid = layer(0.55);
    peaks(mid, x0, wide, base + h * 0.06, h * 0.18, 0x7d93ad, 6, false);
    const near = layer(1);
    near.rect(x0, base + h * 0.09, wide, h).fill(0x8d9a7f);
    for (let i = 0; i < 9; i++)
      near.ellipse(x0 + (((i * 131) % 100) / 100) * wide, base + h * (0.13 + (i % 3) * 0.04), w * 0.02, h * 0.012).fill(0x737c6a);
  }
  return out;
}

function hills(g: Graphics, x0: number, wide: number, y: number, amp: number, color: number, n: number) {
  g.moveTo(x0, y + amp * 2);
  for (let i = 0; i <= n * 8; i++) {
    const x = x0 + (i / (n * 8)) * wide;
    g.lineTo(x, y - Math.sin((i / 8) * Math.PI) ** 2 * amp);
  }
  g.lineTo(x0 + wide, y + amp * 6)
    .lineTo(x0, y + amp * 6)
    .closePath()
    .fill(color);
}

function peaks(g: Graphics, x0: number, wide: number, y: number, amp: number, color: number, n: number, snow: boolean) {
  const pts: number[] = [x0, y + amp];
  const caps: number[][] = [];
  const step = wide / n;
  for (let i = 0; i < n; i++) {
    const a = x0 + i * step;
    const top = y - amp * (0.6 + 0.4 * (((i * 7) % 5) / 4));
    pts.push(a + step / 2, top, a + step, y);
    const k = 0.18;
    caps.push([
      a + step / 2 - (step / 2) * k * 1.4,
      top + amp * k,
      a + step / 2,
      top,
      a + step / 2 + (step / 2) * k * 1.4,
      top + amp * k,
    ]);
  }
  pts.push(x0 + wide, y + amp);
  g.poly(pts).fill(color);
  if (snow) for (const c of caps) g.poly(c).fill(0xf6f8fb);
}

function mix(a: number, b: number, k: number): number {
  const ch = (s: number) => [(a >> s) & 255, (b >> s) & 255] as const;
  const out = [16, 8, 0].map((s) => {
    const [x, y] = ch(s);
    return Math.round(x + (y - x) * k) << s;
  });
  return out[0]! | out[1]! | out[2]!;
}
