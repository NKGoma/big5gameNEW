import type { OpportunityTracker } from "@little-worlds/measurement";
import type { ActivityId, Configuration, VillagerId } from "@little-worlds/schema";
import { useEffect, useRef } from "react";
import { useStore } from "zustand";
import type { Making } from "../making/store.ts";
import { DOCK_LABELS } from "../canals/docks.ts";
import { COPY } from "../copy.ts";
import { useOpportunityRef } from "../measurement/useOpportunity.ts";
import { Figure } from "../villagers/Figure.tsx";
import { villager } from "../villagers/villagers.ts";
import { REGULAR_COLORS, SPOT_OCCUPANTS, activityPlan, emoteAt } from "./activities.ts";
import { ActivityArt } from "./ActivityArt.tsx";
import type { RunStore } from "./run.ts";
import { cue } from "../ui/audio.ts";
import { PIECE_NAMES } from "../lantern/pieces.ts";

const PLAYER_COLOR = "#3c6e8f";

/**
 * A scene at a dock. Quiet docks (PRD §5.2) show only their calm activity: no spots, nobody to
 * invite. An attraction (PRD §5.2): three equivalent spots side by side, in the participant's
 * counterbalanced order (the same order for the keyboard), each the same size, lighting and
 * distance from the dock. The activity panel is the same whichever spot the player sits at.
 */
export function AttractionScene({
  making,
  spotOrder,
  opportunities,
  now,
  reducedMotion,
}: {
  making: Making;
  spotOrder: readonly Configuration[];
  opportunities: OpportunityTracker;
  now: () => number;
  reducedMotion: boolean;
}) {
  const s = making.store;
  const scene = useStore(s, (st) => st.scene)!;
  useStore(s, (st) => st.clockMs); // re-render for emotes and passers-by
  const companions = useStore(s, (st) => st.companions);
  const nearby = s.getState().nearby();
  const heading = useRef<HTMLHeadingElement>(null);
  const choosing = scene.kind === "attraction" && scene.run === null;

  // A moment's dialog keeps the focus while it is open (it may open just as the scene does). When
  // it closes, focus comes back to the scene: its name while choosing a spot, else the activity
  // (RunPanel). `pending`: the scene's name has not had the focus since it opened.
  const momentOpen = useStore(s, (m) => !!(m.invitation || m.decision || m.floatTest));
  const pending = useRef("");
  const key = `${scene.dock}:${scene.choiceN}`;
  // focus starts on the scene's name: no spot is preselected, Enter chooses nothing
  useEffect(() => {
    if (momentOpen) {
      pending.current = key;
      return;
    }
    if (pending.current === key || choosing || !scene.run) heading.current?.focus();
    pending.current = "";
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on opening, a new choice, or a dialog closed
  }, [key, momentOpen]);

  const spotsRef = useOpportunityRef(
    opportunities,
    choosing
      ? {
          opportunityId: `spot:${scene.dock}:${scene.choiceN}`,
          kind: "spot_choice",
          context: { activityId: scene.dock, order: [...spotOrder], companions: companions.map((c) => c.villagerId) },
        }
      : null,
  );

  return (
    <section className="scene" data-testid={`scene-${scene.dock}`} aria-labelledby="scene-title">
      <h2 id="scene-title" ref={heading} tabIndex={-1} className="scene-title">
        {DOCK_LABELS[scene.dock]}
      </h2>
      {scene.run ? (
        <RunPanel key={scene.runN} run={scene.run} making={making} reducedMotion={reducedMotion} />
      ) : (
        <div className="activity-panel" data-testid="activity" data-step="choose-spot">
          <ActivityArt
            activityId={scene.dock}
            steps={activityPlan(scene.dock, "solo").steps}
            stepIndex={0}
            tapsDone={0}
            choices={{}}
            done={false}
            reducedMotion={reducedMotion}
          />
          <div className="activity-controls" />
        </div>
      )}
      {scene.kind === "attraction" && (
        <div className="spots" ref={spotsRef} data-testid="spots" data-order={spotOrder.join(",")}>
          {spotOrder.map((c) => (
            <Spot key={c} configuration={c} making={making} run={scene.run} now={now} />
          ))}
        </div>
      )}
      <div className="scene-path">
        {nearby.map((id) => (
          <NearbyVillager
            key={id}
            id={id}
            opportunities={opportunities}
            opportunityId={`contact:${id}:${scene.dock}:${scene.runN}`}
            activityId={scene.dock}
            onInvite={() => s.getState().inviteNearby(id)}
          />
        ))}
      </div>
      <div className="scene-actions">
        <button type="button" className="btn" data-testid="back-to-boat" onClick={() => s.getState().closeScene()}>
          {COPY.backToBoat}
        </button>
      </div>
    </section>
  );
}

