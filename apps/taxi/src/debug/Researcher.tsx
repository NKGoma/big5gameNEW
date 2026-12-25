import { DebugConsole } from "@little-worlds/ui-kit";
import type { AnyGameEvent } from "@little-worlds/schema";
import { useEffect, useState } from "react";
import type { TaxiSession } from "../measurement/session.ts";
import { codeOf, show, summarize, type Coded } from "./codes.ts";

/** PRD §6, `debug=1` only and not in participant builds: the coded choices as they happen, and at the end a summary. */
export default function Researcher({ session, summary }: { session: TaxiSession; summary: boolean }) {
  const [events, setEvents] = useState<readonly AnyGameEvent[]>(() => session.logger.events().slice());
  useEffect(() => session.logger.subscribe(() => setEvents(session.logger.events().slice())), [session]);
  if (summary) return <ResearcherSummary events={events} />;
  const coded = events
    .map(codeOf)
    .filter((c): c is Coded => c !== null)
    .slice(-12);
  return (
    <>
      <DebugConsole session={session} startOpen={false} />
      <aside className="codes" aria-label="Researcher view: coded choices" data-testid="codes">
        <ol>
          {coded.map((c) => (
            <li key={c.seq} data-code={c.code}>
              {c.where}: {c.what} → {c.facet} {c.code ?? "not coded"}
            </li>
          ))}
        </ol>
      </aside>
    </>
  );
}

export function ResearcherSummary({ events }: { events: readonly AnyGameEvent[] }) {
  const s = summarize(events);
  const r = s.radio;
  return (
    <section className="researcher" aria-label="Researcher summary" data-testid="researcher-summary">
      <h2>Researcher summary</h2>
      <p>
        Only in debug mode; participants never see this. It shows what the game logged and how it is coded (1 = the more open
        option). It is not a validated score.
      </p>
      <div className="researcher-grid">
        <table>
          <caption>Facets</caption>
          <thead>
            <tr>
              <th scope="col">Facet</th>
              <th scope="col">Choices seen</th>
              <th scope="col">Coded</th>
              <th scope="col">Mean code</th>
            </tr>
          </thead>
          <tbody>
            {s.facets.map((f) => (
              <tr key={f.facet} data-testid={`facet-${f.facet}`} data-mean={f.mean ?? ""} data-seen={f.seen}>
                <th scope="row">
                  {f.facet === "Adv" ? "Adventurousness" : f.facet === "Imagination" ? "Imagination (side)" : f.facet}
                </th>
                <td>{f.seen}</td>
                <td>{f.coded}</td>
                <td>{show.mean(f.mean)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table>
          <caption>Radio (Artistic, continuous)</caption>
          <tbody>
            {(
              [
                ["Jazz, classical and folk, share of music time", show.percent(r.complex), "complex", r.complex],
                ["Rock, share of music time", show.percent(r.rock), "rock", r.rock],
                ["Talk, share of radio time", show.percent(r.talk), "talk", r.talk],
                ["Music heard", `${r.musicSeconds} s`],
                ["Stations heard", r.stations],
                ["Station changes", r.changes],
                ["Start station", r.start ?? "–"],
              ] as [string, string | number, string?, (number | null)?][]
            ).map(([label, value, id, raw]) => (
              <tr key={label} data-testid={id && `radio-${id}`} data-share={id && (raw ?? "")}>
                <th scope="row">{label}</th>
                <td>{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table>
          <caption>Covariates</caption>
          <tbody>
            {s.covariates.map(([label, value]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table>
          <caption>Every choice</caption>
          <tbody>
            {s.choices.map((c) => (
              <tr key={c.seq} data-testid="coded-choice" data-code={c.code}>
                <th scope="row">{c.where}</th>
                <td>{c.what}</td>
                <td>
                  {c.facet} {c.code ?? "–"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
