import type { BoatDesign, DockId } from "@little-worlds/schema";
import { useEffect, useRef } from "react";
import { useStore } from "zustand";
import type { OpportunityTracker } from "@little-worlds/measurement";
import { LANTERN_HEX } from "../boat/colors.ts";
import { LanternArt } from "../lantern/LanternHud.tsx";
import { FinaleDialog } from "./FinaleDialog.tsx";
import { DOCK_LABELS, MAP_DOCKS } from "../canals/docks.ts";
import { COPY } from "../copy.ts";
import { MapView } from "../map/MapView.tsx";
import { PARADE_SIGNATURE, type Deliveries } from "./deliveries.ts";
import { TRADING_DOCK, tripSeconds } from "./menus.ts";
import { SoundToggle } from "../ui/SoundToggle.tsx";

/** Evening dock names: the railway dock is the treasurer's boat. */
export const EVENING_LABELS: Record<DockId, string> = { ...DOCK_LABELS, [TRADING_DOCK]: COPY.tradingDock };

/**
 * Day 2's deliveries on the canal map (PRD §6.4) and the lantern parade (§6.6). The menu is a
 * plain panel, not a dialog: the player may sail away and come back to it. Self and other crates
 * look and behave the same; only their words differ.
 */
export function DeliveriesView({
  deliveries,
  design,
  cargoSpeedFactor,
  opportunities,
  lanternPieces,
  piecesRequired,
  reducedMotion,
  debug,
  onFinish,
}: {
  deliveries: Deliveries;
  design: BoatDesign;
  cargoSpeedFactor: number;
  opportunities: OpportunityTracker;
  /** The finished lantern's pieces (it floats in the parade). */
  lanternPieces: number;
  piecesRequired: number;
  reducedMotion: boolean;
  debug: boolean;
  /** After the parade: the summary, with the tokens delivered. */
  onFinish: (tokens: { self: number; other: number }) => void;
}) {
  const s = deliveries.store;
  const phase = useStore(s, (st) => st.phase);
  const menu = useStore(s, (st) => st.menu);
  const cargo = useStore(s, (st) => st.cargo);
  const resting = useStore(s, (st) => st.resting);
  const delivered = useStore(s, (st) => st.delivered);
  const finale = useStore(s, (st) => st.finale);
  const lit = useStore(s, (st) => st.lit);
  const allLit = useStore(s, (st) => st.allLit);
  const menuIndex = useStore(s, (st) => st.menuIndex);
  const docked = useStore(deliveries.boat, (b) => (b.voyage ? null : b.docked));
  const showMenu = phase === "deliveries" && !!menu && docked === TRADING_DOCK;
  const title = useRef<HTMLHeadingElement>(null);
  const menuKey = showMenu ? `${menu.menuId}:${menu.shownAt}` : "";
  useEffect(() => {
    if (menuKey) title.current?.focus();
  }, [menuKey]);

  return (
    <main className="festival" data-testid="delivery" data-phase={phase}>
      <MapView
        boat={deliveries.boat}
        design={design}
        docks={MAP_DOCKS}
        labels={EVENING_LABELS}
        marked={cargo?.crate.dockId ?? null}
        lit={allLit ? MAP_DOCKS : lit}
        reducedMotion={reducedMotion}
        hideDocks={phase !== "deliveries" || !!resting}
        others={() => s.getState().others()}
        daylight={() => s.getState().daylight()}
        dusk={() => (s.getState().phase === "deliveries" ? 0 : 1)}
        boatAt={() => s.getState().paradeBoat(reducedMotion)}
        onDock={(dock, source) => {
          if (s.getState().phase !== "deliveries" || s.getState().resting) return;
          deliveries.boat.getState().sailTo({ dock }, source);
        }}
      />
      {showMenu && (
        <section className="cargo-menu" data-testid="menu" data-menu={menu.menuId} aria-labelledby="menu-title">
          {menuIndex === 0 && (
            <p className="cargo-menu-intro" data-testid="delivery-intro">
              {COPY.deliveryIntro}
            </p>
          )}
          <h2 id="menu-title" ref={title} tabIndex={-1} className="cargo-menu-title">
            {COPY.menuTitle}
          </h2>
          <p className="cargo-menu-hint">{COPY.menuHint}</p>
          <ul className="cargo-crates">
            {menu.crates.map((c, k) => (
              <li key={c.crateId}>
                <button
                  type="button"
                  className="cargo-crate"
                  data-testid={`crate-${k}`}
                  data-crate={c.crateId}
                  data-beneficiary={c.beneficiary}
                  data-distance={c.distance}
                  data-tokens={c.tokens}
                  onClick={() => s.getState().choose(c.crateId)}
                >
                  <span className="crate-box" aria-hidden="true" />
                  <span className="crate-who">{COPY.crateFor[c.beneficiary]}</span>
                  <span className="crate-tokens">{COPY.crateTokens(c.tokens)}</span>
                  <span className="crate-trip">
                    {COPY.crateTrip(EVENING_LABELS[c.dockId], COPY.distance[c.distance], tripSeconds(c.dockId, cargoSpeedFactor))}
                  </span>
                </button>
              </li>
            ))}
            <li>
              <button
                type="button"
                className="cargo-crate cargo-crate--rest"
                data-testid="rest"
                onClick={() => s.getState().choose("rest")}
              >
                <span className="crate-who">{COPY.rest}</span>
                <span className="crate-trip">{COPY.restTime}</span>
              </button>
            </li>
          </ul>
        </section>
      )}
      {cargo && phase === "deliveries" && (
        <p className="cargo-strip" data-testid="cargo" data-dock={cargo.crate.dockId} role="status">
          <span className="crate-box crate-box--small" aria-hidden="true" />
          {COPY.cargoAboard(EVENING_LABELS[cargo.crate.dockId])}
        </p>
      )}
      {delivered && phase === "deliveries" && (
        <p className="delivered-note" data-testid="delivered" role="status">
          {COPY.delivered}
        </p>
      )}
      {resting && (
        <div className="float-overlay" data-testid="resting" role="status">
          <span className="float-lantern" aria-hidden="true" />
          <p className="intro-line">{COPY.resting}</p>
        </div>
      )}
      {finale && <FinaleDialog finale={finale} opportunities={opportunities} onAnswer={(p) => s.getState().answerFinale(p)} />}
      {phase === "finale" && (
        <p className="cargo-strip" data-testid="all-lit" role="status">
          {COPY.villagersLight}
        </p>
      )}
      {(phase === "parade" || phase === "done") && (
        <div className="release" data-testid="parade" data-phase={phase} data-parade={PARADE_SIGNATURE} role="status">
          <span className={`parade-lantern ${reducedMotion ? "" : "float-bob"}`} data-testid="parade-lantern" aria-hidden="true">
            <LanternArt count={lanternPieces} required={piecesRequired} color={LANTERN_HEX[design.lanternColor]} />
          </span>
          <p className="intro-line">{COPY.parade}</p>
          {phase === "done" && (
            <button
              type="button"
              className="btn btn--primary"
              data-testid="parade-done"
              onClick={() => onFinish(s.getState().tokens)}
              autoFocus
            >
              {COPY.continue}
            </button>
          )}
        </div>
      )}
      <div className="sound-corner">
        <SoundToggle />
      </div>
      {debug && phase !== "done" && (
        <div className="festival-overlay">
          <button type="button" className="btn" data-testid="end-deliveries" onClick={() => s.getState().endNow()}>
            {COPY.sunsetDebug}
          </button>
        </div>
      )}
    </main>
  );
}
