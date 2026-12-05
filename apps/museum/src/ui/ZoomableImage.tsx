import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useMeasurement } from "../config/AppContext.tsx";
import { MAX_ZOOM, MIN_ZOOM, clampZoom, type ZoomInput } from "../measurement/viewing.ts";

interface Props {
  artworkId: string;
  src: string;
  alt: string;
  width: number;
  height: number;
  className?: string;
  style?: CSSProperties;
  onLoad?: () => void;
  /** A broken image must never block the game. */
  onError?: () => void;
  /** Show the +/- buttons (always on, same controls in every mode). */
  controls?: boolean;
}

interface View {
  s: number;
  x: number;
  y: number;
}

const BUTTON_STEP = 1.5;
const PAN_SLOP_PX = 4;

/**
 * Artwork viewer with zoom 1×–4× (wheel, trackpad/touch pinch, +/− buttons) and drag-to-pan
 * when zoomed. The same component is used on rating screens and in the inspect view, so viewing
 * behavior is comparable across modes. It reports zoom/pan to the measurement layer and never
 * alters the artwork's pixels (no filters, no crop: object-fit: contain).
 */
export function ZoomableImage({ artworkId, src, alt, width, height, className, style, onLoad, onError, controls = true }: Props) {
  const session = useMeasurement();
  const boxRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ s: 1, x: 0, y: 0 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{
    kind: "none" | "pan" | "pinch";
    startDist: number;
    startScale: number;
    lastX: number;
    lastY: number;
    moved: number;
  }>({ kind: "none", startDist: 0, startScale: 1, lastX: 0, lastY: 0, moved: 0 });

  // Reset when the artwork changes (arrow navigation, next rating).
  useLayoutEffect(() => {
    setView({ s: 1, x: 0, y: 0 });
    pointers.current.clear();
    gesture.current.kind = "none";
  }, [artworkId]);

  const clampView = useCallback((v: View): View => {
    const box = boxRef.current;
    if (!box) return v;
    const w = box.clientWidth;
    const h = box.clientHeight;
    const s = clampZoom(v.s);
    return { s, x: Math.min(0, Math.max(w - w * s, v.x)), y: Math.min(0, Math.max(h - h * s, v.y)) };
  }, []);

  /** Zoom to `next` around point (px, py) in box coordinates, and report it. */
  const zoomAt = useCallback(
    (next: number, px: number, py: number, input: ZoomInput) => {
      const cur = viewRef.current;
      const s2 = clampZoom(next);
      if (s2 === cur.s) return;
      const k = s2 / cur.s;
      const v = clampView({ s: s2, x: px - (px - cur.x) * k, y: py - (py - cur.y) * k });
      viewRef.current = v;
      setView(v);
      session.viewing.zoom(artworkId, cur.s, v.s, input);
    },
    [artworkId, clampView, session],
  );

  // Wheel / trackpad pinch need a non-passive listener to preventDefault page zoom/scroll.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = box.getBoundingClientRect();
      const input: ZoomInput = e.ctrlKey ? "pinch" : "wheel";
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      zoomAt(viewRef.current.s * factor, e.clientX - r.left, e.clientY - r.top, input);
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    boxRef.current?.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (pointers.current.size === 2) {
      if (g.kind === "pan") session.viewing.endPan();
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      g.kind = "pinch";
      g.startDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      g.startScale = viewRef.current.s;
    } else if (pointers.current.size === 1) {
      g.kind = "none";
      g.lastX = e.clientX;
      g.lastY = e.clientY;
      g.moved = 0;
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const box = boxRef.current;
    if (!box) return;
    if (g.kind === "pinch" && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const r = box.getBoundingClientRect();
      zoomAt(g.startScale * (dist / g.startDist), (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, "pinch");
      return;
    }
    if (pointers.current.size !== 1 || viewRef.current.s <= MIN_ZOOM) return;
    const dx = e.clientX - g.lastX;
    const dy = e.clientY - g.lastY;
    g.lastX = e.clientX;
    g.lastY = e.clientY;
    g.moved += Math.abs(dx) + Math.abs(dy);
    if (g.kind === "none" && g.moved > PAN_SLOP_PX) {
      g.kind = "pan";
      session.viewing.startPan(artworkId);
    }
    if (g.kind === "pan") {
      const v = clampView({ ...viewRef.current, x: viewRef.current.x + dx, y: viewRef.current.y + dy });
      viewRef.current = v;
      setView(v);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (g.kind === "pan" && pointers.current.size === 0) session.viewing.endPan();
    if (pointers.current.size === 0) g.kind = "none";
    else if (g.kind === "pinch" && pointers.current.size === 1) {
      const [p] = [...pointers.current.values()] as [{ x: number; y: number }];
      g.kind = "none";
      g.lastX = p.x;
      g.lastY = p.y;
      g.moved = 0;
    }
  };

  const button = (dir: 1 | -1) => {
    const box = boxRef.current;
    const cx = (box?.clientWidth ?? 0) / 2;
    const cy = (box?.clientHeight ?? 0) / 2;
    zoomAt(dir > 0 ? viewRef.current.s * BUTTON_STEP : viewRef.current.s / BUTTON_STEP, cx, cy, "button");
  };

  return (
    <div
      ref={boxRef}
      className={`zoombox ${view.s > 1 ? "is-zoomed" : ""} ${className ?? ""}`}
      style={{ aspectRatio: `${width} / ${height}`, ...style }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      data-testid="zoombox"
      data-scale={view.s.toFixed(2)}
    >
      <div className="zoombox-layer" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})` }}>
        <img
          src={src}
          alt={alt}
          width={width}
          height={height}
          draggable={false}
          onLoad={onLoad}
          onError={onError}
          decoding="async"
        />
      </div>
      {controls && (
        <div className="zoom-controls">
          <button
            type="button"
            className="icon-btn"
            aria-label="Zoom out"
            onClick={() => button(-1)}
            disabled={view.s <= MIN_ZOOM}
          >
            −
          </button>
          <button type="button" className="icon-btn" aria-label="Zoom in" onClick={() => button(1)} disabled={view.s >= MAX_ZOOM}>
            +
          </button>
        </div>
      )}
    </div>
  );
}
