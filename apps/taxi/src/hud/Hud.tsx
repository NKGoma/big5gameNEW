import type { ReactNode } from "react";
import { useStore } from "zustand";
import { COPY } from "../copy.ts";
import { FARES } from "../city/plan.ts";
import { SeatThing } from "../art/SeatThing.tsx";
import type { Game } from "../game.ts";
import { PromptBox } from "./PromptBox.tsx";
import { TrafficMap } from "./TrafficMap.tsx";
import { Minimap } from "./Minimap.tsx";
import { RobinCard, RobinTray } from "../robin/Phone.tsx";

/** What to do now, the fares done, the tokens, the passenger's words, the map and the dashboard (children). */
export function Hud({
  game,
  onDraw,
  children,
}: {
  game: Game;
  onDraw: (draw: (() => void) | null) => void;
  children?: ReactNode;
}) {
  const s = useStore(game.shift.store);
  const asked = useStore(game.moments.prompts.store, (x) => x.prompt !== null);
  const away = s.stage === "at_diner" || s.stage === "done" || s.stage === "ready";
  return (
    <div className="hud" data-testid="hud" data-stage={s.stage} data-fare={s.fare}>
      <div className="hud-top">
        <div className="hud-money">
          <Fares delivered={s.delivered} />
          <Tokens total={s.tokens} />
        </div>
        {!away && s.task && (
          <p className="hud-task" data-testid="task" aria-live="polite" key={s.task}>
            {s.task}
          </p>
        )}
        {!away && s.dispatch && (
          <p className="hud-dispatch" data-testid="dispatch" aria-live="polite" key={s.dispatch}>
            <b>{COPY.dispatch}</b> {s.dispatch}
          </p>
        )}
      </div>
      {!away && (
        <div className="hud-left">
          <Backseat game={game} />
          <Minimap game={game} onDraw={onDraw} />
        </div>
      )}
      {!away && <Action game={game} />}
      {!away && <PromptBox game={game} />}
      {!away && <TrafficMap game={game} />}
      {!away && <Wait game={game} />}
      {!away && (
        <div className="hud-line" aria-live="polite" data-testid="subtitle">
          {s.line && !asked && (
            <p key={s.line.text}>
              <b>{s.line.who}</b> {s.line.text}
            </p>
          )}
          {s.stage === "to_pickup" && s.fare === 1 && !s.line && !asked && <p className="hud-keys">{COPY.keys}</p>}
        </div>
      )}
      {!away && (
        <div className="hud-right">
          <div className="robin-over">
            <RobinTray game={game} />
            <RobinCard game={game} />
          </div>
          {children}
        </div>
      )}
    </div>
  );
}

/**
 * What the last passenger left on the back seat (v2 PRD §6.2, §6.3): litter with its name; an item as a
 * small picture and nothing else, so that nothing here says what to do with it. A plain line when it is
 * at the office.
 */
function Backseat({ game }: { game: Game }) {
  const { litter, item, left } = useStore(game.moments.backseat.store);
  if (item)
    return (
      <div
        className="backseat backseat--item"
        data-testid="backseat"
        data-item={item}
        role="img"
        aria-label={`${COPY.backseat}: ${COPY.item[item]}`}
      >
        <SeatThing what={item} />
      </div>
    );
  if (left)
    return (
      <p className="backseat backseat--left" data-testid="item-left" role="status">
        {COPY.itemLeft[left]}
      </p>
    );
  if (!litter) return null;
  return (
    <div className="backseat" data-testid="backseat" data-item="litter">
      <SeatThing what="litter" />
      <p>
        <small>{COPY.backseat}</small>
        {COPY.litter}
      </p>
    </div>
  );
}

/** While the cab stands in a jam, has a flat tire or crawls: the same calm line each time (v2 PRD §8.2). */
function Wait({ game }: { game: Game }) {
  const now = useStore(game.moments.setbacks.store, (s) => s.now);
  if (!now) return null;
  return (
    <div className="hud-wait" data-testid="wait" data-why={now} role="status">
      <i aria-hidden="true" />
      <p>
        {COPY.wait[now]} <span>{COPY.wait.soon}</span>
      </p>
    </div>
  );
}

/** What E does here, or how far it is. */
function Action({ game }: { game: Game }) {
  const { ready, doing } = useStore(game.moments.actions.store);
  if (!ready && !doing) return null;
  return (
    <div
      className="hud-action"
      data-testid="action"
      data-action={(doing ?? ready)!.id}
      data-stopped={doing ? "doing" : ready!.stopped}
    >
      {doing ? (
        <>
          {doing.label}
          <progress value={doing.share} max={1} aria-label={doing.label} />
        </>
      ) : (
        <button type="button" onClick={() => game.moments.actions.use()}>
          <kbd>E</kbd> {ready!.label}
          {!ready!.stopped && <small>{COPY.actionStop}</small>}
        </button>
      )}
    </div>
  );
}

/** Every delivered fare fills one step of the bar: the same steps for everyone (v2 PRD §4). */
export function Fares({ delivered }: { delivered: number }) {
  const n = FARES.length;
  return (
    <div className="fares" data-testid="fares">
      <span className="fares-label">{COPY.fares}</span>
      <div
        className="fares-bar"
        role="progressbar"
        aria-label={COPY.fares}
        aria-valuemin={0}
        aria-valuemax={n}
        aria-valuenow={delivered}
        aria-valuetext={`${delivered} of ${n}`}
      >
        {Array.from({ length: n }, (_, i) => (
          <i key={i} className={i < delivered ? "on" : ""} />
        ))}
      </div>
    </div>
  );
}

/** The money, apart from the fares: a plain number. A change of it is not announced in any way. */
export function Tokens({ total }: { total: number }) {
  return (
    <div className="tokens" data-testid="tokens" data-total={total}>
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
        <circle cx="12" cy="12" r="10.5" fill="#f6c544" stroke="#b98a1f" strokeWidth="2" />
        <circle cx="12" cy="12" r="6" fill="none" stroke="#b98a1f" strokeWidth="1.6" />
      </svg>
      <span>{COPY.tokens}</span>
      <b>{total}</b>
    </div>
  );
}
