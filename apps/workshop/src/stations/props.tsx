import { useDraggable } from "@dnd-kit/core";
import type { Tin } from "@little-worlds/schema";
import { useStore } from "zustand";
import { ScrapArt, TinArt } from "../art/PropArt.tsx";
import { tinLabel } from "../projects/projects.ts";
import { BIN, TIN_SPOTS } from "./layout.ts";
import type { StationStore } from "./store.ts";
import type { ScrapLoc } from "./types.ts";

/** A tin on the shelf: click the lid to open or close it. Closing looks and sounds like opening. */
export function TinOnShelf({ tin, store, pulse }: { tin: Tin; store: StationStore; pulse: boolean }) {
  const open = useStore(store, (s) => s.tins[tin]);
  const project = useStore(store, (s) => s.project);
  const spot = TIN_SPOTS[tin];
  const label = tinLabel(tin, project.fasteners);
  return (
    <button
      type="button"
      className={`item tin ${pulse ? "is-pulsing" : ""}`}
      style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
      aria-label={label}
      aria-pressed={open}
      data-testid={`tin-${tin}`}
      data-open={open}
      onClick={() => store.getState().toggleTin(tin)}
    >
      <TinArt tin={tin} open={open} contents={tin === "paint" ? "paint" : project.fasteners} paintHex={project.colors[0]?.hex} />
    </button>
  );
}

export function ScrapPiece({ id, loc, hidden, onMenu }: { id: number; loc: ScrapLoc; hidden: boolean; onMenu: () => void }) {
  const { setNodeRef, listeners } = useDraggable({ id: `scrap:${id}`, data: { kind: "scrap", id } });
  return (
    <button
      ref={setNodeRef}
      type="button"
      className={`item scrap ${hidden ? "is-lifted" : ""}`}
      style={{ left: `${loc.x}%`, top: `${loc.y}%` }}
      aria-label="Wood scrap"
      aria-haspopup="menu"
      data-testid="scrap"
      data-scrap={id}
      data-at={loc.at}
      onClick={onMenu}
      {...listeners}
    >
      <ScrapArt variant={id} />
    </button>
  );
}

/** Scraps in the bin: a plain pile, no count shown (guardrail 5). */
export function PropsBin({ store }: { store: StationStore }) {
  const scraps = useStore(store, (s) => s.scraps);
  const inBin = scraps.filter((x) => x.loc.at === "bin").map((x) => x.id);
  return (
    <div
      className="bin-pile"
      style={{ left: `${BIN.x}%`, top: `${BIN.y}%`, width: `${BIN.w}%`, height: `${BIN.h}%` }}
      aria-hidden="true"
    >
      {inBin.map((id, i) => (
        <span
          key={id}
          className="bin-scrap"
          style={{ left: `${18 + ((i * 37) % 56)}%`, top: `${8 + (i % 3) * 4}%`, rotate: `${((i * 47) % 60) - 30}deg` }}
        >
          <ScrapArt variant={id} />
        </span>
      ))}
    </div>
  );
}
