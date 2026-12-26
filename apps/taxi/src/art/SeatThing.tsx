/** What lies on the back seat, seen from the front: the same seat and the same size for everything. */
export function SeatThing({ what }: { what: "litter" | "umbrella" | "phone" | "scarf" }) {
  return (
    <svg viewBox="0 0 96 64" width="96" height="64" aria-hidden="true">
      <rect x="2" y="4" width="92" height="42" rx="10" fill="#6b5a52" />
      <rect x="2" y="36" width="92" height="24" rx="9" fill="#806c62" />
      <path d="M48 8 V56" stroke="#5b4a44" strokeWidth="2" />
      {what === "litter" && (
        <g>
          <path d="M22 44 l5 -14 h9 l-3 16 z" fill="#fffaf0" />
          <path d="M27 30 h9" stroke="#d9604c" strokeWidth="4" />
          <path d="M50 46 l8 -9 l11 4 l3 8 l-14 3 z" fill="#e3a73f" />
          <circle cx="42" cy="50" r="4" fill="#cfe0dd" />
          <path d="M74 40 l8 -3 l3 8 l-8 4 z" fill="#5b8fbe" />
        </g>
      )}
      {what === "umbrella" && (
        <g>
          <path d="M20 50 L72 34" stroke="#3a3541" strokeWidth="3" strokeLinecap="round" />
          <path d="M28 42 L68 27 L74 40 L32 52 z" fill="#d9604c" />
          <path d="M30 47 L71 33" stroke="#b94f3d" strokeWidth="2" />
          <path d="M20 50 q-6 2 -5 -5" stroke="#3a3541" strokeWidth="3" fill="none" strokeLinecap="round" />
        </g>
      )}
      {what === "phone" && (
        <g transform="rotate(-18 48 42)">
          <rect x="30" y="31" width="38" height="21" rx="4" fill="#2b2f3a" />
          <rect x="34" y="34" width="28" height="15" rx="1.5" fill="#8fd0d3" />
          <circle cx="65" cy="41.500" r="1.500" fill="#fffaf0" />
        </g>
      )}
      {what === "scarf" && (
        <g fill="none" strokeLinecap="round">
          <path d="M20 46 q14 -20 28 -6 q14 14 30 -4" stroke="#3f8f94" strokeWidth="11" />
          <path d="M27 38 l6 8 M44 36 l5 9 M62 40 l5 9" stroke="#fffaf0" strokeWidth="3" />
        </g>
      )}
    </svg>
  );
}
