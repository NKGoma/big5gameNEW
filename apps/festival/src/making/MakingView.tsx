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
import { DecisionDialog, FloatTestDialog } from "./MomentDialogs.tsx";
import { FloatScene } from "../lantern/FloatScene.tsx";
import type { Making } from "./store.ts";
import { SoundToggle } from "../ui/SoundToggle.tsx";
import { LanternHud } from "../lantern/LanternHud.tsx";
import { LANTERN_HEX } from "../boat/colors.ts";

/**
 * Phase A on screen (Lantern Night spec §2): the canal map, an attraction scene over it when
 * docked, the scheduled moments, and the companions. No clock anywhere: time shows only as the
 * evening sky (guardrail D1 7).
 */
export function MakingView({
  making,
  design,
  spotOrder,
  buttonOrder,
  opportunities,
  now,
  reducedMotion,
  debug,
  piecesRequired,
}: {
  making: Making;
  design: BoatDesign;
  spotOrder: readonly Configuration[];
  buttonOrder: ButtonOrder;
  opportunities: OpportunityTracker;
  now: () => number;
  reducedMotion: boolean;
  debug: boolean;
  piecesRequired: number;
}) {
  const s = making.store;
  const scene = useStore(s, (st) => st.scene);
  const invitation = useStore(s, (st) => st.invitation);
  const farewell = useStore(s, (st) => st.farewell);
  const companions = useStore(s, (st) => st.companions);
  const daylight = useStore(s, (st) => Math.round(st.daylight() * 100) / 100);
  const decision = useStore(s, (st) => st.decision);
  const ended = useStore(s, (st) => st.ended);
  const pieces = useStore(s, (st) => st.pieces.length + st.autoCompleted);
  const helped = useStore(s, (st) => st.autoCompleted > 0);
  const floatTest = useStore(s, (st) => st.floatTest);
  const floating = useStore(s, (st) => st.floating);
  const floated = useStore(s, (st) => st.floated);

  return (
    <main className="festival" data-testid="making" style={{ ["--daylight" as string]: daylight }}>
      <MapView
        boat={making.boat}
        design={design}
        docks={MAP_DOCKS}
        reducedMotion={reducedMotion}
        hideDocks={scene !== null || ended || floating !== null}
        others={() => s.getState().others()}
        daylight={() => s.getState().daylight()}
        onDock={(dock, source) => {
          if (s.getState().ended || s.getState().floating) return; // the bell rang (the boat sails by itself), or the lantern floats
          const b = making.boat.getState();
          if (b.docked === dock && !b.voyage) s.getState().openScene(dock);
          else b.sailTo({ dock }, source);
        }}
      >
        {scene && (
          <AttractionScene
            key={scene.dock}
            making={making}
            spotOrder={spotOrder}
            opportunities={opportunities}
            now={now}
            reducedMotion={reducedMotion}
          />
        )}
        {floating && (
          <FloatScene
            withWhom={floating.with}
            pieces={pieces}
            required={piecesRequired}
            color={LANTERN_HEX[design.lanternColor]}
            reducedMotion={reducedMotion}
          />
        )}
      </MapView>
      {ended && (
        <p className="cargo-strip" data-testid="bell" role="status">
          {COPY.bell}
          {helped && (
            <span className="lantern-help" data-testid="lantern-help">
              {" "}
              {COPY.lanternHelp}
            </span>
          )}
        </p>
      )}
      <LanternHud
        count={pieces}
        required={piecesRequired}
        color={LANTERN_HEX[design.lanternColor]}
        reducedMotion={reducedMotion}
        floated={floated}
      />
      {companions.length > 0 && !invitation && !ended && !floating && (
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
      {floatTest && (
        <FloatTestDialog
          floatTest={floatTest}
          opportunities={opportunities}
          onAnswer={(choice) => s.getState().answerFloatTest(choice)}
        />
      )}
      <div className="sound-corner">
        <SoundToggle />
      </div>
      {debug && !ended && (
        <div className="festival-overlay festival-overlay--above-hud">
          <button type="button" className="btn" data-testid="end-making" onClick={() => s.getState().endNow()}>
            {COPY.endMakingDebug}
          </button>
        </div>
      )}
    </main>
  );
}
