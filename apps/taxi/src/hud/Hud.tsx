import type { ReactNode } from "react";
import { useStore } from "zustand";
import { COPY } from "../copy.ts";
import { FARES } from "../city/plan.ts";
import { SeatThing } from "../art/SeatThing.tsx";
import type { Game } from "../game.ts";
import { PromptBox } from "./PromptBox.tsx";
import { TrafficMap } from "./TrafficMap.tsx";
import { Minimap } from "./Minimap.tsx";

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
          <Tokens total={s.tokens} change={s.change} />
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
      {!away && <div className="hud-right">{children}</div>}
    </div>
  );
}

/** What the last passenger left on the back seat: a picture and its name (v2 PRD §6.2, §6.3). */
function Backseat({ game }: { game: Game }) {
  const { litter, item } = useStore(game.moments.backseat.store);
  if (!litter && !item) return null;
  return (
    <div className="backseat" data-testid="backseat" data-item={item ?? "litter"}>
      <SeatThing what={item ?? "litter"} />
      <p>
        <small>{COPY.backseat}</small>
        {item ? COPY.item[item] : COPY.litter}
        {item && <small>{COPY.itemPlace}</small>}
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

/** The money, apart from the fares: a number, and each change of it for a moment. */
export function Tokens({ total, change }: { total: number; change: number | null }) {
  return (
    <div className="tokens" data-testid="tokens" data-total={total}>
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
        <circle cx="12" cy="12" r="10.5" fill="#f6c544" stroke="#b98a1f" strokeWidth="2" />
        <circle cx="12" cy="12" r="6" fill="none" stroke="#b98a1f" strokeWidth="1.6" />
      </svg>
      <span>{COPY.tokens}</span>
      <b>{total}</b>
      {change !== null && change !== 0 && (
        <span className="tokens-change" aria-hidden="true" key={total}>
          {change > 0 ? `+${change}` : `−${-change}`}
        </span>
      )}
    </div>
  );
}
