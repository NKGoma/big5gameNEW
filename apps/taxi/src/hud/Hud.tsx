import type { ReactNode } from "react";
import { useStore } from "zustand";
import { COPY } from "../copy.ts";
import { FARES_DATA } from "../data.ts";
import type { Game } from "../game.ts";
import { Minimap } from "./Minimap.tsx";

/** What to do now, the earnings bar, the passenger's words, the map and the dashboard (children). */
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
  const away = s.stage === "at_diner" || s.stage === "done" || s.stage === "ready";
  return (
    <div className="hud" data-testid="hud" data-stage={s.stage} data-fare={s.fare}>
      <div className="hud-top">
        <Earnings delivered={s.delivered} total={s.earnings} paid={s.paid} />
        {!away && s.task && (
          <p className="hud-task" data-testid="task" aria-live="polite" key={s.task}>
            {s.task}
          </p>
        )}
      </div>
      {!away && (
        <div className="hud-left">
          <Minimap game={game} onDraw={onDraw} />
        </div>
      )}
      {!away && (
        <div className="hud-line" aria-live="polite" data-testid="subtitle">
          {s.line && (
            <p key={s.line.text}>
              <b>{s.line.who}</b> {s.line.text}
            </p>
          )}
          {s.stage === "to_pickup" && s.fare === 1 && !s.line && <p className="hud-keys">{COPY.keys}</p>}
        </div>
      )}
      {!away && <div className="hud-right">{children}</div>}
    </div>
  );
}

/** Every fare fills one step of the bar: the same step and the same sum for everyone (PRD §2). */
export function Earnings({ delivered, total, paid }: { delivered: number; total: number; paid: boolean }) {
  const n = FARES_DATA.fares.length;
  return (
    <div className="earnings" data-testid="earnings" data-total={total}>
      <span className="earnings-label">Shift earnings</span>
      <div
        className="earnings-bar"
        role="progressbar"
        aria-label="Shift earnings"
        aria-valuemin={0}
        aria-valuemax={n}
        aria-valuenow={delivered}
        aria-valuetext={`$${total}`}
      >
        {Array.from({ length: n }, (_, i) => (
          <i key={i} className={i < delivered ? "on" : ""} />
        ))}
      </div>
      <b className="earnings-total">${total}</b>
      {paid && (
        <span className="earnings-plus" aria-hidden="true">
          +${FARES_DATA.earningsPerFare}
        </span>
      )}
    </div>
  );
}
