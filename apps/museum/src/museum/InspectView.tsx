import { SLOT_COUNT } from "@little-worlds/schema";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";
import { useApp, useArtworkLabel } from "../config/AppContext.tsx";
import { ZoomableImage } from "../ui/ZoomableImage.tsx";
import { SlotFramePicker } from "./CustomizePanel.tsx";
import { useMuseum } from "./MuseumContext.tsx";
import type { PlaceSource } from "./store.ts";

interface Props {
  id: string;
  onNavigate: (id: string) => void;
  onClose: () => void;
  /** Called after a placement/removal; the view closes so the wall is visible. */
  onPlaced: () => void;
}

/**
 * Full-screen inspect view: the artwork at full resolution on a neutral background, zoom/pan,
 * favorite, place on wall (slot picker), previous/next in archive order, Escape to close.
 */
export function InspectView({ id, onNavigate, onClose, onPlaced }: Props) {
  const { byId, order, assetUrl } = useApp();
  const label = useArtworkLabel();
  const favorite = useMuseum((s) => s.favorites.includes(id));
  const slot = useMuseum((s) => s.wall.indexOf(id));
  const toggleFavorite = useMuseum((s) => s.toggleFavorite);
  const remove = useMuseum((s) => s.remove);
  const [picking, setPicking] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const art = byId.get(id);
  const idx = order.indexOf(id);
  const prev = idx > 0 ? order[idx - 1] : undefined;
  const next = idx < order.length - 1 ? order[idx + 1] : undefined;

  useEffect(() => {
    setPicking(false);
  }, [id]);

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      if (picking) setPicking(false);
      else onClose();
      return;
    }
    if (picking) return;
    if (e.key === "ArrowLeft" && prev && !(e.target instanceof HTMLButtonElement && e.target.closest(".slot-picker")))
      onNavigate(prev);
    if (e.key === "ArrowRight" && next && !(e.target instanceof HTMLButtonElement && e.target.closest(".slot-picker")))
      onNavigate(next);
  };

  if (!art) return null;
  const displayed = slot !== -1;

  return (
    <div
      className="inspect"
      role="dialog"
      aria-modal="true"
      aria-label={label(id)}
      ref={dialogRef}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      data-testid="inspect"
      data-artwork={id}
    >
      <div className="inspect-top">
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose} data-testid="inspect-close">
          ×
        </button>
      </div>
      <div className="inspect-stage">
        <button
          type="button"
          className="icon-btn inspect-arrow inspect-arrow--prev"
          aria-label="Previous artwork"
          disabled={!prev}
          onClick={() => prev && onNavigate(prev)}
        >
          ‹
        </button>
        <ZoomableImage
          artworkId={id}
          src={assetUrl(art.image)}
          alt={label(id)}
          width={art.width}
          height={art.height}
          className="inspect-image"
          style={{ "--r": art.width / art.height } as CSSProperties}
        />
        <button
          type="button"
          className="icon-btn inspect-arrow inspect-arrow--next"
          aria-label="Next artwork"
          disabled={!next}
          onClick={() => next && onNavigate(next)}
        >
          ›
        </button>
      </div>
      <div className="inspect-actions">
        <button
          type="button"
          className={`btn btn--chip ${favorite ? "is-on" : ""}`}
          aria-pressed={favorite}
          onClick={() => toggleFavorite(id, "inspect")}
          data-testid="favorite"
        >
          <span aria-hidden="true">{favorite ? "♥" : "♡"}</span> Favorite
        </button>
        <button type="button" className="btn btn--chip" onClick={() => setPicking(true)} data-testid="place">
          {displayed ? "Move on wall" : "Place on wall"}
        </button>
        {displayed && (
          <button
            type="button"
            className="btn btn--chip"
            onClick={() => {
              remove(slot);
              onPlaced();
            }}
            data-testid="remove"
          >
            Take down
          </button>
        )}
        {displayed && <SlotFramePicker slot={slot} />}
      </div>
      {picking && <SlotPicker artworkId={id} onCancel={() => setPicking(false)} onDone={onPlaced} />}
    </div>
  );
}

/**
 * Choose a wall slot. Arrow keys move between slots, Enter/Space chooses (source "keyboard");
 * a pointer tap chooses with source "tap".
 */
function SlotPicker({ artworkId, onCancel, onDone }: { artworkId: string; onCancel: () => void; onDone: () => void }) {
  const { byId, assetUrl } = useApp();
  const label = useArtworkLabel();
  const wall = useMuseum((s) => s.wall);
  const place = useMuseum((s) => s.place);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = wall.indexOf(artworkId);

  useEffect(() => {
    const first = wall.findIndex((x) => x === null);
    refs.current[first === -1 ? 0 : first]?.focus();
    // focus once when the picker opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const choose = (slot: number, source: PlaceSource) => {
    place(artworkId, slot, source);
    onDone();
  };

  const onKeyDown = (e: KeyboardEvent, i: number) => {
    const move = (j: number) => {
      e.preventDefault();
      e.stopPropagation();
      refs.current[(j + SLOT_COUNT) % SLOT_COUNT]?.focus();
    };
    if (e.key === "ArrowRight" || e.key === "ArrowDown") move(i + 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") move(i - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(SLOT_COUNT - 1);
  };

  return (
    <div className="slot-picker" role="group" aria-label="Choose a place on the wall" data-testid="slot-picker">
      <p className="slot-picker-title" aria-hidden="true">
        Choose a place on the wall
      </p>
      <div className="slot-picker-row">
        {wall.map((occupant, i) => {
          const art = occupant ? byId.get(occupant) : undefined;
          return (
            <button
              key={i}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              className={`picker-slot ${occupant ? "is-filled" : ""} ${i === current ? "is-current" : ""}`}
              aria-label={`Wall slot ${i + 1}, ${occupant ? label(occupant) : "empty"}`}
              aria-current={i === current ? "true" : undefined}
              onKeyDown={(e) => onKeyDown(e, i)}
              // detail === 0: the click came from the keyboard (Enter/Space)
              onClick={(e: MouseEvent) => choose(i, e.detail === 0 ? "keyboard" : "tap")}
              data-slot={i}
            >
              {art ? (
                <img src={assetUrl(art.thumb)} alt="" draggable={false} />
              ) : (
                <span className="picker-empty" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>
      <button type="button" className="btn btn--quiet" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}
