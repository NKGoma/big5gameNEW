import { useEffect, useRef, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { useStore } from "zustand";
import { playCue } from "../../ui/audio.ts";
import type { Route, TrainSetStore } from "./store.ts";

/**
 * The miniature railway on its side table (workshop PRD §7.4): drive the train, switch tracks,
 * toot the horn. Genuinely playful, with no goal, no score and no end. The same for everyone.
 *
 * Two routes share the left of the layout: the big loop, and the branch that turns early through
 * the little station. The points change at once; the train takes the new way from its next lap.
 */
export const ROUTES: Record<Route, string> = {
  loop: "M200 330 H600 A100 100 0 0 0 600 130 H200 A100 100 0 0 0 200 330",
  branch: "M200 330 H380 A100 100 0 0 0 380 130 H200 A100 100 0 0 0 200 330",
};
/** Train speed along the track (layout px per second); slower with reduced motion. */
const SPEED = 170;
const SPEED_REDUCED = 80;
/** Distance between the engine and each wagon along the track. */
const CAR_GAP = 46;

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export function TrainSetView({ store, onExit }: { store: TrainSetStore; onExit: () => void }) {
  const running = useStore(store, (s) => s.running);
  const route = useStore(store, (s) => s.route);
  const toots = useStore(store, (s) => s.toots);
  const ref = useRef<HTMLElement>(null);
  const paths = useRef<Record<Route, SVGPathElement | null>>({ loop: null, branch: null });
  const cars = useRef<(SVGGElement | null)[]>([]);
  // animation state lives outside React: the train moves every frame
  const motion = useRef({ d: 0, lapRoute: "loop" as Route });
  const live = useRef({ running, route });
  live.current = { running, route };

  useEffect(() => {
    ref.current?.focus();
  }, []);

  // Drawing only (no logging): move the engine and wagons along the current lap's route.
  useEffect(() => {
    const speed = prefersReducedMotion() ? SPEED_REDUCED : SPEED;
    let raf = 0;
    let last: number | null = null;
    const place = () => {
      const path = paths.current[motion.current.lapRoute];
      if (!path || typeof path.getTotalLength !== "function") return;
      const len = path.getTotalLength();
      cars.current.forEach((g, i) => {
        if (!g) return;
        const at = (((motion.current.d - i * CAR_GAP) % len) + len) % len;
        const p = path.getPointAtLength(at);
        const q = path.getPointAtLength((at + 1) % len);
        const angle = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
        g.setAttribute("transform", `translate(${p.x} ${p.y}) rotate(${angle})`);
      });
    };
    const frame = (now: number) => {
      const dt = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
      last = now;
      if (live.current.running) {
        const path = paths.current[motion.current.lapRoute];
        const len = path && typeof path.getTotalLength === "function" ? path.getTotalLength() : 0;
        motion.current.d += speed * dt;
        if (len > 0 && motion.current.d >= len) {
          // a lap is done: the next one follows the points as they are set now
          motion.current.d -= len;
          motion.current.lapRoute = live.current.route;
        }
      }
      place();
      raf = requestAnimationFrame(frame);
    };
    if (typeof requestAnimationFrame === "function") raf = requestAnimationFrame(frame);
    else place();
    return () => {
      if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section
      ref={ref}
      className="trainset"
      role="dialog"
      aria-modal="true"
      aria-label="Train set"
      tabIndex={-1}
      data-testid="trainset"
      data-running={running}
      data-route={route}
    >
      <div className="trainset-bar">
        <button
          type="button"
          className="btn"
          data-testid="trainset-exit"
          onClick={() => {
            // re-render now, so the station is no longer inert when onExit moves the focus back
            flushSync(() => store.getState().exit());
            onExit();
          }}
        >
          Back to the bench
        </button>
      </div>
      <div className="trainset-table">
        <svg
          className="trainset-layout"
          viewBox="0 0 800 420"
          role="img"
          aria-label="A little railway with a station and a tunnel"
        >
          <rect x="20" y="20" width="760" height="380" rx="26" fill="#7fae6a" />
          <rect x="20" y="20" width="760" height="380" rx="26" fill="none" stroke="#5f8b4d" strokeWidth="6" />
          {/* trees and a pond */}
          <ellipse cx="560" cy="232" rx="58" ry="34" fill="#7fb6d3" />
          {[
            [70, 70],
            [730, 80],
            [740, 360],
            [120, 380],
            [470, 60],
          ].map(([x, y]) => (
            <g key={`${x}-${y}`}>
              <circle cx={x} cy={y! - 8} r="18" fill="#3f7a4f" />
              <rect x={x! - 3} y={y! + 6} width="6" height="12" fill="#7a5436" />
            </g>
          ))}
          {/* the track: both routes, sleepers then rails */}
          {(["loop", "branch"] as const).map((r) => (
            <g key={r} className={`track track--${r} ${route === r ? "is-set" : ""}`}>
              <path d={ROUTES[r]} fill="none" stroke="#8b6a4a" strokeWidth="18" strokeDasharray="4 8" />
              <path d={ROUTES[r]} fill="none" stroke="#6b6f75" strokeWidth="10" />
              <path d={ROUTES[r]} fill="none" stroke="#7fae6a" strokeWidth="5" />
              <path
                ref={(el) => {
                  paths.current[r] = el;
                }}
                d={ROUTES[r]}
                fill="none"
                stroke="none"
              />
            </g>
          ))}
          {/* the little station on the branch */}
          <rect x="488" y="196" width="22" height="70" rx="3" fill="#c9b08a" />
          <path d="M494 190h40v-28l-20-14-20 14z" fill="#c2452d" />
          <rect x="510" y="162" width="24" height="28" fill="#efe3c4" />
          {/* the points and their lamp */}
          <g className="points" transform="translate(380 360)">
            <rect x="-4" y="0" width="8" height="26" fill="#4b4a52" />
            <circle cx="0" cy="-4" r="9" fill={route === "branch" ? "#e5b23a" : "#3f7a4f"} />
          </g>
          {/* the train: engine and two wagons */}
          <g
            ref={(el) => {
              cars.current[0] = el;
            }}
            transform="translate(200 330)"
          >
            <rect x="-20" y="-11" width="40" height="22" rx="5" fill="#b23b2e" />
            <rect x="-20" y="-11" width="14" height="22" rx="3" fill="#2b2a28" />
            <circle cx="14" cy="0" r="5" fill="#2b2a28" />
            <g key={toots} className={toots > 0 ? "toot" : "toot is-idle"}>
              <circle cx="22" cy="-22" r="8" fill="#fff" opacity="0.9" />
              <circle cx="32" cy="-30" r="6" fill="#fff" opacity="0.8" />
            </g>
          </g>
          {["#355f9e", "#e5b23a"].map((c, i) => (
            <g
              key={c}
              ref={(el) => {
                cars.current[i + 1] = el;
              }}
              transform={`translate(${200 - (i + 1) * CAR_GAP} 330)`}
            >
              <rect x="-18" y="-10" width="36" height="20" rx="4" fill={c} />
            </g>
          ))}
          {/* the tunnel over the left bend: the train goes through it */}
          <path d="M60 180 C 60 120, 150 120, 150 160 L150 300 C150 340, 60 340, 60 280 Z" fill="#8a6a45" />
          <path d="M60 180 C 60 120, 150 120, 150 160 L150 300 C150 340, 60 340, 60 280 Z" fill="#6f8f5a" opacity="0.55" />
          {[143, 317].map((y) => (
            <path key={y} d={`M150 ${y - 16} a16 16 0 0 1 0 32 z`} fill="#3a2e24" />
          ))}
        </svg>
        <div className="trainset-controls" role="group" aria-label="Train">
          <button
            type="button"
            className="btn btn--large trainset-control"
            aria-pressed={running}
            data-testid="trainset-drive"
            onClick={() => {
              if (!running) playCue({ kind: "chuff" });
              store.getState().act(running ? "stop" : "go");
            }}
          >
            {running ? "Stop" : "Go"}
          </button>
          <button
            type="button"
            className="btn btn--large trainset-control"
            aria-pressed={route === "branch"}
            data-testid="trainset-switch"
            onClick={() => store.getState().act("switch")}
          >
            Switch track
          </button>
          <button
            type="button"
            className="btn btn--large trainset-control"
            data-testid="trainset-horn"
            onClick={() => {
              playCue({ kind: "horn" });
              store.getState().act("horn");
            }}
          >
            Horn
          </button>
        </div>
      </div>
    </section>
  );
}

/** A small train for the button that opens the train set. */
export function TrainIcon({ style }: { style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 40 24" width="28" height="17" aria-hidden="true" style={style}>
      <rect x="2" y="6" width="22" height="12" rx="3" fill="#b23b2e" />
      <rect x="2" y="2" width="9" height="16" rx="2" fill="#2b2a28" />
      <rect x="26" y="9" width="12" height="9" rx="2" fill="#355f9e" />
      <circle cx="8" cy="20" r="3" fill="#2b2a28" />
      <circle cx="19" cy="20" r="3" fill="#2b2a28" />
      <circle cx="32" cy="20" r="3" fill="#2b2a28" />
    </svg>
  );
}
