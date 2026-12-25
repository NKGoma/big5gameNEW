/** Small record covers for the jukebox: one frame, three colors and one simple sign each. */
const COVERS: Record<string, { bg: string; fg: string; accent: string; sign: React.ReactNode }> = {
  sun: {
    bg: "#7cc4c9",
    fg: "#f6c544",
    accent: "#fffaf0",
    sign: (
      <>
        <circle cx="50" cy="52" r="20" fill="var(--fg)" />
        <path d="M10 78 q10 -8 20 0 t20 0 t20 0 t20 0 V92 H10 Z" fill="var(--ac)" />
      </>
    ),
  },
  kettle: {
    bg: "#35618e",
    fg: "#8fbbe0",
    accent: "#f6c544",
    sign: (
      <>
        <path d="M28 78 V54 q0 -18 22 -18 t22 18 v24 Z" fill="var(--fg)" />
        <path d="M72 52 l14 -10 v8 l-14 14 Z" fill="var(--fg)" />
        <circle cx="50" cy="30" r="6" fill="var(--ac)" />
      </>
    ),
  },
  phone: {
    bg: "#f2a65a",
    fg: "#d9604c",
    accent: "#fffaf0",
    sign: (
      <>
        <path d="M22 44 q28 -24 56 0 l-6 12 l-12 -5 v-7 h-20 v7 l-12 5 Z" fill="var(--fg)" />
        <rect x="30" y="54" width="40" height="26" rx="8" fill="var(--ac)" />
        <circle cx="50" cy="67" r="8" fill="var(--fg)" />
      </>
    ),
  },
  umbrella: {
    bg: "#7c93a8",
    fg: "#e56b6f",
    accent: "#fffaf0",
    sign: (
      <>
        <path d="M18 52 q32 -36 64 0 q-8 -6 -16 0 q-8 -6 -16 0 q-8 -6 -16 0 q-8 -6 -16 0 Z" fill="var(--fg)" />
        <path d="M50 50 v28 q0 8 -9 6" stroke="var(--ac)" strokeWidth="4" fill="none" strokeLinecap="round" />
      </>
    ),
  },
  tickets: {
    bg: "#6e9f8e",
    fg: "#fffaf0",
    accent: "#d9604c",
    sign: (
      <>
        <rect x="20" y="34" width="50" height="24" rx="4" fill="var(--ac)" transform="rotate(-8 45 46)" />
        <rect x="30" y="50" width="50" height="24" rx="4" fill="var(--fg)" transform="rotate(6 55 62)" />
        <path d="M62 52 v22" stroke="var(--ac)" strokeWidth="2.5" strokeDasharray="4 4" />
      </>
    ),
  },
  waves: {
    bg: "#e9d3a8",
    fg: "#3f8f94",
    accent: "#d9604c",
    sign: (
      <>
        <circle cx="64" cy="36" r="10" fill="var(--ac)" />
        {[54, 66, 78].map((y) => (
          <path
            key={y}
            d={`M14 ${y} q9 -9 18 0 t18 0 t18 0 t18 0`}
            stroke="var(--fg)"
            strokeWidth="5"
            fill="none"
            strokeLinecap="round"
          />
        ))}
      </>
    ),
  },
  lights: {
    bg: "#5b4a74",
    fg: "#f6c544",
    accent: "#e56b6f",
    sign: (
      <>
        <path d="M12 34 q38 26 76 0" stroke="#fffaf0" strokeWidth="2.5" fill="none" />
        {[
          [24, 46],
          [50, 52],
          [76, 46],
        ].map(([x, y], i) => (
          <circle key={x} cx={x} cy={y} r="8" fill={i === 1 ? "var(--ac)" : "var(--fg)"} />
        ))}
      </>
    ),
  },
  ferry: {
    bg: "#2f4a5f",
    fg: "#f6efe0",
    accent: "#f6c544",
    sign: (
      <>
        <path d="M16 66 h68 l-10 16 h-50 Z" fill="var(--fg)" />
        <rect x="32" y="50" width="34" height="14" rx="3" fill="var(--fg)" />
        {[38, 49, 60].map((x) => (
          <circle key={x} cx={x} cy="57" r="3" fill="var(--ac)" />
        ))}
        <circle cx="74" cy="28" r="8" fill="var(--ac)" />
      </>
    ),
  },
};
export function Cover({ sign, size = 104 }: { sign: string; size?: number }) {
  const c = COVERS[sign]!;
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      aria-hidden="true"
      style={{ "--fg": c.fg, "--ac": c.accent, borderRadius: 10 } as React.CSSProperties}
    >
      <rect width="100" height="100" fill={c.bg} />
      <rect x="5" y="5" width="90" height="90" rx="5" fill="none" stroke="#fffaf0" strokeOpacity="0.55" strokeWidth="2" />
      {c.sign}
    </svg>
  );
}
