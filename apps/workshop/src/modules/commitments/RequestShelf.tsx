import { useDroppable } from "@dnd-kit/core";
import { REQUEST_STEPS, type ToolId } from "@little-worlds/schema";
import { useStore } from "zustand";
import { ItemArt } from "../../art/ItemArt.tsx";
import { TOOL_LABELS } from "../../projects/projects.ts";
import { useTestId } from "../../stations/frozen.ts";
import { ITEM_SLOTS, ITEM_ZONES, REQUEST_SHELF, type Rect } from "../../stations/layout.ts";
import { StepBadge } from "../../stations/StepBadge.tsx";
import type { StationState, ToolTarget } from "../../stations/store.ts";
import { REQUESTS, type RequestDef } from "./requests.ts";
import { noCommitments, useCommitments, type CommitmentStore } from "./store.ts";

const rectStyle = (r: Rect) => ({ left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` });

/** The drop-zone id of an item on the request shelf. */
/** Where an item's badge stands, as a share of the slot's height from the shelf (above every unmade stage). */
const ITEM_BADGE_LIFT = 0.62;

export const itemZoneId = (r: RequestDef) => `item:${r.id}`;

/**
 * A tool let go on a requested item. The tool the item needs next makes a step: the tool comes
 * to rest on the bench (like a tool used on the toy) and the step is logged. Any other tool is
 * simply put down where it was let go (`otherwise`), like any drop: nothing happens, nothing is said.
 */
export function toolOnItem(
  st: StationState,
  commitments: CommitmentStore | null,
  tool: ToolId,
  request: RequestDef,
  otherwise: ToolTarget,
): void {
  if (commitments && !st.left && commitments.getState().nextTool(request.id) === tool) {
    st.restItemTool(tool);
    commitments.getState().makeStep(request.id, tool, st.stationId);
  } else {
    st.dropTool(tool, otherwise);
  }
}

/** Accepted items that are not made yet, in request order (keyboard menu destinations). */
export function useOpenItems(): RequestDef[] {
  const store = useCommitments();
  const status = useStore(store ?? noCommitments(), (s) => s.status);
  const steps = useStore(store ?? noCommitments(), (s) => s.stepsDone);
  return REQUESTS.filter((r) => status[r.id] === "accepted" && steps[r.id] < REQUEST_STEPS);
}

/**
 * The request shelf (PRD §7.1): the only standing cue of the requests, identical for everyone.
 * A plain shelf at every station; an accepted item stands in its request's own place, as wood
 * until it is made. Declined requests leave nothing. No counter, no highlight, no reminder.
 */
export function RequestShelf({ commitments }: { commitments: CommitmentStore }) {
  const status = useStore(commitments, (s) => s.status);
  return (
    <>
      <div className="request-shelf" style={rectStyle(REQUEST_SHELF)} aria-hidden="true" />
      {REQUESTS.map((r, i) =>
        status[r.id] === "accepted" ? (
          <RequestItem key={r.id} request={r} slot={ITEM_SLOTS[i]!} zone={ITEM_ZONES[i]!} commitments={commitments} />
        ) : null,
      )}
    </>
  );
}

function RequestItem({
  request,
  slot,
  zone,
  commitments,
}: {
  request: RequestDef;
  slot: Rect;
  /** The drop area: the slot and the badge space above it. */
  zone: Rect;
  commitments: CommitmentStore;
}) {
  const stage = useStore(commitments, (s) => s.stepsDone[request.id]);
  const made = stage >= REQUEST_STEPS;
  const { setNodeRef } = useDroppable({ id: itemZoneId(request), disabled: made });
  const tid = useTestId();
  const next = made ? null : request.steps[stage]!.tool;
  return (
    <div
      ref={setNodeRef}
      className={`zone request-item ${made ? "is-made" : ""}`}
      style={rectStyle(zone)}
      role="img"
      aria-label={`${request.item}${next ? `. Next: ${TOOL_LABELS[next].toLowerCase()}` : ""}`}
      data-testid={tid(`item-${request.id}`)}
      data-stage={stage}
    >
      {/* plain (PRD §5.7): the item simply shows its new stage, no bounce, chime or particles */}
      <div className="request-item-art" style={{ height: `${(slot.h / zone.h) * 100}%` }}>
        <ItemArt id={request.id} stage={stage} />
      </div>
      {/* how to build it, the same badge as the toy's next step; never a nudge (no pulse or glow) */}
      {next && (
        // just above the item: the items fill the lower part of their slot (ItemArt's viewBox)
        <span className="item-badge-spot" style={{ bottom: `${((slot.h * ITEM_BADGE_LIFT) / zone.h) * 100}%` }}>
          <StepBadge variant="item" tool={next} testId={tid(`item-badge-${request.id}`)} step={String(stage + 1)} />
        </span>
      )}
    </div>
  );
}
