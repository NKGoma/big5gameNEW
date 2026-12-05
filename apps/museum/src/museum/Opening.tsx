import { useEffect, useRef } from "react";
import { useMeasurement } from "../config/AppContext.tsx";
import { useMuseum } from "./MuseumContext.tsx";
import { Painting } from "./Painting.tsx";
import { Room } from "./Room.tsx";

export const OPENING_MS = 8500;

/**
 * Doors open and a few illustrated visitors stroll through. Their paths and timing are fixed:
 * identical for every museum, never reacting to any artwork or choice (guardrail 11).
 */
export function Opening({ onDone }: { onDone: () => void }) {
  const session = useMeasurement();
  const settings = useMuseum((s) => s.settings);
  const wall = useMuseum((s) => s.wall);
  const done = useRef(false);

  const finish = () => {
    if (done.current) return;
    done.current = true;
    onDone();
  };

  useEffect(() => {
    const t = window.setTimeout(finish, OPENING_MS);
    return () => window.clearTimeout(t);
    // run once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const skip = () => {
    if (done.current) return;
    session.logger.log("walkthrough_skip", {});
    finish();
  };

  return (
    <main className="opening" data-testid="opening">
      <Room
        settings={settings}
        doorOpen
        className="room--view"
        renderSlot={(i) => (
          <div className="slot is-view">
            {wall[i] && <Painting id={wall[i] as string} frame={settings.frames[i] ?? "thin-black"} />}
          </div>
        )}
        floorLayer={<Visitors />}
      />
      <div className="opening-bar">
        <button type="button" className="btn btn--tool" onClick={skip} data-testid="skip-opening">
          Skip
        </button>
      </div>
    </main>
  );
}

const VISITORS = [
  { color: "#5a6f8c", delay: 0.4, dur: 7.4, h: 1.0 },
  { color: "#9c5a46", delay: 1.3, dur: 6.8, h: 0.92 },
  { color: "#6b7d55", delay: 2.4, dur: 7.0, h: 1.04 },
  { color: "#7d5d86", delay: 3.2, dur: 6.2, h: 0.88 },
  { color: "#b08a3e", delay: 4.0, dur: 5.6, h: 0.97 },
];

function Visitors() {
  return (
    <div className="visitors" aria-hidden="true">
      {VISITORS.map((v, i) => (
        <div
          key={i}
          className="visitor"
          style={{ animationDelay: `${v.delay}s`, animationDuration: `${v.dur}s`, ["--h" as string]: v.h }}
        >
          <svg viewBox="0 0 40 100" className="visitor-body">
            <circle cx="20" cy="13" r="10" fill="#e9c9a8" />
            <path d="M8 34 Q20 24 32 34 L34 70 H6 Z" fill={v.color} />
            <rect x="10" y="68" width="8" height="30" rx="4" fill="#3b3430" className="leg leg--a" />
            <rect x="22" y="68" width="8" height="30" rx="4" fill="#3b3430" className="leg leg--b" />
          </svg>
        </div>
      ))}
    </div>
  );
}
