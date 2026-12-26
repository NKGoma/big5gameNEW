import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useRef, useState } from "react";
import { useArtworkLabel, useMeasurement } from "../config/AppContext.tsx";
import { sfx } from "../ui/audio.ts";
import { Dialog } from "@little-worlds/ui-kit";
import { SoundToggle } from "../ui/SoundToggle.tsx";
import { Archive, ThumbGhost } from "./Archive.tsx";
import { CustomizePanel } from "./CustomizePanel.tsx";
import { InspectView } from "./InspectView.tsx";
import { useMuseum } from "./MuseumContext.tsx";
import { Painting } from "./Painting.tsx";
import { Room } from "./Room.tsx";

type DragData = { kind: "thumb"; id: string } | { kind: "wall"; id: string; slot: number };

// Prefer the droppable under the pointer; fall back to overlap (touch).
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : rectIntersection(args);
};

/**
 * The museum-building phase (Modes B and C): room with six slots, archive drawer, inspect view,
 * drag/tap/keyboard placement, "Fill for me", customization and "Open museum".
 */
export function MuseumBuilder({ onOpened }: { onOpened: () => void }) {
  const session = useMeasurement();
  const settings = useMuseum((s) => s.settings);
  const place = useMuseum((s) => s.place);
  const swap = useMuseum((s) => s.swap);
  const remove = useMuseum((s) => s.remove);
  const autofill = useMuseum((s) => s.autofill);
  const openMuseum = useMuseum((s) => s.openMuseum);
  const archiveOpen = useMuseum((s) => s.archiveOpen);
  const setArchiveOpen = useMuseum((s) => s.setArchiveOpen);
  const [inspect, setInspect] = useState<string | null>(null);
  const [dragging, setDragging] = useState<DragData | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const returnFocus = useRef<HTMLElement | null>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
  );

  const openInspect = (id: string, source: "thumb" | "slot") => {
    returnFocus.current = document.activeElement as HTMLElement | null;
    session.viewing.open(id, source);
    sfx("open");
    setInspect(id);
  };
  const navigate = (id: string) => {
    session.viewing.open(id, "arrow");
    setInspect(id);
  };
  const closeInspect = () => {
    session.viewing.close();
    sfx("close");
    setInspect(null);
    // after re-render, when the background is no longer inert
    const el = returnFocus.current;
    window.setTimeout(() => el?.focus?.(), 0);
  };
  const afterPlace = () => {
    session.viewing.close();
    sfx("place");
    setInspect(null);
  };

  const onDragStart = (e: DragStartEvent) => setDragging((e.active.data.current as DragData | undefined) ?? null);
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const data = e.active.data.current as DragData | undefined;
    const over = e.over?.id;
    if (!data || over === undefined) return;
    if (typeof over === "string" && over.startsWith("slot:")) {
      const slot = Number(over.slice(5));
      if (data.kind === "thumb") place(data.id, slot, "drag");
      else if (data.slot !== slot) swap(data.slot, slot);
      else return;
      sfx("place");
    } else if (over === "archive" && data.kind === "wall") {
      remove(data.slot);
      sfx("place");
    }
  };

  const confirmOpen = (confirmed: boolean) => {
    session.logger.log("open_confirm", { confirmed });
    setConfirming(false);
    if (!confirmed) return;
    openMuseum();
    sfx("door");
    onOpened();
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragging(null)}
      accessibility={{ restoreFocus: false }}
    >
      <main
        className={`builder ${archiveOpen ? "archive-is-open" : ""}`}
        data-testid="museum-builder"
        // While a modal is open the rest of the screen is inert: focus stays in the modal.
        {...(inspect || confirming ? ({ inert: "", "aria-hidden": "true" } as Record<string, string>) : {})}
      >
        <nav className="toolbar" aria-label="Museum">
          <button
            type="button"
            className="btn btn--tool"
            onClick={() => {
              autofill("button");
              sfx("place");
            }}
            data-testid="fill"
          >
            Fill for me
          </button>
          <button
            type="button"
            className="btn btn--tool"
            aria-expanded={customizing}
            onClick={() => setCustomizing(!customizing)}
            data-testid="customize"
          >
            Customize
          </button>
          <SoundToggle />
          <button type="button" className="btn btn--tool btn--door" onClick={() => setConfirming(true)} data-testid="open-museum">
            Open museum
          </button>
        </nav>

        <div className="builder-stage">
          <Room
            settings={settings}
            renderSlot={(i) => (
              <EditSlot slot={i} onOpen={(id) => openInspect(id, "slot")} onEmpty={() => setArchiveOpen(true)} />
            )}
          />
          {customizing && <CustomizePanel onClose={() => setCustomizing(false)} />}
        </div>

        <Archive onOpenArtwork={(id) => openInspect(id, "thumb")} />
      </main>

      <DragOverlay dropAnimation={null}>{dragging ? <ThumbGhost id={dragging.id} /> : null}</DragOverlay>

      {inspect && <InspectView id={inspect} onNavigate={navigate} onClose={closeInspect} onPlaced={afterPlace} />}

      {confirming && (
        <Dialog title="Open your museum?" onCancel={() => confirmOpen(false)}>
          <div className="actions actions--center">
            <button type="button" className="btn btn--primary" onClick={() => confirmOpen(true)} data-testid="confirm-open">
              Open
            </button>
            <button type="button" className="btn" onClick={() => confirmOpen(false)} data-testid="confirm-not-yet">
              Not yet
            </button>
          </div>
        </Dialog>
      )}
    </DndContext>
  );
}

function EditSlot({ slot, onOpen, onEmpty }: { slot: number; onOpen: (id: string) => void; onEmpty: () => void }) {
  const id = useMuseum((s) => s.wall[slot] ?? null);
  const frame = useMuseum((s) => s.settings.frames[slot] ?? "thin-black");
  const hasPlaced = useMuseum((s) => s.hasPlaced);
  const firstEmpty = useMuseum((s) => s.wall.indexOf(null));
  const label = useArtworkLabel();
  const reduce = useReducedMotion();
  const { setNodeRef, isOver } = useDroppable({ id: `slot:${slot}` });
  const drag = useDraggable({ id: `wall:${slot}`, data: { kind: "wall", id: id ?? "", slot }, disabled: id === null });

  return (
    <div
      ref={setNodeRef}
      className={`slot ${id ? "is-filled" : "is-empty"} ${isOver ? "is-over" : ""} ${!hasPlaced && firstEmpty === slot ? "is-shimmer" : ""}`}
      data-testid="slot"
      data-slot={slot}
      data-artwork={id ?? ""}
    >
      <AnimatePresence initial={false}>
        {id ? (
          <motion.button
            key={id}
            ref={drag.setNodeRef}
            type="button"
            className={`slot-painting ${drag.isDragging ? "is-dragging" : ""}`}
            aria-label={`Wall slot ${slot + 1}, ${label(id)}`}
            onClick={() => onOpen(id)}
            {...drag.listeners}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -14, scale: 0.94 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.96 }}
            transition={reduce ? { duration: 0.15 } : { type: "spring", stiffness: 420, damping: 22, mass: 0.7 }}
          >
            <Painting id={id} frame={frame} />
          </motion.button>
        ) : (
          <motion.button
            key="empty"
            type="button"
            className="slot-empty"
            aria-label={`Wall slot ${slot + 1}, empty`}
            onClick={onEmpty}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
