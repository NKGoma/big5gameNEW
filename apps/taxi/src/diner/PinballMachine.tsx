import { mulberry32 } from "@little-worlds/measurement";
import { useEffect, useRef } from "react";
import { COPY } from "../copy.ts";
import { BALL_R, BUMPERS, SLOPE_LINES, TABLE, flipper, newPinball, stepPinball } from "./pinball.ts";

/** The machine itself: arrow keys or the two buttons move the flippers. */
export function PinballMachine({ seed, onBump }: { seed: number; onBump: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const keys = useRef({ left: false, right: false });
  const bump = useRef(onBump);
  bump.current = onBump;
  useEffect(() => {
    const g = canvas.current?.getContext?.("2d");
    const el = canvas.current;
    if (!g || !el) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = TABLE.w * dpr;
    el.height = TABLE.h * dpr;
    const rnd = mulberry32(seed);
    const p = newPinball(rnd);
    let last = performance.now();
    let raf = 0;
    const line = (x0: number, y0: number, x1: number, y1: number, width: number, color: string) => {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    };
    const disc = (x: number, y: number, r: number, color: string) => {
      g.fillStyle = color;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    };
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (el.closest("[data-paused=true]")) return;
      if (stepPinball(p, keys.current, dt, rnd)) bump.current();
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = "#2c3f63";
      g.fillRect(0, 0, TABLE.w, TABLE.h);
      disc(150, 150, 118, "#33496f");
      disc(150, 150, 84, "#3b547e");
      for (const s of SLOPE_LINES) line(s[0], s[1], s[2], s[3], 8, "#e9d9b2");
      BUMPERS.forEach((b, i) => {
        const lit = p.hit[i]! < 0.14;
        disc(b.x, b.y, b.r + (lit ? 3 : 0), "#fffaf0");
        disc(b.x, b.y, b.r - 5, lit ? "#f6c544" : "#d9604c");
      });
      for (const side of ["left", "right"] as const) line(...flipper(p, side), 11, "#f6c544");
      if (p.away <= 0) {
        disc(p.x, p.y, BALL_R, "#e8edf2");
        disc(p.x - 2, p.y - 2, 2.2, "#ffffff");
      }
    };
    raf = requestAnimationFrame(draw);
    const key = (on: boolean) => (e: KeyboardEvent) => {
      const side = e.code === "ArrowLeft" ? "left" : e.code === "ArrowRight" ? "right" : null;
      if (!side) return;
      e.preventDefault();
      keys.current[side] = on;
    };
    const down = key(true);
    const up = key(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [seed]);
  const hold = (side: "left" | "right") => ({
    onPointerDown: () => (keys.current[side] = true),
    onPointerUp: () => (keys.current[side] = false),
    onPointerLeave: () => (keys.current[side] = false),
  });
  return (
    <div className="pinball" data-testid="pinball">
      <canvas ref={canvas} style={{ width: TABLE.w, height: TABLE.h }} role="img" aria-label={COPY.pinball} />
      <div className="pinball-keys">
        <button type="button" className="btn btn--quiet" aria-label={COPY.flipLeft} {...hold("left")}>
          ←
        </button>
        <button type="button" className="btn btn--quiet" aria-label={COPY.flipRight} {...hold("right")}>
          →
        </button>
      </div>
    </div>
  );
}
