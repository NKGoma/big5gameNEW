import type { AnswerOrder } from "@little-worlds/schema";
import { useEffect, useRef } from "react";
import { VILLAGER_LOOKS, VillagerArt } from "../../art/VillagerArt.tsx";
import { ACCEPT_LABEL, DECLINE_LABEL, type RequestDef } from "./requests.ts";

/**
 * A villager asks for a small item (PRD §7.1). The two answers look exactly alike and neither is
 * preselected: keyboard focus starts on the question itself, so Enter does not answer; Escape and
 * clicks outside do nothing (an answer is always one of the two, chosen on purpose). Their
 * left/right order (and so their Tab order) is the participant's counterbalanced `order`.
 */
export function OfferDialog({
  request,
  order,
  onAnswer,
}: {
  request: RequestDef;
  order: AnswerOrder;
  onAnswer: (accepted: boolean) => void;
}) {
  const question = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    question.current?.focus();
  }, []);
  const answers = [
    { accepted: true, label: ACCEPT_LABEL, testId: "offer-accept" },
    { accepted: false, label: DECLINE_LABEL, testId: "offer-decline" },
  ];
  if (order === "decline_first") answers.reverse();
  return (
    <div className="offer-backdrop" data-testid="offer" data-request={request.id} data-order={order}>
      <div className="offer" role="dialog" aria-modal="true" aria-labelledby="offer-text">
        <VillagerArt look={VILLAGER_LOOKS[request.villager]!} className="offer-villager" />
        <div className="offer-body">
          <p id="offer-text" ref={question} className="offer-text" tabIndex={-1}>
            {request.offerText}
          </p>
          <div className="offer-answers">
            {answers.map((a) => (
              <button
                key={a.testId}
                type="button"
                className="btn offer-answer"
                onClick={() => onAnswer(a.accepted)}
                data-testid={a.testId}
              >
                {a.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
