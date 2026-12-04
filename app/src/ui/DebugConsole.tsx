import type { AnyGameEvent } from "@tiny-museum/schema";
import { useEffect, useState } from "react";
import type { MeasurementSession } from "../measurement/session.ts";

/** On-screen event console (?debug=1, development builds or VITE_ALLOW_DEBUG=true). */
export function DebugConsole({ session }: { session: MeasurementSession }) {
  const [events, setEvents] = useState<readonly AnyGameEvent[]>(() => session.logger.events().slice());
  const [open, setOpen] = useState(true);
  const [active, setActive] = useState(true);

  useEffect(() => session.logger.subscribe(() => setEvents(session.logger.events().slice())), [session]);
  useEffect(() => {
    const id = window.setInterval(() => setActive(session.activity.isActive()), 500);
    return () => window.clearInterval(id);
  }, [session]);

  return (
    <aside className={`debug ${open ? "is-open" : ""}`} aria-label="Debug event console" data-testid="debug-console">
      <button type="button" className="debug-toggle" onClick={() => setOpen(!open)}>
        events {events.length} · {active ? "active" : "idle"} · {session.mode}
      </button>
      {open && (
        <ol className="debug-list" reversed>
          {events
            .slice(-60)
            .reverse()
            .map((e) => (
              <li key={e.seq}>
                <code>
                  #{e.seq} {(e.t / 1000).toFixed(1)}s <b>{e.type}</b> {JSON.stringify(e.payload).slice(0, 140)}
                </code>
              </li>
            ))}
        </ol>
      )}
    </aside>
  );
}

/** Shift+L saves the session's events as NDJSON (offered when logEndpoint is empty). */
export function downloadNdjson(session: MeasurementSession): void {
  const blob = new Blob([session.ndjson()], { type: "application/x-ndjson" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `tiny-museum_${session.config.studyId}_${session.sessionId}.ndjson`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
