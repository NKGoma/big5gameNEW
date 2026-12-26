import { useEffect, useRef } from "react";
import { useStore } from "zustand";
import { BOUNDS } from "../city/geometry.ts";
import { DINER, FARES, FUEL_STATIONS, OFFICES, placeAt, pointAt } from "../city/plan.ts";
import { COPY } from "../copy.ts";
import { fareText } from "../data.ts";
import type { Game } from "../game.ts";
import type { Traffic } from "../moments/messages.ts";
import { basePicture, BASE_SCALE, PAD, officePin } from "./Minimap.tsx";

const W = 640;
const COLOR: Record<Traffic, string> = { clear: "#4a9a6c", slow: "#d9862e", second_lane: "#2f86e8" };

/**
 * The traffic map (v2 PRD §8.1): the whole city, the cab, the way to go and how the traffic is now. It
 * says nothing about a message that is still open; the streets change only when dispatch says so.
 */
export function TrafficMap({ game }: { game: Game }) {
  const { open, report } = useStore(game.moments.messages.map);
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = { w: BOUNDS.x1 - BOUNDS.x0 + 1800, h: BOUNDS.y1 - BOUNDS.y0 + 1500 };
  const height = Math.round((W * world.h) / world.w);
  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext("2d");
    if (!open || !c || !g) return;
    const base = basePicture();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = W * dpr;
    c.height = height * dpr;
    const k = c.width / world.w;
    const px = dpr / k;
    const draw = () => {
      g.setTransform(k, 0, 0, k, (900 - BOUNDS.x0) * k, (750 - BOUNDS.y0) * k);
      g.drawImage(base, BOUNDS.x0 - PAD, BOUNDS.y0 - PAD, base.width / BASE_SCALE, base.height / BASE_SCALE);
      g.lineCap = g.lineJoin = "round";
      for (const { path } of game.view.lines.filter((l) => l.main)) {
        for (const [color, width] of [
          ["#ffffff", 9],
          [COLOR[report?.traffic ?? "clear"], 5.5],
        ] as const) {
          g.strokeStyle = color;
          g.lineWidth = width * px;
          g.beginPath();
          for (let s = 0; s <= path.length; s += 80) {
            const p = pointAt(path.pts, path.cum, s);
            g.lineTo(p.x, p.y);
          }
          g.stroke();
        }
      }
      const dot = (x: number, y: number, r: number, fill: string) => {
        g.beginPath();
        g.arc(x, y, r * px, 0, Math.PI * 2);
        g.fillStyle = fill;
        g.fill();
        g.lineWidth = 2 * px;
        g.strokeStyle = "#ffffff";
        g.stroke();
      };
      const diner = placeAt(DINER);
      dot(diner.x, diner.y, 5, "#5b8fbe");
      for (const f of FUEL_STATIONS) dot(placeAt(f).x, placeAt(f).y, 4.5, "#d08a2e");
      g.font = `600 ${13 * px}px Fredoka, sans-serif`;
      g.textAlign = "center";
      // the way there first; a name that would cover another one is left out
      const { fare } = game.shift.store.getState();
      const taken: { x: number; y: number; half: number }[] = [];
      for (const f of [...FARES].sort((a, b) => Number(b.fare === fare) - Number(a.fare === fare))) {
        const p = placeAt(f.destination);
        dot(p.x, p.y, 3.4, "#6b6473");
        const { label } = fareText(f.fare).destination;
        const half = g.measureText(label).width / 2 + 4 * px;
        if (taken.some((o) => Math.abs(o.x - p.x) < o.half + half && Math.abs(o.y - p.y) < 18 * px)) continue;
        taken.push({ x: p.x, y: p.y, half });
        g.lineWidth = 4 * px;
        g.strokeStyle = "rgb(255 253 244 / 92%)";
        g.strokeText(label, p.x, p.y - 9 * px);
        g.fillStyle = "#3a3541";
        g.fillText(label, p.x, p.y - 9 * px);
      }
      for (const o of OFFICES) {
        const p = placeAt(o);
        const near = taken.some(
          (t) => Math.abs(t.x - p.x) < t.half + 42 * px && Math.abs(t.y - 9 * px - p.y - 17 * px) < 16 * px,
        );
        officePin(g, p, px, !near);
      }
      if (game.view.target) dot(game.view.target.x, game.view.target.y, 7.5, "#20a98c");
      dot(game.world.car.x, game.world.car.y, 7, "#3a3541");
    };
    draw();
    const id = setInterval(draw, 100);
    return () => clearInterval(id);
  }, [open, report, game, height, world.w]);
  if (!open) return null;
  return (
    <section
      className="traffic-map"
      data-testid="traffic-map"
      data-traffic={report?.traffic ?? "clear"}
      aria-label={COPY.map.title}
    >
      <header>
        <b>{COPY.map.title}</b>
        <span className="traffic-key">
          <i style={{ background: COLOR[report?.traffic ?? "clear"] }} aria-hidden="true" />
          {COPY.map.traffic[report?.traffic ?? "clear"]}
        </span>
        <button
          type="button"
          onClick={(e) => {
            game.moments.messages.toggle("click");
            if (e.detail > 0) e.currentTarget.blur();
          }}
        >
          <kbd>M</kbd> {COPY.map.close}
        </button>
      </header>
      <canvas ref={canvas} style={{ width: "100%", aspectRatio: `${W} / ${height}` }} aria-hidden="true" />
    </section>
  );
}
