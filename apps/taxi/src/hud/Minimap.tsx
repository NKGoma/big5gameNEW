import { useEffect, useRef } from "react";
import { useStore } from "zustand";
import { HARBOR_RING, landOutline } from "../city/coast.ts";
import { BOUNDS } from "../city/geometry.ts";
import { DINER, EDGES, FUEL_STATIONS, OFFICES, edgesOf, farePlan, placeAt, pointAt, type Path } from "../city/plan.ts";
import { COPY } from "../copy.ts";
import type { Game } from "../game.ts";
import { BIN } from "../shift/shift.ts";

export const BASE_SCALE = 0.09;
const S = BASE_SCALE; // base picture: pixels per city unit
export const PAD = 2600;
const SIZE = 236;
const SIZE_OFFER = 330;

/** The streets, the coast and nothing else: drawn once. */
let picture: HTMLCanvasElement | null = null;
export const basePicture = () => (picture ??= drawBase());
function drawBase(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = (BOUNDS.x1 - BOUNDS.x0 + PAD * 2) * S;
  c.height = (BOUNDS.y1 - BOUNDS.y0 + PAD * 2) * S;
  const g = c.getContext("2d")!;
  g.scale(S, S);
  g.translate(PAD - BOUNDS.x0, PAD - BOUNDS.y0);
  const poly = (p: readonly number[], color: string) => {
    g.beginPath();
    for (let i = 0; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!);
    g.closePath();
    g.fillStyle = color;
    g.fill();
  };
  g.fillStyle = "#8fd0d3";
  g.fillRect(-1e5, -1e5, 2e5, 2e5);
  poly(landOutline(), "#e4dcbb");
  poly(HARBOR_RING, "#8fd0d3");
  g.lineCap = g.lineJoin = "round";
  for (const [color, width] of [
    ["#c9bd97", 190],
    ["#fffdf4", 130],
  ] as const) {
    g.strokeStyle = color;
    g.lineWidth = width;
    for (const e of EDGES.values()) {
      g.beginPath();
      for (const p of e.pts) g.lineTo(p.x, p.y);
      g.stroke();
    }
  }
  return c;
}

/**
 * Streets driven before look a little worn: the same color with light wheel tracks (v2 PRD §5.1), so
 * that a choice of route does not depend on memory. Draws only what came since the last call.
 */
function wornLayer(like: HTMLCanvasElement, driven: Game["shift"]["driven"]) {
  const c = document.createElement("canvas");
  c.width = like.width;
  c.height = like.height;
  const g = c.getContext("2d")!;
  g.scale(S, S);
  g.translate(PAD - BOUNDS.x0, PAD - BOUNDS.y0);
  g.strokeStyle = "#d8cba6";
  g.lineWidth = 16;
  const done = new Map<string, Set<number>>();
  return {
    canvas: c,
    update() {
      for (const [id, bins] of driven) {
        let had = done.get(id);
        if (!had) done.set(id, (had = new Set()));
        if (had.size === bins.size) continue;
        const e = EDGES.get(id)!;
        for (const b of bins) {
          if (had.has(b)) continue;
          had.add(b);
          const p = pointAt(e.pts, e.cum, b * BIN);
          const q = pointAt(e.pts, e.cum, Math.min(e.length, (b + 1) * BIN));
          for (const side of [-28, 28]) {
            g.beginPath();
            g.moveTo(p.x - Math.sin(p.angle) * side, p.y + Math.cos(p.angle) * side);
            g.lineTo(q.x - Math.sin(q.angle) * side, q.y + Math.cos(q.angle) * side);
            g.stroke();
          }
        }
      }
    },
  };
}

function trace(g: CanvasRenderingContext2D, path: Path, from: number) {
  g.beginPath();
  for (let s = from; s <= path.length; s += 60) {
    const p = pointAt(path.pts, path.cum, s);
    g.lineTo(p.x, p.y);
  }
  g.stroke();
}

/**
 * North is up. While two routes are offered the map grows to show both to their end, with the street
 * name of each ("via …", PRD §4.3): the same size and style for both labels.
 */
