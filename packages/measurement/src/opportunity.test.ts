import { describe, expect, it } from "vitest";
import { Logger } from "./logger.ts";
import { FakeTime } from "./testing.ts";
import { OpportunityTracker, type VisibilityObserver } from "./opportunity.ts";

function createTestLogger() {
  const logger = new Logger({
    studyId: "study",
    participantId: "p1",
    sessionId: "00000000-0000-4000-8000-000000000001",
    mode: "F",
    clock: new FakeTime().clock,
    validation: "throw",
  });
  return { logger, events: () => logger.events() };
}

function fakeObserver() {
  const watched = new Map<Element, () => void>();
  const observe: VisibilityObserver = (el, onVisible) => {
    watched.set(el, onVisible);
    return () => watched.delete(el);
  };
  return { observe, show: (el: Element) => watched.get(el)?.(), watched };
}

describe("OpportunityTracker", () => {
  it("logs an opportunity only when its element comes on screen, and only once", () => {
    const { logger, events } = createTestLogger();
    const obs = fakeObserver();
    const tracker = new OpportunityTracker(logger, obs.observe);
    const el = {} as Element;
    tracker.track(el, { opportunityId: "invite:1", kind: "invitation", context: { inviteId: 1 } });
    expect(events()).toHaveLength(0);
    obs.show(el);
    obs.show(el);
    tracker.track(el, { opportunityId: "invite:1", kind: "invitation", context: { inviteId: 1 } });
    obs.show(el);
    expect(events().map((e) => e.type)).toEqual(["opportunity_encountered"]);
    expect(events()[0]!.payload).toEqual({ opportunityId: "invite:1", kind: "invitation", context: { inviteId: 1 } });
    expect(tracker.has("invite:1")).toBe(true);
  });

  it("an element removed before it was seen is never logged", () => {
    const { logger, events } = createTestLogger();
    const obs = fakeObserver();
    const tracker = new OpportunityTracker(logger, obs.observe);
    const el = {} as Element;
    const stop = tracker.track(el, { opportunityId: "spot:x", kind: "spot_choice", context: {} });
    stop();
    obs.show(el);
    expect(events()).toHaveLength(0);
  });

  it("encounter() logs directly (renderer viewport checks), once per id", () => {
    const { logger, events } = createTestLogger();
    const tracker = new OpportunityTracker(logger, fakeObserver().observe);
    expect(tracker.encounter({ opportunityId: "a", kind: "contact_initiation", context: { villagerId: "bea" } })).toBe(true);
    expect(tracker.encounter({ opportunityId: "a", kind: "contact_initiation", context: { villagerId: "bea" } })).toBe(false);
    expect(events()).toHaveLength(1);
  });
});
