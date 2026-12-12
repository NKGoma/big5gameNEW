import type { Opportunity, OpportunityTracker } from "@little-worlds/measurement";
import { useCallback, useRef } from "react";

/**
 * A ref callback that logs `opportunity_encountered` once the element is at least half on screen
 * (OpportunityTracker; logging happens in the IntersectionObserver callback, once per id).
 * Pass null when the opportunity is not available.
 */
export function useOpportunityRef(tracker: OpportunityTracker, o: Opportunity | null) {
  const stop = useRef<(() => void) | null>(null);
  const latest = useRef(o);
  latest.current = o;
  const id = o?.opportunityId ?? null;
  return useCallback(
    (el: Element | null) => {
      stop.current?.();
      stop.current = null;
      if (el && latest.current) stop.current = tracker.track(el, latest.current);
    },
    // a new id is a new opportunity (the context may be a new object at every render)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tracker, id],
  );
}
