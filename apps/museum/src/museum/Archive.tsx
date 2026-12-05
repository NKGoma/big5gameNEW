import { useDraggable, useDroppable } from "@dnd-kit/core";
import { useEffect, useRef, type MouseEvent } from "react";
import { useApp, useArtworkLabel, useMeasurement } from "../config/AppContext.tsx";
import { useMuseum } from "./MuseumContext.tsx";

/** A thumbnail counts as seen when at least this share of it is in view. */
const VISIBLE_RATIO = 0.5;

interface ArchiveProps {
  onOpenArtwork: (id: string) => void;
}

/**
 * The archive drawer: all 24 thumbnails in the participant's archive order, which never
 * changes. Every thumbnail has the same size and treatment; the "on display" mark and the
 * favorite heart look the same for every artwork. No counters, no badges, no "new" markers.
 *
 * On desktop all 24 fit without scrolling (6 × 4), so opening the archive shows every artwork.
 * While it is open, an IntersectionObserver logs `thumb_visible` the first time each thumbnail
 * is at least half inside the viewport (and the grid's scroll area). Logging only: nothing in
 * the game reacts to it.
 */
export function Archive({ onOpenArtwork }: ArchiveProps) {
  const { order } = useApp();
  const open = useMuseum((s) => s.archiveOpen);
  const seen = useMuseum((s) => s.archiveSeen);
  const setOpen = useMuseum((s) => s.setArchiveOpen);
  const { setNodeRef, isOver } = useDroppable({ id: "archive" });
  const session = useMeasurement();
  const gridRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const grid = gridRef.current;
    if (!open || !grid || typeof IntersectionObserver === "undefined") return;
    // The callback is the logging handler; the session ignores repeats, so a second observer
    // (an effect run twice) cannot log twice.
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = (e.target as HTMLElement).dataset.artwork;
          if (id && e.isIntersecting && e.intersectionRatio >= VISIBLE_RATIO) session.thumbVisible(id);
        }
      },
      { threshold: VISIBLE_RATIO },
    );
    for (const el of grid.querySelectorAll<HTMLElement>("[data-artwork]")) io.observe(el);
    return () => io.disconnect();
  }, [open, session]);

  return (
    <>
      <button
        type="button"
        className={`archive-handle ${open ? "is-open" : ""} ${seen ? "" : "is-glowing"}`}
        aria-expanded={open}
        aria-controls="archive-drawer"
        onClick={() => setOpen(!open)}
        data-testid="archive-handle"
      >
        <span className="archive-handle-knob" aria-hidden="true" />
        <span>Archive</span>
      </button>
      <aside
        id="archive-drawer"
        ref={setNodeRef}
        className={`archive ${open ? "is-open" : ""} ${isOver ? "is-over" : ""}`}
        aria-label="Archive"
        aria-hidden={!open}
        data-testid="archive"
        {...(open ? {} : ({ inert: "" } as Record<string, string>))}
      >
        <header className="archive-head">
          <h2>Archive</h2>
          <button type="button" className="icon-btn icon-btn--small" aria-label="Close archive" onClick={() => setOpen(false)}>
            ×
          </button>
        </header>
        <ul className="thumb-grid" ref={gridRef}>
          {order.map((id) => (
            <li key={id}>
              <Thumb id={id} onOpen={() => onOpenArtwork(id)} />
            </li>
          ))}
        </ul>
      </aside>
    </>
  );
}

function Thumb({ id, onOpen }: { id: string; onOpen: () => void }) {
  const { byId, assetUrl } = useApp();
  const label = useArtworkLabel();
  const favorite = useMuseum((s) => s.favorites.includes(id));
  const displayed = useMuseum((s) => s.wall.includes(id));
  const toggleFavorite = useMuseum((s) => s.toggleFavorite);
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: `thumb:${id}`, data: { kind: "thumb", id } });
  const art = byId.get(id);
  if (!art) return null;

  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    toggleFavorite(id, "thumb");
  };

  const name = [label(id), favorite ? "favorite" : null, displayed ? "on display" : null].filter(Boolean).join(", ");
  return (
    <button
      ref={setNodeRef}
      type="button"
      className={`thumb ${isDragging ? "is-dragging" : ""}`}
      aria-label={name}
      onClick={onOpen}
      onContextMenu={onContextMenu}
      data-testid="thumb"
      data-artwork={id}
      {...listeners}
    >
      <img src={assetUrl(art.thumb)} alt="" width={art.width} height={art.height} draggable={false} loading="eager" />
      {favorite && (
        <span className="thumb-heart" aria-hidden="true">
          ♥
        </span>
      )}
      {displayed && <span className="thumb-displayed" aria-hidden="true" title="On display" />}
    </button>
  );
}

export function ThumbGhost({ id }: { id: string }) {
  const { byId, assetUrl } = useApp();
  const art = byId.get(id);
  if (!art) return null;
  return (
    <div className="thumb thumb--ghost">
      <img src={assetUrl(art.thumb)} alt="" width={art.width} height={art.height} draggable={false} />
    </div>
  );
}
