import { SLOT_COUNT, type FurnitureItem, type MuseumSettings } from "@little-worlds/schema";
import { forwardRef, type ReactNode } from "react";

interface RoomProps {
  settings: MuseumSettings;
  renderSlot: (slot: number) => ReactNode;
  /** Extra layers drawn on the floor (visitors during the opening). */
  floorLayer?: ReactNode;
  doorOpen?: boolean;
  className?: string;
}

/**
 * The illustrated room, side-on: plaster wall with six slots, baseboard, wooden floor, a door.
 * Lighting presets are layers *behind* the paintings, so they change the room and never the
 * artworks' colors.
 */
export const Room = forwardRef<HTMLDivElement, RoomProps>(function Room(
  { settings, renderSlot, floorLayer, doorOpen = false, className },
  ref,
) {
  const has = (f: FurnitureItem) => settings.furniture.includes(f);
  return (
    <div
      ref={ref}
      className={`room wall--${settings.wall} light--${settings.lighting} ${className ?? ""}`}
      data-testid="museum-room"
      data-wall={settings.wall}
      data-lighting={settings.lighting}
    >
      <div className="room-wall">
        <div className="room-light" aria-hidden="true" />
        <div className="room-cornice" aria-hidden="true" />
        <div className="wall-track">
          <ol className="wall-slots" aria-label="Wall">
            {Array.from({ length: SLOT_COUNT }, (_, i) => (
              <li key={i} className="wall-slot-cell">
                <span className="spot" aria-hidden="true" />
                {renderSlot(i)}
              </li>
            ))}
          </ol>
        </div>
        <Door open={doorOpen} />
      </div>
      <div className="room-baseboard" aria-hidden="true" />
      <div className="room-floor" aria-hidden="true">
        {has("rug") && <Rug />}
        {has("bench") && <Bench />}
        {has("plant") && <Plant />}
        {floorLayer}
      </div>
    </div>
  );
});

function Door({ open }: { open: boolean }) {
  return (
    <div className={`door ${open ? "is-open" : ""}`} aria-hidden="true">
      <div className="door-frame">
        <div className="door-leaf door-leaf--l" />
        <div className="door-leaf door-leaf--r" />
        <div className="door-outside" />
      </div>
    </div>
  );
}

function Rug() {
  return (
    <svg className="furniture furniture--rug" viewBox="0 0 400 60" preserveAspectRatio="none">
      <ellipse cx="200" cy="30" rx="196" ry="26" fill="#8e3b2c" />
      <ellipse cx="200" cy="30" rx="176" ry="20" fill="none" stroke="#e7c98f" strokeWidth="3" />
      <ellipse cx="200" cy="30" rx="120" ry="12" fill="#a84d36" />
      <ellipse cx="200" cy="30" rx="60" ry="6" fill="#e7c98f" opacity="0.7" />
    </svg>
  );
}

function Bench() {
  return (
    <svg className="furniture furniture--bench" viewBox="0 0 240 80">
      <rect x="10" y="14" width="220" height="16" rx="5" fill="#7a5130" />
      <rect x="10" y="10" width="220" height="10" rx="5" fill="#a7774c" />
      <rect x="24" y="30" width="12" height="46" rx="3" fill="#5c3b21" />
      <rect x="204" y="30" width="12" height="46" rx="3" fill="#5c3b21" />
      <rect x="36" y="46" width="168" height="6" rx="3" fill="#5c3b21" />
    </svg>
  );
}

function Plant() {
  return (
    <svg className="furniture furniture--plant" viewBox="0 0 90 150">
      <path d="M45 92 C20 70 10 40 22 18 C30 40 38 58 45 92Z" fill="#5e7d4a" />
      <path d="M45 92 C70 66 82 38 70 12 C60 36 52 58 45 92Z" fill="#6f9157" />
      <path d="M45 94 C34 60 40 30 46 4 C52 32 56 62 45 94Z" fill="#7fa265" />
      <path d="M45 96 C14 88 4 70 2 56 C20 64 34 76 45 96Z" fill="#587647" />
      <path d="M45 96 C76 88 86 70 88 58 C70 66 56 78 45 96Z" fill="#668a52" />
      <path d="M22 96 H68 L62 146 H28 Z" fill="#b7653f" />
      <rect x="18" y="92" width="54" height="10" rx="3" fill="#c97a52" />
    </svg>
  );
}
