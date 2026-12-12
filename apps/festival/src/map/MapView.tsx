import type { BoatDesign, DockId } from "@little-worlds/schema";
import { useEffect, useRef, type ReactNode } from "react";
import { useStore } from "zustand";
import type { BoatStore } from "../canals/boat.ts";
import { DOCK_LABELS, docksAlphabetical } from "../canals/docks.ts";
import { COPY } from "../copy.ts";
import { MAP_HEIGHT, nodePoint, snapToCanal, type Point } from "../canals/graph.ts";
import { cue } from "../ui/audio.ts";
import { PixiStage } from "./PixiStage.tsx";
import type { MapSceneDeps } from "./drawMap.ts";

/** How far from a canal a tap on the map still counts as a tap on the water (map units). */
export const TAP_TOLERANCE = 0.035;

const pct = (p: Point) => ({ left: `${p.x * 100}%`, top: `${(p.y / MAP_HEIGHT) * 100}%` });

/**
 * The canal map (PRD §4.2–4.3): the PixiJS canvas for water and boats, with the docks as plain
 * buttons over it, in alphabetical order (the keyboard list of destinations). A click with the
 * pointer is a "tap"; Enter or Space on a focused dock is "keyboard". Taps on the water sail to
 * the nearest canal point.
 */
export function MapView({
  boat,
  design,
  docks,
  onDock,
  others,
  daylight,
  lanterns,
  dusk,
  reducedMotion,
  hideDocks = false,
  labels = DOCK_LABELS,
  marked = null,
  lit,
  boatAt,
  children,
}: {
  boat: BoatStore;
  design: BoatDesign;
  docks: readonly DockId[];
  /** A dock chosen: sail there, or open it if the boat is already there. */
  onDock: (dock: DockId, source: "tap" | "keyboard") => void;
  others?: MapSceneDeps["others"];
  daylight?: MapSceneDeps["daylight"];
  lanterns?: MapSceneDeps["lanterns"];
  dusk?: MapSceneDeps["dusk"];
  reducedMotion: boolean;
  /** While a scene covers the map, its dock buttons leave the Tab order. */
  hideDocks?: boolean;
  /** Dock names (after the bell the railway dock is the treasurer's boat). */
  labels?: Record<DockId, string>;
  /** A dock to show as the destination (phase C: where the crate aboard goes). */
  marked?: DockId | null;
  /** Phase C: the docks lit so far (they glow on the map; spec §4). */
  lit?: readonly DockId[];
  /** Overrides where the player's boat is drawn (the parade), read every frame. */
  boatAt?: () => Point | null;
  children?: ReactNode;
}) {
  const docked = useStore(boat, (s) => s.docked);
  const covered = useRef(hideDocks);
  covered.current = hideDocks;
  const litRef = useRef(lit);
  litRef.current = lit;
  const boatOverride = useRef(boatAt);
  boatOverride.current = boatAt;
  const sailing = useStore(boat, (s) => s.voyage?.dock ?? (s.voyage ? "canal" : null));
  // the same soft sound on mooring at any dock (sound only: nothing is logged here)
  const moored = useRef(docked);
  useEffect(() => {
    if (docked && docked !== moored.current) cue("arrive");
    moored.current = docked;
  }, [docked]);
  const where =
    sailing === "canal"
      ? COPY.sailingOn
      : sailing
        ? COPY.sailingTo(labels[sailing as DockId])
        : docked
          ? COPY.mooredAt(labels[docked])
          : "";

  const setup: Parameters<typeof PixiStage>[0]["setup"] = (app) => {
    let dispose: (() => void) | null = null;
    let gone = false;
    void import("./drawMap.ts").then(({ drawMap }) => {
      if (gone) return;
      dispose = drawMap(app, {
        design,
        openDocks: docks,
        boat: () => boatOverride.current?.() ?? boat.getState().position(),
        others,
        daylight,
        lanterns,
        dusk,
        lit: lit ? () => litRef.current ?? [] : undefined,
        reducedMotion,
        onWaterTap: (p) => {
          if (covered.current) return; // a scene is open over the map
          const hit = snapToCanal(p, TAP_TOLERANCE);
          if (hit) boat.getState().sailTo({ point: hit.loc }, "tap");
        },
      });
    });
    return () => {
      gone = true;
      dispose?.();
    };
  };

  return (
    <div className="map-frame" data-testid="map" data-docked={docked ?? ""} data-sailing={sailing ?? ""}>
      <PixiStage className="map-stage" label="The canals of the village" setup={setup} />
      <p className="visually-hidden" role="status" data-testid="where">
        {where}
      </p>
      <nav className="map-docks" aria-label="Destinations" hidden={hideDocks}>
        <ul>
          {docksAlphabetical(docks, labels).map((d) => (
            <li key={d} className="map-dock" style={pct(nodePoint(d))}>
              <button
                type="button"
                className={`dock-btn ${docked === d ? "is-here" : ""} ${marked === d ? "is-marked" : ""}`}
                data-testid={`dock-${d}`}
                data-marked={marked === d ? "true" : undefined}
                data-lit={lit?.includes(d) ? "true" : undefined}
                aria-current={docked === d ? "location" : undefined}
                onClick={(e) => onDock(d, e.detail === 0 ? "keyboard" : "tap")}
              >
                {labels[d]}
                {marked === d && <span className="visually-hidden">{" (deliver here)"}</span>}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </div>
  );
}
