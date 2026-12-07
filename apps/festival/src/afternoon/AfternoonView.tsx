import type { OpportunityTracker } from "@little-worlds/measurement";
import type { BoatDesign, ButtonOrder, Configuration } from "@little-worlds/schema";
import { useStore } from "zustand";
import { AttractionScene } from "../activities/AttractionScene.tsx";
import { MAP_DOCKS } from "../canals/docks.ts";
import { COPY } from "../copy.ts";
import { MapView } from "../map/MapView.tsx";
import { Figure } from "../villagers/Figure.tsx";
import { villager } from "../villagers/villagers.ts";
import { InvitationDialog } from "./InvitationDialog.tsx";
import { DecisionDialog, FinaleDialog, GatheringDialog } from "./MomentDialogs.tsx";
import type { Afternoon } from "./store.ts";
import { SoundToggle } from "../ui/SoundToggle.tsx";

/**
 * Day 1's afternoon on screen: the canal map, an attraction scene over it when docked, the
 * scheduled invitations, and the companions. No clock anywhere: time shows only as the sky
 * (guardrail D1 7).
 */
export function AfternoonView({
  afternoon,
  design,
  spotOrder,
  buttonOrder,
  opportunities,
  now,
  reducedMotion,
  debug,
  onFinish,
}: {
  afternoon: Afternoon;
  design: BoatDesign;
  spotOrder: readonly Configuration[];
  buttonOrder: ButtonOrder;
  opportunities: OpportunityTracker;
  now: () => number;
  reducedMotion: boolean;
  debug: boolean;
  /** After the lantern release. */
  onFinish: () => void;
}) {
  const s = afternoon.store;
  const scene = useStore(s, (st) => st.scene);
  const invitation = useStore(s, (st) => st.invitation);
  const farewell = useStore(s, (st) => st.farewell);
  const companions = useStore(s, (st) => st.companions);
  const daylight = useStore(s, (st) => Math.round(st.daylight() * 100) / 100);
  const decision = useStore(s, (st) => st.decision);
  const gathering = useStore(s, (st) => st.gathering);
  const floating = useStore(s, (st) => st.floating);
  const finale = useStore(s, (st) => st.finale);
  const toGathering = useStore(s, (st) => st.toGathering);
  // the game sails for the player (to the gathering, at sunset): no other destination meanwhile
  const sailingLocked = !!finale || toGathering;

  return (
    <main className="festival" data-testid="day-1" style={{ ["--daylight" as string]: daylight }}>
      <MapView
        boat={afternoon.boat}
        design={design}
        docks={MAP_DOCKS}
        reducedMotion={reducedMotion}
        hideDocks={scene !== null || sailingLocked}
        others={() => s.getState().others()}
        daylight={() => s.getState().daylight()}
        lanterns={() => s.getState().lanterns()}
        dusk={() => (s.getState().finale ? 1 : 0)}
        onDock={(dock, source) => {
          if (s.getState().finale || s.getState().toGathering) return;
          const b = afternoon.boat.getState();
          if (b.docked === dock && !b.voyage) s.getState().openScene(dock);
          else b.sailTo({ dock }, source);
        }}
      >
        {scene && (
          <AttractionScene
            key={scene.dock}
            afternoon={afternoon}
            spotOrder={spotOrder}
            opportunities={opportunities}
            now={now}
            reducedMotion={reducedMotion}
          />
        )}
      </MapView>
      {floating && (
        <div className="float-overlay" data-testid="floating" data-with={floating.with} role="status">
          <span className="float-lantern" aria-hidden="true" />
          <p className="intro-line">{COPY.floating}</p>
        </div>
      )}
      {finale && (finale.phase === "release" || finale.phase === "done") && (
        <div
          className="release"
          data-testid="release"
          data-phase={finale.phase}
          data-crowd={crowdSignature(s.getState().lanterns())}
          role="status"
        >
          <p className="intro-line">{COPY.release}</p>
          {finale.phase === "done" && (
            <button type="button" className="btn btn--primary" data-testid="finish" onClick={onFinish} autoFocus>
              {COPY.finish}
            </button>
          )}
        </div>
      )}
      {companions.length > 0 && !invitation && !finale && (
        <div className="companions" data-testid="companions">
          {companions.map((c) => (
            <Figure key={c.villagerId} color={villager(c.villagerId).color} testId={`with-${c.villagerId}`} />
          ))}
          <button type="button" className="btn" data-testid="go-on-alone" onClick={() => s.getState().goOnAlone()}>
            {COPY.goOnAlone}
          </button>
        </div>
      )}
      {farewell && (
        <div className="farewell" data-testid="farewell" aria-hidden="true">
          <Figure color={villager(farewell).color} emote="wave" />
        </div>
      )}
      {invitation && (
        <InvitationDialog
          key={invitation.inviteId}
          invitation={invitation}
          order={buttonOrder}
          opportunities={opportunities}
          onAnswer={(accepted) => s.getState().respond(accepted)}
        />
      )}
      {decision && (
        <DecisionDialog
          key={decision.decisionId}
          decision={decision}
          opportunities={opportunities}
          onSuggest={(i) => s.getState().suggest(i)}
        />
      )}
      {gathering && (
        <GatheringDialog gathering={gathering} opportunities={opportunities} onAnswer={(c) => s.getState().answerGathering(c)} />
      )}
      {finale?.phase === "choose" && (
        <FinaleDialog order={finale.order} opportunities={opportunities} onChoose={(p) => s.getState().chooseFinale(p)} />
      )}
      <div className="sound-corner">
        <SoundToggle />
      </div>
      {debug && (!finale || finale.phase === "release") && (
        <div className="festival-overlay">
          <button type="button" className="btn" data-testid="end-afternoon" onClick={() => s.getState().endNow()}>
            {COPY.endAfternoonDebug}
          </button>
        </div>
      )}
    </main>
  );
}

/** The other lanterns of the release, as text: equal for every participant (e2e check). */
function crowdSignature(lanterns: readonly { id: string; at: { x: number; y: number }; player: boolean }[]): string {
  return lanterns
    .filter((l) => !l.player)
    .map((l) => `${l.id}@${l.at.x.toFixed(3)},${l.at.y.toFixed(3)}`)
    .join(" ");
}
