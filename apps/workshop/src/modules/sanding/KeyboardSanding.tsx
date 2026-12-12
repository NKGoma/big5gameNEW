import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ToolArt } from "../../art/ToolArt.tsx";
import { TOY } from "../../stations/layout.ts";
import type { StationStore } from "../../stations/store.ts";
import { STROKE_MIN, StrokeCounter } from "./strokes.ts";

/** Where the block starts over the toy, and its height on it (scene %). */
const START = { x: TOY.x + TOY.w / 2, y: TOY.y + TOY.h * 0.7 };

/**
 * The keyboard alternative to sanding with the mouse (PRD §13): the sanding block is held over
 * the toy; each Left or Right arrow moves it one stroke's length that way, so going back and
 * forth makes strokes exactly as a mouse pass does (the same StrokeCounter). Enter, Escape or
 * leaving the block puts it down where it is (it then rests beside the toy, like any tool used on
 * it). No text is shown; the label is for assistive technology only.
 */
export function KeyboardSanding({ store, onDone }: { store: StationStore; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const counter = useRef(new StrokeCounter(TOY));
  const [x, setX] = useState(START.x);
  const done = useRef(false);

  useEffect(() => {
    counter.current.feed(START);
    ref.current?.focus();
  }, []);

  const putDown = () => {
    if (done.current) return;
    done.current = true;
    store.getState().dropTool("sanding_block", { zone: "toy", x, y: START.y });
    onDone();
  };

  const move = (dir: -1 | 1) => {
    const next = Math.min(TOY.x + TOY.w - 1, Math.max(TOY.x + 1, x + dir * STROKE_MIN));
    setX(next);
    if (counter.current.feed({ x: next, y: START.y })) store.getState().sandStroke();
  };

  return (
    <div
      ref={ref}
      className="kb-sanding"
      tabIndex={0}
      role="application"
      aria-label="Sanding block on the toy. Left and right arrows: sand. Enter: let go."
      data-testid="kb-sanding"
      style={{ left: `${x}%`, top: `${START.y}%` } as CSSProperties}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          move(e.key === "ArrowLeft" ? -1 : 1);
        } else if (e.key === "Enter" || e.key === "Escape" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          putDown();
        }
      }}
      onBlur={putDown}
    >
      <ToolArt tool="sanding_block" />
    </div>
  );
}
