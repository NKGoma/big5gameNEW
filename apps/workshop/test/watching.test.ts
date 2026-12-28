/**
 * Scripted passive phases count as active (workshop M8 fixes): the player watching the test
 * animation or the train running needs no input to stay active. Outside them the usual 15 s
 * grace period applies. (The walk and the festival: WorkshopFlow.test.tsx.)
 */
import { describe, expect, it } from "vitest";
import { createTrainSetStore } from "../src/modules/trainset/store.ts";
import { projectForStation } from "../src/projects/projects.ts";
import { createStationStore } from "../src/stations/store.ts";
import { makeTestSession } from "./fixtures.ts";

function started() {
  const { session, time, platform } = makeTestSession();
  session.start();
  session.consent();
  session.enterPhase("station");
  return { session, time, platform, watch: () => session.activity.watch() };
}

describe("watching counts as active", () => {
  it("the test animation: active without input until it ends; then idle after the grace period", () => {
    const { session, time, watch } = started();
    const store = createStationStore(projectForStation(1), {
      logger: session.logger,
      logSnapshot: (s) => session.logSnapshot(s),
      watch,
    });
    store.getState().enter();
    const st = () => store.getState();
    for (const step of st().project.steps) {
      if (step.tin && !st().tins[step.tin]) st().toggleTin(step.tin);
      st().pickUp(step.tool);
      st().dropTool(step.tool, { zone: "toy", x: 40, y: 55 });
    }
    st().project.paintParts.forEach((p, i) => st().choosePaint(p.id, st().project.colors[i]!.id));
    st().pressTest();
    time.advance(20_000); // longer than the idle threshold, no input
    expect(session.activity.isActive()).toBe(true);
    st().testFinished();
    time.advance(14_000);
    expect(session.activity.isActive()).toBe(true);
    time.advance(1_000);
    expect(session.activity.isActive()).toBe(false);
    expect(session.logger.events().filter((e) => e.type === "idle_start")).toHaveLength(1);
  });

  it("the train running in view: active without input; stopped, or left running behind, the grace period applies", () => {
    const { session, time, platform, watch } = started();
    const trainset = createTrainSetStore({
      logger: session.logger,
      activeMsBetween: (a, b) => session.activity.activeMsBetween(a, b),
      watch,
    });
    const t = () => trainset.getState();
    t().arrive();
    t().enter(2);
    t().act("go");
    time.advance(60_000);
    expect(session.activity.isActive()).toBe(true);
    t().act("stop");
    time.advance(15_000);
    expect(session.activity.isActive()).toBe(false);
    platform.input();
    t().act("go");
    t().exit(); // back to the bench with the train still running: no longer watched
    time.advance(15_000);
    expect(session.activity.isActive()).toBe(false);
    platform.input();
    t().enter(2); // back again: it is running, so it is watched again
    time.advance(30_000);
    expect(session.activity.isActive()).toBe(true);
  });

  it("without a passive phase, standing still at the bench is idle after 15 s, as before", () => {
    const { session, time } = started();
    time.advance(15_000);
    expect(session.activity.isActive()).toBe(false);
  });
});
