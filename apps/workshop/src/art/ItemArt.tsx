import type { RequestId } from "@little-worlds/schema";
import type { ReactElement } from "react";

const WOOD = "#d9b98a";
const WOOD_DARK = "#b98d5a";
const LINE = "#8a6440";

/** A rough block of wood: every item before its first step. */
function Blank({ x, w, h }: { x: number; w: number; h: number }) {
  return (
    <g>
      <rect x={x} y={96 - h} width={w} height={h} rx="2" fill={WOOD} stroke={LINE} strokeWidth="1.5" />
      <path d={`M${x + 4} ${96 - h * 0.6}h${w - 8}M${x + 4} ${96 - h * 0.3}h${w - 10}`} stroke={WOOD_DARK} strokeWidth="1.2" />
    </g>
  );
}

function Top({ stage }: { stage: number }) {
  if (stage === 0) return <Blank x={17} w={36} h={34} />;
  return (
    <g>
      {/* the body: a wide cone, point down */}
      <path d="M12 58h46l-21 36h-4z" fill={WOOD} stroke={LINE} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M17 66h36" stroke={WOOD_DARK} strokeWidth="1.5" />
      {stage >= 2 && (
        <g>
          <rect x="32" y="34" width="6" height="26" rx="3" fill={WOOD_DARK} stroke={LINE} strokeWidth="1.2" />
          <path d="M14 61h42" stroke="#c2452d" strokeWidth="4" />
        </g>
      )}
    </g>
  );
}

function Whistle({ stage }: { stage: number }) {
  if (stage === 0) return <Blank x={22} w={26} h={44} />;
  return (
    <g>
      <rect x="25" y="44" width="20" height="50" rx="9" fill={WOOD} stroke={LINE} strokeWidth="1.5" />
      <path d="M29 56h12" stroke={WOOD_DARK} strokeWidth="1.5" />
      {stage >= 2 && (
        <g>
          <path d="M28 44v-10h14v10" fill={WOOD_DARK} stroke={LINE} strokeWidth="1.2" />
          <rect x="31" y="62" width="8" height="5" rx="1.5" fill="#5a3f28" />
          <circle cx="35" cy="86" r="3" fill="#2f5d8a" />
          <path d="M45 50q10 6 6 18" stroke="#2f5d8a" strokeWidth="1.6" fill="none" />
        </g>
      )}
    </g>
  );
}

function Yoyo({ stage }: { stage: number }) {
  if (stage === 0) {
    return (
      <g>
        <Blank x={8} w={24} h={24} />
        <Blank x={38} w={24} h={24} />
      </g>
    );
  }
  if (stage === 1) {
    return (
      <g>
        <circle cx="20" cy="82" r="13" fill={WOOD} stroke={LINE} strokeWidth="1.5" />
        <circle cx="50" cy="82" r="13" fill={WOOD} stroke={LINE} strokeWidth="1.5" />
        <circle cx="20" cy="82" r="3" fill={WOOD_DARK} />
        <circle cx="50" cy="82" r="3" fill={WOOD_DARK} />
      </g>
    );
  }
  return (
    <g>
      <path d="M35 66V14" stroke="#7a5a3c" strokeWidth="1.6" />
      <circle cx="35" cy="11" r="4" fill="none" stroke="#7a5a3c" strokeWidth="1.6" />
      <circle cx="35" cy="78" r="17" fill={WOOD} stroke={LINE} strokeWidth="1.5" />
      <circle cx="35" cy="78" r="11" fill="none" stroke="#2f7a5a" strokeWidth="3" />
      <circle cx="35" cy="78" r="3.5" fill={WOOD_DARK} />
    </g>
  );
}

const DRAWINGS: Record<RequestId, (p: { stage: number }) => ReactElement> = { top: Top, whistle: Whistle, yoyo: Yoyo };

/** A requested item (PRD §7.1) after `stage` of its two steps (0: wood, 2: made). Decorative. */
export function ItemArt({ id, stage }: { id: RequestId; stage: number }) {
  const Drawing = DRAWINGS[id];
  return (
    <svg className="item-art" viewBox="0 0 70 100" aria-hidden="true">
      <Drawing stage={stage} />
    </svg>
  );
}
