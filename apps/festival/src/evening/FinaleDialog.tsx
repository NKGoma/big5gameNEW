import type { OpportunityTracker } from "@little-worlds/measurement";
import { COPY } from "../copy.ts";
import { MomentDialog } from "../making/MomentDialogs.tsx";
import type { OpenFinale } from "./deliveries.ts";

/**
 * The finale position (Lantern Night spec §5): where to be for the parade, two plain answers in
 * the participant's seeded order. The parade that follows is the same for both.
 */
export function FinaleDialog({
  finale,
  opportunities,
  onAnswer,
}: {
  finale: OpenFinale;
  opportunities: OpportunityTracker;
  onAnswer: (position: "flotilla" | "quiet_bank") => void;
}) {
  const answers = [
    { label: COPY.finaleFlotilla, testId: "finale-flotilla", onClick: () => onAnswer("flotilla") },
    { label: COPY.finaleQuietBank, testId: "finale-quiet_bank", onClick: () => onAnswer("quiet_bank") },
  ];
  if (finale.order === "solo_first") answers.reverse();
  return (
    <MomentDialog
      testId="finale"
      data={{ "data-order": finale.order }}
      focusKey="finale"
      opportunities={opportunities}
      opportunity={{ opportunityId: "finale", kind: "finale", context: { order: finale.order } }}
      text={COPY.finaleLine}
      answers={answers}
    />
  );
}
