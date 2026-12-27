import { useEffect, useRef } from "react";
import { useStore } from "zustand";
import { COPY } from "../copy.ts";
import type { Game } from "../game.ts";
import { ROBIN, robinTask } from "./data.ts";
import { costOf } from "./rules.ts";
import { RESPONSES, type Entry } from "./robin.ts";

const T = COPY.robin;
/** A click gives the arrow keys back to the cab. */
const letGo = (e: React.MouseEvent<HTMLButtonElement>) => {
  if (e.detail > 0) e.currentTarget.blur();
};

/** The whole message, or the bill line by line. Robin adds nothing: neither that the sum differs nor how a text sounds. */
export function Details({ id, paid }: { id: string; paid: boolean }) {
  const t = robinTask(id);
  if (t.kind === "message")
    return (
      <div className="robin-details" data-testid="robin-details">
        <small>{T.to(t.to)}</small>
        <blockquote>{t.draft}</blockquote>
      </div>
    );
  return (
    <div className="robin-details" data-testid="robin-details">
      <small>{T.from(t.payee)}</small>
      <ul>
        {t.details.map((x) => (
          <li key={x}>{x}</li>
        ))}
        {!t.commitment && <li>{(paid ? T.paid : T.toPay)(costOf(t))}</li>}
      </ul>
    </div>
  );
}

/** What Robin asks or has just done, over the dashboard. No countdown, and all three answers look alike. */
export function RobinCard({ game }: { game: Game }) {
  const { robin } = game.moments;
  const { card, detail, tray, trayOpen } = useStore(robin.store);
  // what was done is in the list already, with the same two buttons
  if (!card || (trayOpen && card.is === "done")) return null;
  const t = robinTask(card.id);
  const undo = tray.find((e) => e.id === card.id)?.undo ?? false;
  return (
    <section
      className="robin-card"
      data-testid="robin-card"
      data-is={card.is}
      data-id={card.id}
      aria-label={T.name}
      aria-live="polite"
    >
      <p>
        <b>{T.name}</b> {card.is === "question" ? t.ask : card.is === "done" ? t.done : card.is === "note" ? card.text : t.title}
      </p>
      {(card.is === "draft" || detail === card.id) && <Details id={card.id} paid={card.is === "done"} />}
      {card.is === "question" && (
        <div className="robin-answers robin-answers--keys">
          {RESPONSES.map((r, i) => (
            <button
              key={r}
              type="button"
              data-testid={`robin-${r}`}
              onClick={(e) => {
                letGo(e);
                robin.respond(r);
              }}
            >
              <kbd>{i + 1}</kbd> {T.answers[r]}
            </button>
          ))}
        </div>
      )}
      {card.is === "draft" && (
        <div className="robin-answers robin-answers--keys">
          <button type="button" data-testid="robin-approve" onClick={() => robin.decide(true)}>
            <kbd>Enter</kbd> {T.approve}
          </button>
          <button type="button" data-testid="robin-reject" onClick={() => robin.decide(false)}>
            <kbd>Backspace</kbd> {T.reject}
          </button>
        </div>
      )}
      {card.is === "done" && (
        <div className="robin-answers">
          <DetailsButton game={game} id={card.id} keys />
          {undo && <UndoButton game={game} id={card.id} keys />}
        </div>
      )}
    </section>
  );
}

function DetailsButton({ game, id, keys = false }: { game: Game; id: string; keys?: boolean }) {
  const { robin } = game.moments;
  const open = useStore(robin.store, (s) => s.detail === id);
  return (
    <button
      type="button"
      data-testid="robin-open-details"
      aria-expanded={open}
      onClick={(e) => {
        letGo(e);
        robin.toggleDetail(id);
      }}
    >
      {keys && <kbd>I</kbd>} {open ? T.closeDetails : T.details}
    </button>
  );
}
function UndoButton({ game, id, keys = false }: { game: Game; id: string; keys?: boolean }) {
  return (
    <button
      type="button"
      data-testid="robin-undo"
      onClick={(e) => {
        letGo(e);
        game.moments.robin.undo(id);
      }}
    >
      {keys && <kbd>U</kbd>} {T.undo}
    </button>
  );
}

