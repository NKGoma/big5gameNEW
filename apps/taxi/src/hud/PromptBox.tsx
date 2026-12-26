import { useStore } from "zustand";
import type { Game } from "../game.ts";

/** What someone asks on the way, with the answers on J, K and L: all alike, none marked. */
export function PromptBox({ game }: { game: Game }) {
  const p = useStore(game.moments.prompts.store, (s) => s.prompt);
  if (!p) return null;
  return (
    <div className="prompt" data-testid="prompt" data-prompt={p.id} role="group" aria-label={`${p.who} ${p.text}`}>
      <p aria-live="polite">
        <b>{p.who}</b> {p.text}
      </p>
      <div className="prompt-answers">
        {p.options.map((o, i) => (
          <button
            key={o.id}
            type="button"
            data-testid={`answer-${o.id}`}
            onClick={(e) => {
              game.moments.prompts.answer(o.id);
              if (e.detail > 0) e.currentTarget.blur();
            }}
          >
            <kbd>{"JKL"[i]}</kbd>
            <span>{o.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
