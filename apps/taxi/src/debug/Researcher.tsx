import { DebugConsole } from "@little-worlds/ui-kit";
import type { AnyGameEvent } from "@little-worlds/schema";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { TaxiSession } from "../measurement/session.ts";
import { FACETS, TRAITS, codeAll, delegation, show, summarize, traitOf } from "./codes.ts";

/** v2 PRD §11, `debug=1` only and not in participant builds: the coded choices as they happen, and at the end a summary. */
export default function Researcher({ session, summary }: { session: TaxiSession; summary: boolean }) {
  const [events, setEvents] = useState<readonly AnyGameEvent[]>(() => session.logger.events().slice());
  useEffect(() => session.logger.subscribe(() => setEvents(session.logger.events().slice())), [session]);
  const coded = useMemo(() => codeAll(events).slice(-14), [events]);
  if (summary) return <ResearcherSummary events={events} windowMs={session.config.messageWindowMs / session.config.timeScale} />;
  return (
    <>
      <DebugConsole session={session} startOpen={false} />
      <aside className="codes" aria-label="Researcher view: coded choices" data-testid="codes">
        <ol>
          {coded.map((c, i) => (
            <li key={`${c.seq}-${i}`} data-code={c.code}>
              {c.where}: {c.what} → {traitOf(c.facet)} {c.facet} {c.code ?? "not coded"}
            </li>
          ))}
        </ol>
      </aside>
    </>
  );
}

