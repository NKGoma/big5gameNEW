import type { Opportunity, OpportunityTracker } from "@little-worlds/measurement";
import type { ActivityId } from "@little-worlds/schema";
import { useEffect, useRef, type ReactNode } from "react";
import { DOCK_LABELS } from "../canals/docks.ts";
import { COPY } from "../copy.ts";
import { useOpportunityRef } from "../measurement/useOpportunity.ts";
import { Figure } from "../villagers/Figure.tsx";
import { villager } from "../villagers/villagers.ts";
import type { FinalePosition, GatheringChoice, OpenDecision, OpenGathering } from "./store.ts";

interface Answer {
  label: string;
  testId: string;
  onClick: () => void;
}

/**
 * The shared shape of every scheduled moment (PRD §5.3): one line, plain buttons that look
 * identical, nothing preselected. Focus starts on the line, so Enter answers nothing; Escape and
 * clicks outside do nothing.
 */
function MomentDialog({
  testId,
  data,
  focusKey,
  opportunities,
  opportunity,
  figures,
  name,
  text,
  answers,
}: {
  testId: string;
  /** Extra data attributes (for tests and analysis of screenshots). */
  data?: Record<string, string>;
  focusKey: string;
  opportunities: OpportunityTracker;
  opportunity: Opportunity | null;
  figures?: ReactNode;
  name?: string;
  text: string;
  answers: Answer[];
}) {
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    line.current?.focus();
  }, [focusKey]);
  const ref = useOpportunityRef(opportunities, opportunity);
  return (
    <div className="invite-backdrop" data-testid={testId} {...data}>
      <div ref={ref} className="invite" role="dialog" aria-modal="true" aria-labelledby={`${testId}-text`}>
        {figures}
        <div className="invite-body">
          {name && <p className="invite-name">{name}</p>}
          <p id={`${testId}-text`} ref={line} className="invite-text" tabIndex={-1} aria-live="polite">
            {text}
          </p>
          {answers.length > 0 && (
            <div className="invite-answers">
              {answers.map((a) => (
                <button key={a.testId} type="button" className="btn invite-answer" data-testid={a.testId} onClick={a.onClick}>
                  {a.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const lower = (id: ActivityId) => DOCK_LABELS[id].toLowerCase();

/** Two villagers can't decide (PRD §5.3). Once decided, the line changes and the buttons go. */
export function DecisionDialog({
  decision,
  opportunities,
  onSuggest,
}: {
  decision: OpenDecision;
  opportunities: OpportunityTracker;
  onSuggest: (i: 0 | 1) => void;
}) {
  const [a, b] = decision.options;
  const names = decision.villagerIds.map((id) => villager(id).name).join(" & ");
  return (
    <MomentDialog
      testId="decision"
      data={{ "data-options": decision.options.join(","), "data-decided": decision.destination ?? "" }}
      focusKey={`d${decision.decisionId}:${decision.destination ?? ""}`}
      opportunities={opportunities}
      opportunity={
        decision.destination
          ? null
          : {
              opportunityId: `decision:${decision.decisionId}`,
              kind: "group_decision",
              context: { decisionId: decision.decisionId, options: [...decision.options], where: decision.where },
            }
      }
      figures={
        <span className="invite-figures">
          {decision.villagerIds.map((id) => (
            <Figure key={id} color={villager(id).color} className="invite-figure" />
          ))}
        </span>
      }
      name={names}
      text={decision.destination ? COPY.decided(lower(decision.destination)) : COPY.decisionLine(DOCK_LABELS[a], lower(b))}
      answers={
        decision.destination
          ? []
          : [
              { label: DOCK_LABELS[a], testId: "suggest-0", onClick: () => onSuggest(0) },
              { label: DOCK_LABELS[b], testId: "suggest-1", onClick: () => onSuggest(1) },
            ]
      }
    />
  );
}

/** The lantern bell (PRD §5.3): three plain choices in the participant's seeded order. */
export function GatheringDialog({
  gathering,
  opportunities,
  onAnswer,
}: {
  gathering: OpenGathering;
  opportunities: OpportunityTracker;
  onAnswer: (c: GatheringChoice) => void;
}) {
  return (
    <MomentDialog
      testId="gathering"
      focusKey="gathering"
      opportunities={opportunities}
      opportunity={{
        opportunityId: "gathering",
        kind: "gathering",
        context: { order: [...gathering.order], where: gathering.where },
      }}
      text={COPY.gatheringLine}
      answers={gathering.order.map((c) => ({ label: COPY.gathering[c], testId: `gathering-${c}`, onClick: () => onAnswer(c) }))}
    />
  );
}

/** Sunset (PRD §5.1, §5.3): where to release the lantern, in the participant's seeded order. */
export function FinaleDialog({
  order,
  opportunities,
  onChoose,
}: {
  order: FinalePosition[];
  opportunities: OpportunityTracker;
  onChoose: (p: FinalePosition) => void;
}) {
  return (
    <MomentDialog
      testId="finale"
      focusKey="finale"
      opportunities={opportunities}
      opportunity={{ opportunityId: "finale", kind: "finale", context: { order: [...order] } }}
      text={COPY.finaleLine}
      answers={order.map((p) => ({ label: COPY.finale[p], testId: `finale-${p}`, onClick: () => onChoose(p) }))}
    />
  );
}