function Spot({
  configuration,
  making,
  run,
  now,
}: {
  configuration: Configuration;
  making: Making;
  run: RunStore | null;
  now: () => number;
}) {
  const s = making.store;
  const scene = s.getState().scene!;
  const companions = s.getState().companions;
  const r = run ? run.getState() : null;
  const here = r?.configuration === configuration;
  const regulars = SPOT_OCCUPANTS[scene.dock as ActivityId][configuration];
  const runMs = r ? now() - r.startedAt : 0;
  const ambient = r && !r.done;
  const canMoveHere = configuration === "solo" && r && !r.done && r.configuration !== "solo";
  const people = (
    <span className="spot-people">
      {regulars.map((id, i) => (
        <Figure key={id} color={REGULAR_COLORS[i]!} emote={ambient ? emoteAt(runMs, i) : null} testId={`occupant-${id}`} />
      ))}
      {here && <Figure color={PLAYER_COLOR} player testId="player-figure" />}
      {here &&
        companions.map((c, i) => (
          <Figure
            key={c.villagerId}
            color={villager(c.villagerId).color}
            emote={ambient ? emoteAt(runMs, regulars.length + i) : null}
            testId={`companion-${c.villagerId}`}
          />
        ))}
    </span>
  );
  return (
    <div className={`spot ${here ? "is-here" : ""}`} data-testid={`spot-${configuration}`} data-configuration={configuration}>
      <span className="spot-mat" aria-hidden="true" />
      {run === null ? (
        <button
          type="button"
          className="spot-btn"
          data-testid={`choose-${configuration}`}
          onClick={() => s.getState().chooseSpot(configuration)}
        >
          {people}
          <span className="visually-hidden">{COPY.spotLabel[configuration]}</span>
        </button>
      ) : canMoveHere ? (
        <button type="button" className="spot-btn" data-testid="move-solo" onClick={() => s.getState().moveToSolo()}>
          {people}
          <span className="visually-hidden">{COPY.moveToFreeSpot}</span>
        </button>
      ) : (
        <div className="spot-btn spot-btn--static">{people}</div>
      )}
    </div>
  );
}

function RunPanel({ run, making, reducedMotion }: { run: RunStore; making: Making; reducedMotion: boolean }) {
  const st = useStore(run);
  const step = st.step();
  const note = useStore(making.store, (m) => (m.pieceNote && m.pieceNote.source === st.plan.activityId ? m.pieceNote : null));
  const firstControl = useRef<HTMLButtonElement>(null);
  // keep keyboard focus on the activity when a new step needs input
  const momentOpen = useStore(making.store, (m) => !!(m.invitation || m.decision || m.floatTest));
  useEffect(() => {
    if (!momentOpen && step && step.kind !== "watch") firstControl.current?.focus();
  }, [st.stepIndex, st.done, step, momentOpen]);
  return (
    <div className="activity-panel" data-testid="activity" data-step={step?.id ?? "done"} data-done={st.done}>
      <ActivityArt
        activityId={st.plan.activityId}
        steps={st.plan.steps}
        stepIndex={st.stepIndex}
        tapsDone={st.tapsDone}
        choices={st.choices}
        done={st.done}
        reducedMotion={reducedMotion}
      />
      <div className="activity-controls">
        {step?.kind === "tap" && (
          <button
            ref={firstControl}
            type="button"
            className="btn btn--primary"
            data-testid="step-tap"
            onClick={() => {
              cue("tap");
              st.tap();
            }}
          >
            {step.label}
            {step.taps > 1 && (
              <span className="tap-dots" aria-hidden="true">
                {"•".repeat(step.taps - st.tapsDone)}
              </span>
            )}
          </button>
        )}
        {step?.kind === "choose" && (
          <div role="group" aria-label={step.label} className="choice-row">
            {step.options.map((o, i) => (
              <button
                key={o.id}
                ref={i === 0 ? firstControl : undefined}
                type="button"
                className="btn"
                data-testid={`step-choose-${o.id}`}
                onClick={() => {
                  cue("tap");
                  st.choose(o.id);
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
        {st.done && note && (
          <p className="piece-note" data-testid="piece-note" data-new={note.isNew} role="status">
            {note.isNew ? COPY.pieceGot(PIECE_NAMES[note.source]) : COPY.pieceAlready}
          </p>
        )}
        {st.done && (
          <button
            ref={firstControl}
            type="button"
            className="btn"
            data-testid="again"
            onClick={() => making.store.getState().again()}
          >
            {COPY.again}
          </button>
        )}
      </div>
    </div>
  );
}

function NearbyVillager({
  id,
  opportunities,
  opportunityId,
  activityId,
  onInvite,
}: {
  id: VillagerId;
  opportunities: OpportunityTracker;
  opportunityId: string;
  activityId: string;
  onInvite: () => void;
}) {
  const v = villager(id);
  const ref = useOpportunityRef(opportunities, {
    opportunityId,
    kind: "contact_initiation",
    context: { villagerId: id, activityId },
  });
  return (
    <button ref={ref} type="button" className="nearby" data-testid={`invite-${id}`} onClick={onInvite}>
      <Figure color={v.color} />
      <span className="nearby-label">{COPY.invite(v.name)}</span>
    </button>
  );
}
