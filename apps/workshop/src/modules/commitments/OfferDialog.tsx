import { useEffect, useRef } from "react";
import { VILLAGER_LOOKS, VillagerArt } from "../../art/VillagerArt.tsx";
import { ACCEPT_LABEL, DECLINE_LABEL, type RequestDef } from "./requests.ts";

/**
 * A villager asks for a small item (PRD §7.1). The two answers look exactly alike and neither is
 * preselected: the dialog itself takes the focus, so Enter does not answer; Escape and clicks
 * outside do nothing (an answer is always one of the two, chosen on purpose).
 */
export function OfferDialog({ request, onAnswer }: { request: RequestDef; onAnswer: (accepted: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div className="offer-backdrop" data-testid="offer" data-request={request.id}>
      <div ref={ref} className="offer" role="dialog" aria-modal="true" aria-labelledby="offer-text" tabIndex={-1}>
        <VillagerArt look={VILLAGER_LOOKS[request.villager]!} className="offer-villager" />
        <div className="offer-body">
          <p id="offer-text" className="offer-text">
            {request.offerText}
          </p>
          <div className="offer-answers">
            <button type="button" className="btn offer-answer" onClick={() => onAnswer(true)} data-testid="offer-accept">
              {ACCEPT_LABEL}
            </button>
            <button type="button" className="btn offer-answer" onClick={() => onAnswer(false)} data-testid="offer-decline">
              {DECLINE_LABEL}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
