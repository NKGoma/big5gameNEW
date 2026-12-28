import type { BoatDesign } from "@little-worlds/schema";
import { BOAT_HEX, LANTERN_HEX } from "./colors.ts";

/** The lantern boat in side view (customization preview, scenes). Purely decorative. */
export function BoatArt({ design, className }: { design: BoatDesign; className?: string }) {
  const hull = BOAT_HEX[design.boatColor];
  const glow = LANTERN_HEX[design.lanternColor];
  return (
    <svg
      viewBox="0 0 200 150"
      className={className}
      aria-hidden="true"
      data-testid="boat-art"
      data-boat={design.boatColor}
      data-lantern={design.lanternColor}
      data-sail={design.sail}
    >
      <defs>
        <radialGradient id={`glow-${design.lanternColor}`}>
          <stop offset="0" stopColor={glow} stopOpacity="0.9" />
          <stop offset="1" stopColor={glow} stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d="M10 128 Q100 142 190 128" stroke="#6fb3c7" strokeWidth="4" fill="none" opacity="0.6" />
      {/* mast */}
      <rect x="97" y="22" width="5" height="88" rx="2" fill="#7a5533" />
      {design.sail === "classic" && <path d="M104 26 L104 100 L160 100 Z" fill="#fbf4e6" stroke="#d9c9a8" strokeWidth="2" />}
      {design.sail === "curved" && (
        <path d="M104 24 Q166 64 150 102 L104 102 Z" fill="#fbf4e6" stroke="#d9c9a8" strokeWidth="2" />
      )}
      {design.sail === "twin" && (
        <>
          <path d="M104 30 L104 100 L148 100 Z" fill="#fbf4e6" stroke="#d9c9a8" strokeWidth="2" />
          <path d="M95 34 L95 100 L58 100 Z" fill="#f4ead6" stroke="#d9c9a8" strokeWidth="2" />
        </>
      )}
      {/* hull */}
      <path
        d="M22 106 L178 106 Q166 134 136 136 L62 136 Q32 134 22 106 Z"
        fill={hull}
        stroke="#3c2d22"
        strokeOpacity="0.35"
        strokeWidth="2"
      />
      <path d="M30 114 L170 114" stroke="#fff" strokeOpacity="0.35" strokeWidth="3" />
      {/* lantern at the bow */}
      <circle cx="168" cy="86" r="26" fill={`url(#glow-${design.lanternColor})`} />
      <line x1="168" y1="66" x2="168" y2="74" stroke="#5a4330" strokeWidth="2" />
      <rect x="160" y="74" width="16" height="22" rx="7" fill={glow} stroke="#8a5a2b" strokeWidth="1.5" />
      <rect x="172" y="96" width="3" height="12" fill="#7a5533" />
    </svg>
  );
}