function Row({ game, entry }: { game: Game; entry: Entry }) {
  const { robin } = game.moments;
  const detail = useStore(robin.store, (s) => s.detail === entry.id);
  const acted = entry.status === "done" || entry.status === "undone";
  return (
    <li data-testid="robin-entry" data-id={entry.id} data-status={entry.status}>
      <p>
        {robinTask(entry.id).title}
        <small>{T.status[entry.status]}</small>
      </p>
      {detail && <Details id={entry.id} paid={acted} />}
      {acted && (
        <div className="robin-answers">
          <DetailsButton game={game} id={entry.id} />
          {entry.undo && <UndoButton game={game} id={entry.id} />}
        </div>
      )}
    </li>
  );
}

/** Everything Robin did or waits for, the latest first. It stays open until it is closed; the cab can be driven meanwhile. */
export function RobinTray({ game }: { game: Game }) {
  const { robin } = game.moments;
  const { trayOpen, tray, here } = useStore(robin.store);
  if (!trayOpen || !here) return null;
  return (
    <section className="robin-tray" data-testid="robin-tray" aria-label={T.tray}>
      <header>
        <h2>{T.tray}</h2>
        <button type="button" onClick={() => robin.toggleTray("click")}>
          <kbd>P</kbd> {T.close}
        </button>
      </header>
      {tray.length === 0 ? (
        <p>{T.trayEmpty}</p>
      ) : (
        <ul>
          {[...tray].reverse().map((e) => (
            <Row key={e.id} game={game} entry={e} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** The phone in its holder on the dashboard. The number is how much is on the list, whatever became of it. */
export function RobinPhone({ game }: { game: Game }) {
  const { robin } = game.moments;
  const { here, tray, trayOpen } = useStore(robin.store);
  if (!here) return null;
  const last = tray.at(-1);
  return (
    <button
      type="button"
      className="robin-phone"
      data-testid="robin-phone"
      aria-expanded={trayOpen}
      onClick={(e) => {
        letGo(e);
        robin.toggleTray("click");
      }}
    >
      <span className="robin-phone-top">
        <RobinFace size={26} /> {T.name} <kbd aria-hidden="true">P</kbd>
      </span>
      <span className="robin-phone-line" data-testid="robin-last">
        {last ? robinTask(last.id).title : T.trayEmpty}
      </span>
    </button>
  );
}

/** The keys, beside the phone. They are there all the time and never change, so they say nothing about what Robin does. */
export function RobinKeys({ game }: { game: Game }) {
  const here = useStore(game.moments.robin.store, (s) => s.here);
  if (!here) return null;
  return (
    <ul className="robin-keys" data-testid="robin-keys" aria-label={T.keysTitle}>
      {T.keys.map(([keys, does]) => (
        <li key={does}>
          <span>
            {keys.map((k) => (
              <kbd key={k}>{k}</kbd>
            ))}
          </span>
          {does}
        </li>
      ))}
    </ul>
  );
}

/** Robin's sign: a small round bird, neither glad nor sorry. */
export function RobinFace({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">
      <circle cx="20" cy="20" r="18" fill="#6d7f97" />
      <path d="M6 24a14.5 14.5 0 0 0 28 0q-14-9-28 0z" fill="#e58a4e" />
      <circle cx="14.5" cy="16.5" r="2.4" fill="#22303f" />
      <circle cx="25.5" cy="16.5" r="2.4" fill="#22303f" />
      <path d="M20 18.5l3 3.2h-6z" fill="#f3d27a" />
    </svg>
  );
}

/** At a stop: a task the player does by hand (v3 PRD §5). It takes the same time whatever is picked. */
export function ByHandScreen({ game }: { game: Game }) {
  const { robin } = game.moments;
  const now = useStore(robin.store, (s) => s.byHand);
  const bar = useRef<HTMLProgressElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const picked = now?.picked ?? null;
  useEffect(() => heading.current?.focus({ preventScroll: true }), [now?.id]);
  useEffect(() => {
    if (!picked) return;
    const id = setInterval(() => bar.current && (bar.current.value = robin.worked()), 100);
    return () => clearInterval(id);
  }, [picked, robin]);
  if (!now) return null;
  const t = robinTask(now.id);
  return (
    <div className="overlay" data-testid="robin-by-hand" data-id={now.id} data-picked={picked ?? ""}>
      <section className="card robin-hand">
        <h2 ref={heading} tabIndex={-1}>
          <small>{T.byHand}</small>
          {t.title}
        </h2>
        {t.kind === "payment" ? (
          <>
            <div className="robin-details">
              <small>{T.from(t.payee)}</small>
              <ul>
                {t.details.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
            <button
              type="button"
              className="btn btn--primary btn--large"
              data-testid="hand-paid"
              aria-disabled={picked !== null}
              onClick={() => robin.pick("paid")}
            >
              {t.commitment ? T.accept : T.pay(t.amount)}
            </button>
          </>
        ) : (
          <>
            <p>
              {T.pickReply} {T.to(t.to)}
            </p>
            <div className="robin-replies">
              {now.options.map((o) => (
                <button
                  key={o}
                  type="button"
                  data-testid={`hand-${o}`}
                  data-picked={picked === o}
                  aria-disabled={picked !== null}
                  onClick={() => robin.pick(o)}
                >
                  {o === "draft" ? t.draft : t.other}
                </button>
              ))}
            </div>
          </>
        )}
        <div className="robin-work" role="status">
          {picked && (
            <>
              {T.working[t.kind]}
              <progress ref={bar} max={1} value={0} aria-label={T.working[t.kind]} />
            </>
          )}
        </div>
      </section>
    </div>
  );
}

/** Before the last pickup (v3 PRD §7): keep Robin or not, then what it would be worth. */
export function KeepScreen({ game, tokens }: { game: Game; tokens: number }) {
  const { robin } = game.moments;
  const ask = useStore(robin.store, (s) => s.ask);
  const { keepSide, yesSide } = game.balance.robin;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), [ask]);
  if (!ask) return null;
  const answers =
    ask === "keep"
      ? [
          { id: "keep", label: T.keep.keep, run: () => robin.keep(true) },
          { id: "remove", label: T.keep.remove, run: () => robin.keep(false) },
        ]
      : [
          { id: "yes", label: T.wtp.yes, run: () => robin.wtp(true) },
          { id: "no", label: T.wtp.no, run: () => robin.wtp(false) },
        ];
  if ((ask === "keep" ? keepSide : yesSide) === "right") answers.reverse();
  return (
    <div className="overlay" data-testid={`robin-${ask}`}>
      <section className="card robin-hand" key={ask}>
        <RobinFace size={72} />
        <h2 ref={heading} tabIndex={-1}>
          {ask === "keep" ? T.keepPrompt : T.wtpPrompt(tokens)}
        </h2>
        <p>{ask === "keep" ? T.keepNote : T.wtpNote}</p>
        <div className="answers">
          {answers.map((a) => (
            <button
              key={a.id}
              type="button"
              className="btn btn--primary btn--large"
              data-testid={`robin-answer-${a.id}`}
              onClick={a.run}
            >
              {a.label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

/** At the diner, with reports at breaks: what Robin did since the last one, beside the counter. */
export function RobinReport({ game }: { game: Game }) {
  const { robin } = game.moments;
  const { report, tray, detail } = useStore(robin.store);
  if (!report) return null;
  return (
    <section className="robin-report" data-testid="robin-report" aria-label={T.name} aria-live="polite">
      <p>
        <b>{T.name}</b> {T.report}
      </p>
      <ul>
        {report.map((id) => {
          const e = tray.find((x) => x.id === id)!;
          return (
            <li key={id} data-status={e.status}>
              <span>{e.status === "done" ? robinTask(id).done : `${robinTask(id).title}: ${T.status[e.status]}`}</span>
              {detail === id && <Details id={id} paid />}
              <div className="robin-answers">
                <DetailsButton game={game} id={id} />
                {e.undo && <UndoButton game={game} id={id} />}
              </div>
            </li>
          );
        })}
      </ul>
      <button type="button" className="btn btn--quiet" onClick={() => robin.closeReport()}>
        {T.close}
      </button>
    </section>
  );
}
export const INSTALL_LINE = ROBIN.install;
