import type { Seat } from "../diner/break.ts";

/** Pictures of the things in the diner that are not food: pairs have the same size, colors and detail. */
export function SeatPicture({ seat }: { seat: Seat }) {
  return (
    <svg viewBox="0 0 280 170" width="280" height="170" aria-hidden="true">
      <rect width="280" height="170" rx="14" fill="#f3dcb4" />
      <rect y="112" width="280" height="58" fill="#c98f63" />
      {seat === "counter" ? (
        <g>
          {[58, 112, 166].map((x, i) => (
            <g key={x}>
              <path d={`M${x - 20} 112 q0 -36 20 -36 q20 0 20 36 z`} fill={["#3f8f94", "#d9604c", "#6e8f5e"][i]} />
              <circle cx={x} cy="62" r="13" fill={["#e8b48c", "#a8704a", "#f0c9a0"][i]} />
              <path d={`M${x - 14} 59 q2 -14 14 -14 q12 0 14 14 z`} fill="#3a3541" />
            </g>
          ))}
          <rect x="18" y="104" width="244" height="14" rx="5" fill="#8a5a3c" />
          <rect x="26" y="118" width="228" height="34" fill="#a86f42" />
          <circle cx="222" cy="136" r="16" fill="#d9604c" />
          <rect x="216" y="136" width="12" height="30" fill="#5b4a44" />
          <rect x="206" y="92" width="16" height="13" rx="3" fill="#fffaf0" />
        </g>
      ) : (
        <g>
          <rect x="82" y="22" width="116" height="52" rx="6" fill="#9cc7cf" />
          <path d="M140 22 V74 M82 48 H198" stroke="#fffaf0" strokeWidth="5" />
          <rect x="24" y="66" width="50" height="84" rx="12" fill="#d9604c" />
          <rect x="206" y="66" width="50" height="84" rx="12" fill="#d9604c" />
          <rect x="24" y="112" width="74" height="24" rx="8" fill="#b94f3d" />
          <rect x="182" y="112" width="74" height="24" rx="8" fill="#b94f3d" />
          <rect x="88" y="100" width="104" height="12" rx="5" fill="#8a5a3c" />
          <rect x="134" y="112" width="12" height="46" fill="#5b4a44" />
          <rect x="128" y="88" width="16" height="13" rx="3" fill="#fffaf0" />
        </g>
      )}
    </svg>
  );
}

/** A driver at the diner and the voucher on the counter: one picture above both answers. */
export function VoucherPicture() {
  return (
    <svg viewBox="0 0 420 190" width="420" height="190" aria-hidden="true">
      <rect width="420" height="190" rx="16" fill="#f3dcb4" />
      <rect y="138" width="420" height="52" fill="#a86f42" />
      <rect y="132" width="420" height="12" fill="#8a5a3c" />
      <path d="M58 134 q0 -62 52 -62 q52 0 52 62 z" fill="#5f7fa3" />
      <path d="M96 76 l14 22 l14 -22 z" fill="#fffaf0" />
      <circle cx="110" cy="52" r="25" fill="#d9a077" />
      <path d="M84 48 q4 -26 27 -26 q24 0 26 26 q-26 -10 -53 0 z" fill="#4b4550" />
      <path d="M99 54 h7 M115 54 h7" stroke="#3a3541" strokeWidth="3" strokeLinecap="round" />
      <path d="M103 65 q7 3 14 0" stroke="#3a3541" strokeWidth="3" strokeLinecap="round" fill="none" />
      <g transform="translate(224 92) rotate(-5)">
        <rect width="150" height="62" rx="8" fill="#fffaf0" stroke="#c9a24a" strokeWidth="3" />
        <path d="M108 4 V58" stroke="#c9a24a" strokeWidth="2.5" strokeDasharray="5 5" />
        <path d="M18 36 l34 -8 l-12 -16 l6 -2 l22 14 l16 -4 q7 0 4 5 l-66 17 z" fill="#3f8f94" />
        <circle cx="129" cy="31" r="13" fill="#f6c544" stroke="#b98a1f" strokeWidth="2.5" />
      </g>
    </svg>
  );
}

