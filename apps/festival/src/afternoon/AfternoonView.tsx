import type { OpportunityTracker } from "@little-worlds/measurement";
import type { BoatDesign, ButtonOrder, Configuration } from "@little-worlds/schema";
import { useStore } from "zustand";
import { AttractionScene } from "../activities/AttractionScene.tsx";
import { OPEN_DOCKS } from "../canals/docks.ts";
import { COPY } from "../copy.ts";
import { MapView } from "../map/MapView.tsx";
import { Figure } from "../villagers/Figure.tsx";
import { villager } from "../villagers/villagers.ts";
import { InvitationDialog } from "./InvitationDialog.tsx";
import type { Afternoon } from "./store.ts";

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
}: {
  afternoon: Afternoon;
  design: BoatDesign;
  spotOrder: readonly Configuration[];
  buttonOrder: ButtonOrder;
  opportunities: OpportunityTracker;
  now: () => number;
  reducedMotion: boolean;
  debug: boolean;
}) {
  const s = afternoon.store;
  const scene = useStore(s, (st) => st.scene);
  const invitation = useStore(s, (st) => st.invitation);
  const farewell = useStore(s, (st) => st.farewell);
  const companions = useStore(s, (st) => st.companions);
  const daylight = useStore(s, (st) => Math.round(st.daylight() * 100) / 100);

  return (
    <main className="festival" data-testid="day-1" style={{ ["--daylight" as string]: daylight }}>
      <MapView
        boat={afternoon.boat}
        design={design}
        docks={OPEN_DOCKS}
        reducedMotion={reducedMotion}
        hideDocks={scene !== null}
        others={() => s.getState().others()}
        daylight={() => s.getState().daylight()}
        onDock={(dock, source) => {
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
      {companions.length > 0 && !invitation && (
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
      {debug && (
        <div className="festival-overlay">
          <button type="button" className="btn" data-testid="end-afternoon" onClick={() => s.getState().endNow()}>
            {COPY.endAfternoonDebug}
          </button>
        </div>
      )}
    </main>
  );
}