export function Minimap({ game, onDraw }: { game: Game; onDraw: (draw: (() => void) | null) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const routes = useStore(game.shift.store, (s) => s.routes);
  const offer = routes !== null && routes.choice === null;
  const ways = useStore(game.moments.backseat.store, (s) => s.ways !== null);
  const size = offer || ways ? SIZE_OFFER : SIZE;

  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const base = basePicture();
    const worn = wornLayer(base, game.shift.driven);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = c.height = SIZE_OFFER * dpr;
    const mid = { x: game.world.car.x, y: game.world.car.y, span: 5000 };
    let last = 0;
    onDraw(() => {
      const now = performance.now();
      if (now - last < 50) return;
      const ease = last === 0 ? 1 : 1 - Math.exp(-(now - last) / 260);
      last = now;
      const { car } = game.world;
      const { routes } = game.shift.store.getState();
      const open = routes !== null && routes.choice === null;
      let want = { x: car.x, y: car.y, span: 5000 };
      if (open || game.view.lines.length > 1) {
        let [x0, y0, x1, y1] = [car.x, car.y, car.x, car.y];
        for (const p of game.view.lines.flatMap((l) => l.path.pts)) {
          x0 = Math.min(x0, p.x);
          x1 = Math.max(x1, p.x);
          y0 = Math.min(y0, p.y);
          y1 = Math.max(y1, p.y);
        }
        want = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, span: Math.max(x1 - x0, y1 - y0) * 1.32 + 500 };
      }
      mid.x += (want.x - mid.x) * ease;
      mid.y += (want.y - mid.y) * ease;
      mid.span += (want.span - mid.span) * ease;
      const k = c.width / mid.span;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = "#8fd0d3";
      g.fillRect(0, 0, c.width, c.height);
      g.setTransform(k, 0, 0, k, c.width / 2 - mid.x * k, c.height / 2 - mid.y * k);
      g.drawImage(base, BOUNDS.x0 - PAD, BOUNDS.y0 - PAD, base.width / S, base.height / S);
      worn.update();
      g.drawImage(worn.canvas, BOUNDS.x0 - PAD, BOUNDS.y0 - PAD, base.width / S, base.height / S);
      const px = dpr / k;
      g.lineCap = g.lineJoin = "round";
      for (const { path, main } of [...game.view.lines].sort((a, b) => Number(a.main) - Number(b.main))) {
        g.strokeStyle = "#ffffff";
        g.lineWidth = 9 * px;
        trace(g, path, 0);
        g.strokeStyle = main ? "#2f86e8" : "#8cc4f0";
        g.lineWidth = 5.4 * px;
        trace(g, path, 0);
      }
      const dot = (x: number, y: number, r: number, fill: string) => {
        g.beginPath();
        g.arc(x, y, r * px, 0, Math.PI * 2);
        g.fillStyle = fill;
        g.fill();
        g.lineWidth = 2.4 * px;
        g.strokeStyle = "#ffffff";
        g.stroke();
      };
      const d = placeAt(DINER);
      dot(d.x, d.y, 4.6, "#5b8fbe");
      for (const f of FUEL_STATIONS) {
        const q = placeAt(f);
        dot(q.x, q.y, 4.6, "#d08a2e");
      }
      for (const o of OFFICES) officePin(g, placeAt(o), px);
      if (game.view.target) dot(game.view.target.x, game.view.target.y, 7.5, "#20a98c");
      g.save();
      g.translate(car.x, car.y);
      g.rotate(car.heading);
      g.scale(px, px);
      g.beginPath();
      g.moveTo(10, 0);
      g.lineTo(-7, 6.5);
      g.lineTo(-3.6, 0);
      g.lineTo(-7, -6.5);
      g.closePath();
      g.fillStyle = "#3a3541";
      g.strokeStyle = "#ffffff";
      g.lineWidth = 3;
      g.lineJoin = "round";
      g.stroke();
      g.fill();
      g.restore();
      // the two street names sit beside their own street
      const el = labels.current;
      if (el && open) {
        const spots = (["known", "new"] as const).map((w) => labelSpot(game.shift.store.getState().fare, w));
        const css = spots.map((p) => ({
          x: ((p.x - mid.x) / mid.span + 0.5) * SIZE_OFFER,
          y: ((p.y - mid.y) / mid.span + 0.5) * SIZE_OFFER,
        }));
        if (Math.abs(css[0]!.y - css[1]!.y) < 30 && Math.abs(css[0]!.x - css[1]!.x) < 150) {
          const up = css[0]!.y <= css[1]!.y ? 0 : 1;
          const m = (css[0]!.y + css[1]!.y) / 2;
          css[up]!.y = m - 16;
          css[1 - up]!.y = m + 16;
        }
        [...el.children].forEach((child, i) => {
          const n = child as HTMLElement;
          const half = n.offsetWidth / 2 + 6;
          n.style.left = `${Math.max(half, Math.min(SIZE_OFFER - half, css[i]!.x))}px`;
          n.style.top = `${Math.max(18, Math.min(SIZE_OFFER - 18, css[i]!.y))}px`;
        });
      }
    });
    return () => onDraw(null);
  }, [game, onDraw]);

  return (
    <div className={offer ? "minimap minimap--offer" : "minimap"} data-testid="minimap">
      <button
        type="button"
        className="minimap-open"
        data-testid="map-open"
        aria-label={COPY.map.open}
        onClick={(e) => {
          game.moments.messages.toggle("click");
          if (e.detail > 0) e.currentTarget.blur();
        }}
      >
        <kbd>M</kbd>
      </button>
      <canvas ref={canvas} aria-hidden="true" style={{ width: size, height: size }} />
      {offer && (
        <div className="minimap-labels" ref={labels} aria-label="Two ways to go" role="group">
          <span data-testid="via-known" data-main={routes.highlighted === "known"}>
            {routes.known.label}
          </span>
          <span data-testid="via-new" data-main={routes.highlighted === "new"}>
            {routes.other.label}
          </span>
        </div>
      )}
    </div>
  );
}