type Row = { label: ReactNode; cells: ReactNode[]; id?: string; data?: Record<string, string | number> };
function Table({ caption, head, rows }: { caption: string; head?: string[]; rows: Row[] }) {
  return (
    <table>
      <caption>{caption}</caption>
      {head && (
        <thead>
          <tr>
            {head.map((h) => (
              <th scope="col" key={h}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
      )}
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} data-testid={r.id} {...r.data}>
            <th scope="row">{r.label}</th>
            {r.cells.map((c, k) => (
              <td key={k}>{c}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ResearcherSummary({ events, windowMs }: { events: readonly AnyGameEvent[]; windowMs: number }) {
  const s = useMemo(() => summarize(events, windowMs), [events, windowMs]);
  const r = s.radio;
  const d = useMemo(() => delegation(events), [events]);
  const yes = (x: boolean | null) => (x === null ? "–" : x ? "yes" : "no");
  const signed = (x: number | null) => (x === null ? "–" : `${x > 0 ? "+" : ""}${x.toFixed(2)}`);
  const facets = (trait: string): Row[] =>
    s.facets
      .filter((f) => FACETS[f.id].trait === trait)
      .map((f) => ({
        label: FACETS[f.id].name,
        cells: [f.seen, f.coded, show.mean(f.mean)],
        id: `facet-${f.id}`,
        data: { "data-mean": f.mean ?? "", "data-seen": f.seen },
      }));
  const head = ["Facet", "Opportunities seen", "Coded", "Mean code"];
  const value = (label: string, shown: ReactNode, id: string, raw: number | null): Row => ({
    label,
    cells: [shown],
    id,
    data: { "data-share": raw ?? "" },
  });
  return (
    <section className="researcher" aria-label="Researcher summary" data-testid="researcher-summary">
      <h2>Researcher summary</h2>
      <p>
        Only in debug mode; participants never see this. It shows what the game logged and how it is coded (1 = the option coded
        as more of the trait). These are raw indicators, not validated scores.
      </p>
      <div className="researcher-grid">
        <div>
          <Table caption={TRAITS.O} head={head} rows={facets("O")} />
          <Table
            caption="Radio (Artistic interests, continuous)"
            rows={[
              value("Jazz, classical and folk, share of music time", show.percent(r.complex), "radio-complex", r.complex),
              value("Rock, share of music time", show.percent(r.rock), "radio-rock", r.rock),
              value("Talk, share of radio time", show.percent(r.talk), "radio-talk", r.talk),
              { label: "Music heard", cells: [`${r.musicSeconds} s`] },
              { label: "Stations heard", cells: [r.stations] },
              { label: "Station changes", cells: [r.changes] },
              { label: "Start station", cells: [r.start ?? "–"] },
            ]}
          />
        </div>
        <Table caption={TRAITS.C} head={head} rows={facets("C")} />
        <div>
          <Table caption={TRAITS.E} head={head} rows={facets("E")} />
          <Table
            caption="Drivers' channel (continuous)"
            rows={[
              value("Share of the time in the cab with it on", show.percent(s.channelShare), "channel-share", s.channelShare),
            ]}
          />
        </div>
        <div>
          <Table caption={TRAITS.A} head={head} rows={facets("A")} />
          <Table
            caption="Tip pool"
            rows={[value("SVO angle", s.svoAngle === null ? "–" : `${s.svoAngle.toFixed(1)}°`, "svo-angle", s.svoAngle)]}
          />
        </div>
        <div>
          <Table
            caption={`${TRAITS.N}: traffic map openings, 20 s before and after each message`}
            head={["Message", "Before", "After"]}
            rows={[
              ...s.windows.map((w) => ({
                label: `Fare ${w.fare}, ${w.valence === "threat" ? "threatening" : "hopeful"}`,
                cells: [w.before, w.after],
                id: "message-window",
              })),
              value("After minus before, threatening minus hopeful", signed(s.checking), "map-checking", s.checking),
            ]}
          />
          <Table
            caption="Setbacks"
            head={["Setback", "Keys per second", "Recovery"]}
            rows={s.setbacks.map((x) => ({
              label: x.type === "jam" ? "Traffic jam" : "Flat tire",
              cells: [x.perSecond.toFixed(2), x.recoveryMs === null ? "–" : `${(x.recoveryMs / 1000).toFixed(1)} s`],
              id: `setback-${x.type}`,
            }))}
          />
        </div>
        <Table
          caption="Exploratory: driving on busy and calm fares (mean per fare, without fare 1)"
          head={["Measure", "Busy", "Calm", "Difference"]}
          rows={s.driving.map((d) => ({
            label: d.what,
            cells: [show.mean(d.busy), show.mean(d.calm), d.busy === null || d.calm === null ? "–" : signed(d.busy - d.calm)],
            id: "driving",
          }))}
        />
        <div data-testid="delegation">
          <Table
            caption="Robin (delegation: separate from the five traits, in none of their scores)"
            rows={[
              { label: "Script", cells: [d.script ?? "–"] },
              ...Object.entries(d.settings ?? {}).map(([k, v]) => ({ label: `Set: ${k}`, cells: [v.replaceAll("_", " ")] })),
              { label: "Settings changed in break 3", cells: [d.changed] },
              value("Questions", d.questions, "robin-questions", d.questions),
              value("Go ahead", d.answers.go, "robin-go-n", d.answers.go),
              value("Show me first", d.answers.draft, "robin-draft-n", d.answers.draft),
              value("I'll do it", d.answers.self, "robin-self-n", d.answers.self),
              value("No answer", d.answers.none, "robin-none-n", d.answers.none),
              value("Drafts turned down", d.rejected, "robin-rejected", d.rejected),
              value("Done notices", d.done, "robin-done", d.done),
              value("Done notices undone", d.undone, "robin-undone", d.undone),
              value("Details opened", d.details, "robin-details-n", d.details),
              ...d.mistakes.map((m) => ({ label: `Caught: ${m.id.replace("_", " ")}`, cells: [`${yes(m.caught)} (${m.how})`] })),
              value("Kept for the last fare", yes(d.keep), "robin-kept", d.keep === null ? null : Number(d.keep)),
              value("Would keep it for 20 tokens", yes(d.at20), "robin-at20", d.at20 === null ? null : Number(d.at20)),
            ]}
          />
        </div>
        <Table caption="Covariates" rows={s.covariates.map(([label, v]) => ({ label, cells: [v] }))} />
        <Table
          caption="Every choice"
          rows={s.choices.map((c) => ({
            label: c.where,
            cells: [c.what, `${traitOf(c.facet)} ${c.facet} ${c.code ?? "–"}`],
            id: "coded-choice",
            data: { "data-code": c.code ?? "", "data-trait": traitOf(c.facet) },
          }))}
        />
      </div>
    </section>
  );
}
