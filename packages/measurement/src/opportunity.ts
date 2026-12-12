import type { OpportunityKind } from "@little-worlds/schema";
import type { Logger } from "./logger.ts";

/** One opportunity to act (an invitation, a spot to choose, someone to invite), as logged. */
export interface Opportunity {
  /** Unique within the session: an opportunity is logged as encountered at most once. */
  opportunityId: string;
  kind: OpportunityKind;
  context: Record<string, string | number | boolean | string[]>;
}

/**
 * Watches an element; calls `onVisible` once it is at least half on screen. Returns a function
 * that stops watching. Injectable so tests (and renderers without DOM elements) can drive it.
 */
export type VisibilityObserver = (el: Element, onVisible: () => void) => () => void;

/**
 * IntersectionObserver at a 50% threshold (PRD festival §7). Where IntersectionObserver does not
 * exist (old browsers, jsdom) the element counts as visible once mounted.
 */
export function intersectionVisibility(threshold = 0.5): VisibilityObserver {
  return (el, onVisible) => {
    if (typeof IntersectionObserver === "undefined") {
      onVisible();
      return () => {};
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting && e.intersectionRatio >= threshold - 1e-6)) {
          io.disconnect();
          onVisible();
        }
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  };
}

/**
 * Logs `opportunity_encountered` when an opportunity is actually available and on screen, once
 * per `opportunityId`. Rates in analysis use these events as denominators. Logging happens in the
 * observer's callback (an event handler), never in a render or effect; the id makes repeated
 * mounts harmless.
 */
export class OpportunityTracker {
  private readonly seen = new Set<string>();

  constructor(
    private readonly logger: Pick<Logger, "log">,
    private readonly observe: VisibilityObserver = intersectionVisibility(),
  ) {}

  /** Logs the opportunity now (the caller checked it is on screen, e.g. a renderer viewport check). */
  encounter(o: Opportunity): boolean {
    if (this.seen.has(o.opportunityId)) return false;
    this.seen.add(o.opportunityId);
    this.logger.log("opportunity_encountered", { opportunityId: o.opportunityId, kind: o.kind, context: o.context });
    return true;
  }

  /** Logs the opportunity once `el` is at least half visible. Returns a function that stops watching. */
  track(el: Element, o: Opportunity): () => void {
    if (this.seen.has(o.opportunityId)) return () => {};
    return this.observe(el, () => {
      this.encounter(o);
    });
  }

  has(opportunityId: string): boolean {
    return this.seen.has(opportunityId);
  }
}