/** A lost-and-found office: always on the map, the same with or without something on the back seat. */
export function officePin(g: CanvasRenderingContext2D, { x, y }: { x: number; y: number }, px: number, named = true) {
  g.save();
  g.translate(x, y);
  g.scale(px, px);
  g.beginPath();
  g.roundRect(-7, -7, 14, 14, 4);
  g.fillStyle = "#8a4f9e";
  g.strokeStyle = "#ffffff";
  g.lineWidth = 2.4;
  g.fill();
  g.stroke();
  g.fillStyle = "#ffffff";
  g.fillRect(-4, -0.5, 8, 4.5);
  g.fillRect(-4.8, -3.6, 9.6, 2.2);
  if (named) {
    g.font = "600 12px Fredoka, sans-serif";
    g.textAlign = "center";
    g.lineWidth = 3.5;
    g.strokeStyle = "rgb(255 253 244 / 92%)";
    g.strokeText(COPY.office, 0, 21);
    g.fillStyle = "#3a3541";
    g.fillText(COPY.office, 0, 21);
  }
  g.restore();
}

/** The middle of the street a route is named after. */
function labelSpot(fare: number, which: "known" | "new"): { x: number; y: number } {
  const plan = farePlan(fare);
  const nodes = which === "known" ? plan.known : plan.other!;
  const other = which === "known" ? plan.other! : plan.known;
  const shared = new Set(edgesOf(other).map((e) => e.id));
  // the part this route does not share with the other one
  const own = edgesOf(nodes).filter((e) => !shared.has(e.id));
  const len = own.reduce((n, e) => n + e.length, 0);
  let s = len / 2;
  for (let i = 0; i < own.length; i++) {
    const e = own[i]!;
    if (s <= e.length) {
      const at = nodes.indexOf(e.a) <= nodes.indexOf(e.b) ? s : e.length - s;
      return pointAt(e.pts, e.cum, at);
    }
    s -= e.length;
  }
  return pointAt(own[0]!.pts, own[0]!.cum, 0);
}