export function CoffeePicture() {
  return (
    <svg viewBox="0 0 200 150" width="200" height="150" aria-hidden="true">
      <ellipse cx="96" cy="130" rx="78" ry="12" fill="#e8dcc0" />
      <path d="M44 56 h100 v38 q0 34 -34 34 h-32 q-34 0 -34 -34 z" fill="#5b8fbe" />
      <path d="M144 66 q28 0 28 20 q0 20 -32 20" fill="none" stroke="#5b8fbe" strokeWidth="10" />
      <ellipse cx="94" cy="57" rx="50" ry="9" fill="#5a3a1c" />
      <path d="M76 40 q-8 -12 0 -22 M100 40 q-8 -12 0 -22" stroke="#cfc3a6" strokeWidth="5" strokeLinecap="round" fill="none" />
    </svg>
  );
}

/** The same logbook on the counter and in the cab after work: only the window behind it differs. */
export function LogbookPicture({ when }: { when: "now" | "later" }) {
  const now = when === "now";
  return (
    <svg viewBox="0 0 280 170" width="280" height="170" aria-hidden="true">
      <rect width="280" height="170" rx="14" fill={now ? "#f3dcb4" : "#d9b39b"} />
      <rect x="26" y="18" width="104" height="70" rx="6" fill={now ? "#9cc7cf" : "#e8a98f"} />
      <circle cx={now ? 104 : 80} cy={now ? 40 : 74} r="13" fill="#f6d28a" />
      <path d="M26 74 q26 -14 52 -2 t52 -4 v14 q0 6 -6 6 h-92 q-6 0 -6 -6 z" fill={now ? "#6e8f5e" : "#3f6f77"} />
      <path d="M78 18 V88" stroke="#fffaf0" strokeWidth="5" />
      <rect y="126" width="280" height="44" fill={now ? "#a86f42" : "#5b5562"} />
      <g transform="translate(150 34)">
        <rect width="92" height="108" rx="7" fill="#3f8f94" />
        <rect x="11" y="8" width="75" height="92" rx="4" fill="#fffaf0" />
        <rect width="14" height="108" rx="6" fill="#2f6d72" />
        {[26, 44, 62, 80].map((y) => (
          <path key={y} d={`M24 ${y} H76`} stroke="#cfc3a6" strokeWidth="4" strokeLinecap="round" />
        ))}
        <path d="M66 92 l32 -44 l8 6 l-32 44 l-11 5 z" fill="#f6c544" />
      </g>
    </svg>
  );
}

export function PastimePicture({ of }: { of: "logbook" | "pinball" }) {
  return (
    <svg viewBox="0 0 220 190" width="220" height="190" aria-hidden="true">
      <ellipse cx="110" cy="176" rx="82" ry="9" fill="#e8dcc0" />
      {of === "logbook" ? (
        <g>
          <rect x="46" y="22" width="128" height="150" rx="8" fill="#3f8f94" />
          <rect x="58" y="32" width="108" height="130" rx="4" fill="#fffaf0" />
          <rect x="46" y="22" width="18" height="150" rx="6" fill="#2f6d72" />
          {[54, 78, 102, 126].map((y) => (
            <path key={y} d={`M76 ${y} H152`} stroke="#cfc3a6" strokeWidth="4" strokeLinecap="round" />
          ))}
          <path d="M136 146 l42 -56 l9 7 l-42 56 l-13 6 z" fill="#f6c544" />
        </g>
      ) : (
        <g>
          <rect x="52" y="14" width="116" height="44" rx="8" fill="#d9604c" />
          <path d="M48 62 h124 l12 92 h-148 z" fill="#3f8f94" />
          <path d="M60 70 h100 l9 74 h-118 z" fill="#2c3f63" />
          <circle cx="92" cy="94" r="10" fill="#fffaf0" />
          <circle cx="128" cy="94" r="10" fill="#fffaf0" />
          <circle cx="110" cy="116" r="9" fill="#f6c544" />
          <path d="M80 134 l22 6 M140 134 l-22 6" stroke="#f6c544" strokeWidth="6" strokeLinecap="round" />
          <path d="M50 154 v20 M170 154 v20" stroke="#5b4a44" strokeWidth="8" />
        </g>
      )}
    </svg>
  );
}
