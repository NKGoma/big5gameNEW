import type { Cab } from "@little-worlds/schema";

/**
 * The two cabs from the side (PRD §4.1). One a sleek modern cab, one an older cab with a painted
 * mural: the same size, the same light, shadow and line, about as many shapes and colors each.
 */
export function CabPicture({ cab }: { cab: Cab }) {
  return (
    <svg viewBox="0 0 320 170" width="320" height="170" aria-hidden="true">
      <ellipse cx="160" cy="146" rx="138" ry="11" fill="#2b2540" opacity="0.2" />
      {cab === "plain" ? <Plain /> : <Mural />}
    </svg>
  );
}

function Wheel({ x, rim }: { x: number; rim: string }) {
  return (
    <g>
      <circle cx={x} cy="126" r="23" fill="#34303b" />
      <circle cx={x} cy="126" r="14" fill={rim} />
      {[0, 72, 144, 216, 288].map((a) => (
        <rect
          key={a}
          x={x - 1.8}
          y="113"
          width="3.6"
          height="12"
          rx="1.8"
          fill="#34303b"
          opacity="0.45"
          transform={`rotate(${a} ${x} 126)`}
        />
      ))}
      <circle cx={x} cy="126" r="4" fill="#fffaf0" />
    </g>
  );
}

function Plain() {
  return (
    <g>
      <rect x="138" y="26" width="46" height="16" rx="6" fill="#3a3541" />
      <text x="161" y="38.5" textAnchor="middle" fontSize="12" fontWeight="700" fill="#f6c544">
        TAXI
      </text>
      <path
        d="M18 118 C16 98 24 90 52 86 L96 80 C116 54 132 42 164 42 L190 42 C216 42 236 58 252 80 L284 86 C302 90 306 100 304 118 C303 124 298 126 292 126 L30 126 C22 126 19 124 18 118 Z"
        fill="#f6c544"
      />
      <path d="M18 112 C18 122 22 126 30 126 L292 126 C300 126 304 122 304 110 L304 106 L18 106 Z" fill="#dda52f" />
      <path d="M52 88 L250 82 L284 88 C292 90 298 93 301 98 L28 98 C33 92 40 90 52 88 Z" fill="#ffdb73" />
      <path d="M110 80 C124 60 138 51 160 50 L160 80 Z" fill="#4d7385" />
      <path d="M168 50 L190 50 C210 51 226 63 238 80 L168 80 Z" fill="#4d7385" />
      <path d="M118 78 C128 64 138 56 150 53 L136 78 Z M178 52 L190 52 L206 78 L190 78 Z" fill="#b9dbe0" opacity="0.7" />
      {Array.from({ length: 12 }, (_, i) => (
        <rect key={i} x={92 + i * 12} y={i % 2 ? 100 : 106} width="12" height="6" fill="#3a3541" />
      ))}
      <path d="M164 84 L164 124" stroke="#c99123" strokeWidth="2.5" />
      <rect x="140" y="90" width="14" height="4" rx="2" fill="#fffaf0" />
      <rect x="176" y="90" width="14" height="4" rx="2" fill="#fffaf0" />
      <path d="M282 92 L302 98 L302 104 L284 101 Z" fill="#fffbe6" />
      <path d="M20 98 L34 95 L34 104 L19 106 Z" fill="#d0453e" />
      <Wheel x={82} rim="#cfd6da" />
      <Wheel x={244} rim="#cfd6da" />
    </g>
  );
}

function Mural() {
  return (
    <g>
      <rect x="134" y="20" width="46" height="16" rx="8" fill="#f6c544" />
      <text x="157" y="32.5" textAnchor="middle" fontSize="12" fontWeight="700" fill="#35618e">
        TAXI
      </text>
      <path
        d="M18 116 C14 88 30 76 62 74 L92 72 C98 44 118 36 156 36 C198 36 214 46 224 72 L262 76 C294 80 306 96 304 116 C303 124 298 126 292 126 L30 126 C22 126 19 124 18 116 Z"
        fill="#6fc0c4"
      />
      <path d="M104 72 C108 52 120 46 150 45 L150 72 Z" fill="#4d7385" />
      <path d="M160 45 C192 45 204 52 212 72 L160 72 Z" fill="#4d7385" />
      <path d="M112 70 C115 56 122 51 134 49 L124 70 Z M172 47 L186 49 L194 70 L180 70 Z" fill="#b9dbe0" opacity="0.7" />
      <circle cx="58" cy="98" r="13" fill="#f6c544" />
      {[-60, -30, 0, 30, 60].map((a) => (
        <rect key={a} x="56.6" y="78" width="2.8" height="5" rx="1.4" fill="#f6c544" transform={`rotate(${a} 58 98)`} />
      ))}
      <path
        d="M20 106 q10 -9 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 L303 122 L292 126 L30 126 L20 122 Z"
        fill="#35618e"
      />
      <path
        d="M22 114 q10 -8 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t18 0"
        fill="none"
        stroke="#f6efe0"
        strokeWidth="3"
      />
      <path
        d="M176 96 C190 82 216 84 222 98 C228 95 232 90 238 90 C238 98 234 104 226 105 C214 110 186 110 176 96 Z"
        fill="#f6efe0"
      />
      <circle cx="190" cy="95" r="2" fill="#3a3541" />
      <path d="M203 84 q-3 -8 -9 -9 M203 84 q3 -9 9 -9" stroke="#f6efe0" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <path d="M118 92 q8 -9 18 0 q-10 9 -18 0 l-7 -6 v12 z" fill="#e56b6f" />
      <path d="M262 92 q6 -7 13 0 q-7 7 -13 0 l-5 -5 v10 z" fill="#f08a5d" />
      <path d="M156 76 L156 124" stroke="#3d7f8c" strokeWidth="2.5" />
      <rect x="134" y="80" width="14" height="4" rx="2" fill="#fffaf0" />
      <rect x="166" y="80" width="14" height="4" rx="2" fill="#fffaf0" />
      <circle cx="295" cy="96" r="7" fill="#fffbe6" stroke="#3d7f8c" strokeWidth="2" />
      <rect x="19" y="92" width="8" height="12" rx="3" fill="#d0453e" />
      <Wheel x={82} rim="#f2a65a" />
      <Wheel x={240} rim="#f2a65a" />
    </g>
  );
}
