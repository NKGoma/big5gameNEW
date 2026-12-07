import { hashString, mulberry32, type Logger } from "@little-worlds/measurement";
import { REQUEST_IDS, REQUEST_STEPS, type AnswerOrder, type RequestId, type StationId, type ToolId } from "@little-worlds/schema";
import { createContext, useContext } from "react";
import { createStore, type StoreApi } from "zustand/vanilla";
import { requestDef } from "./requests.ts";

export type RequestStatus = "unoffered" | "offered" | "accepted" | "declined";

export interface CommitmentView {
  status: Record<RequestId, RequestStatus>;
  /** Steps made on each accepted item (0–2); 2 = made (fulfilled). */
  stepsDone: Record<RequestId, number>;
  /** The request being offered right now (its dialog is open), if any. */
  open: RequestId | null;
  /** Left/right order of the two answers for this participant (the same for every request). */
  answerOrder: AnswerOrder;
}

export interface CommitmentActions {
  /** Shows a request (logs commitment_offer). Each request is offered at most once. Returns whether it was. */
  offer(id: RequestId): boolean;
  /** The answer to the open offer (commitment_response). */
  respond(accepted: boolean): void;
  /** The tool the item needs next, or null (not accepted, or already made). */
  nextTool(id: RequestId): ToolId | null;
  /**
   * A tool used on an item at a station. If it is the tool the item needs next, the step is made
   * (commitment_step, and commitment_fulfilled with the second). Returns whether a step was made.
   */
  makeStep(id: RequestId, tool: ToolId, stationId: StationId): boolean;
  /** Made items, in request order. */
  fulfilled(): RequestId[];
}

export type CommitmentState = CommitmentView & CommitmentActions;
export type CommitmentStore = StoreApi<CommitmentState>;

const each = <T>(v: T) => Object.fromEntries(REQUEST_IDS.map((id) => [id, v])) as Record<RequestId, T>;

/**
 * The answer order for a session seed: counterbalanced across participants (about half each),
 * fixed for one participant. Seeded (the platform PRNG is banned here); derived from the seed with its own salt so
 * it does not correlate with other seeded orders.
 */
export function answerOrderFor(seed: number): AnswerOrder {
  return mulberry32(hashString(`answer-order:${seed}`))() < 0.5 ? "accept_first" : "decline_first";
}

/**
 * The commitments module (workshop PRD §7.1) for one session: offers, answers and the items made,
 * across all stations. It logs in its actions, which are called from handlers. It never reacts to
 * an answer or to an item not made: no reminder, no consequence.
 */
export function createCommitmentStore(logger: Logger, answerOrder: AnswerOrder): CommitmentStore {
  return createStore<CommitmentState>()((set, get) => ({
    status: each<RequestStatus>("unoffered"),
    stepsDone: each(0),
    open: null,
    answerOrder,

    offer(id) {
      if (get().status[id] !== "unoffered" || get().open !== null) return false;
      set({ status: { ...get().status, [id]: "offered" }, open: id });
      logger.log("commitment_offer", { requestId: id, answerOrder });
      return true;
    },

    respond(accepted) {
      const id = get().open;
      if (id === null) return;
      set({ status: { ...get().status, [id]: accepted ? "accepted" : "declined" }, open: null });
      logger.log("commitment_response", { requestId: id, accepted });
    },

    nextTool(id) {
      const s = get();
      if (s.status[id] !== "accepted" || s.stepsDone[id] >= REQUEST_STEPS) return null;
      return requestDef(id).steps[s.stepsDone[id]]!.tool;
    },

    makeStep(id, tool, stationId) {
      if (get().nextTool(id) !== tool) return false;
      const step = get().stepsDone[id] + 1;
      set({ stepsDone: { ...get().stepsDone, [id]: step } });
      logger.log("commitment_step", { requestId: id, stationId, step, toolId: tool });
      if (step === REQUEST_STEPS) logger.log("commitment_fulfilled", { requestId: id, stationId });
      return true;
    },

    fulfilled() {
      return REQUEST_IDS.filter((id) => get().stepsDone[id] >= REQUEST_STEPS);
    },
  }));
}

const NONE: StoreApi<CommitmentView> = createStore<CommitmentView>()(() => ({
  status: each<RequestStatus>("unoffered"),
  stepsDone: each(0),
  open: null,
  answerOrder: "accept_first",
}));

/** For hooks that must subscribe whether or not the module is on: an empty, never-changing view. */
export const noCommitments = (): StoreApi<CommitmentView> => NONE;

/** The session's commitments, or null when the module is off (no request shelf, no offers). */
export const CommitmentsContext = createContext<CommitmentStore | null>(null);
export const useCommitments = (): CommitmentStore | null => useContext(CommitmentsContext);
