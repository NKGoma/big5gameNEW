import type { CSSProperties } from "react";

export interface VillagerLook {
  /** Height in percent of the festival scene (smaller: a child). */
  h: number;
  body: string;
  head: string;
}

/** The six villagers: fixed looks, the same for every player. */
export const VILLAGER_LOOKS: readonly VillagerLook[] = [
  { h: 15, body: "#c96f4a", head: "#f0c9a5" },
  { h: 10, body: "#4f7aa6", head: "#d9a77f" },
  { h: 14, body: "#7a9a58", head: "#f2d0b0" },
  { h: 11, body: "#e2b04a", head: "#c98f69" },
  { h: 15, body: "#8f5d8c", head: "#f0c9a5" },
  { h: 10, body: "#d0614f", head: "#e0b48e" },
];

/** A villager figure (viewBox 40 × 80): arms raised, smiling. Decorative. */
export function VillagerArt({ look, className, style }: { look: VillagerLook; className?: string; style?: CSSProperties }) {
  return (
    <svg className={className} viewBox="0 0 40 80" style={style} aria-hidden="true">
      <rect x="10" y="30" width="20" height="40" rx="9" fill={look.body} />
      <rect x="12" y="66" width="6" height="14" rx="3" fill="#4a3a2c" />
      <rect x="22" y="66" width="6" height="14" rx="3" fill="#4a3a2c" />
      <path d="M11 38l-8-12M29 38l8-12" stroke={look.body} strokeWidth="6" strokeLinecap="round" />
      <circle cx="20" cy="18" r="12" fill={look.head} />
      <circle cx="16" cy="17" r="1.6" fill="#3b2f25" />
      <circle cx="24" cy="17" r="1.6" fill="#3b2f25" />
      <path d="M15 23q5 4 10 0" stroke="#3b2f25" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}
