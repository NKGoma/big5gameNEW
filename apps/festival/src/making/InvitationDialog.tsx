import type { OpportunityTracker } from "@little-worlds/measurement";
import type { ButtonOrder } from "@little-worlds/schema";
import { useEffect, useRef } from "react";
import { COPY } from "../copy.ts";
import { useOpportunityRef } from "../measurement/useOpportunity.ts";
import { Figure } from "../villagers/Figure.tsx";
import { villager } from "../villagers/villagers.ts";
import type { OpenInvitation } from "./store.ts";

/**
 * "Want some company?" (PRD §5.3). "Sure" and "Maybe later" look identical and neither is
 * preselected: focus starts on the question, so Enter answers nothing; Escape and clicks outside do
 * nothing. Their left/right (and Tab) order is the participant's counterbalanced `order`.
 */
export function InvitationDialog({
  invitation,
  order,
  opportunities,
  onAnswer,
}: {
  invitation: OpenInvitation;
  order: ButtonOrder;
  opportunities: OpportunityTracker;
  onAnswer: (accepted: boolean) => void;
}) {
  const question = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    question.current?.focus();
  }, [invitation.inviteId]);
  const ref = useOpportunityRef(opportunities, {
    opportunityId: `invite:${invitation.inviteId}`,
    kind: "invitation",
    context: { inviteId: invitation.inviteId, villagerId: invitation.villagerId, where: invitation.where },
  });
  const v = villager(invitation.villagerId);
  const answers = [
    { accepted: true, label: COPY.sure, testId: "invite-accept" },
    { accepted: false, label: COPY.maybeLater, testId: "invite-decline" },
  ];
  if (order === "decline_first") answers.reverse();
  return (
    <div className="invite-backdrop" data-testid="invitation" data-invite={invitation.inviteId} data-order={order}>
      <div ref={ref} className="invite" role="dialog" aria-modal="true" aria-labelledby="invite-text">
        <Figure color={v.color} className="invite-figure" />
        <div className="invite-body">
          <p className="invite-name">{v.name}</p>
          <p id="invite-text" ref={question} className="invite-text" tabIndex={-1}>
            {COPY.inviteQuestion}
          </p>
          <div className="invite-answers">
            {answers.map((a) => (
              <button
                key={a.testId}
                type="button"
                className="btn invite-answer"
                data-testid={a.testId}
                onClick={() => onAnswer(a.accepted)}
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
