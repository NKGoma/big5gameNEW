import type { DashItem } from "@little-worlds/schema";

/** The two figures for the dashboard (PRD §4.1): the same size, line weight, number of colors and wobble. */
export function DashFigure({ item, size = 96 }: { item: DashItem; size?: number }) {
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true" className="dash-figure" data-item={item}>
      <ellipse cx="60" cy="110" rx="34" ry="6" fill="#2b2540" opacity="0.22" />
      {item === "dice" ? <Dice /> : <Dragon />}
    </svg>
  );
}

function Die({
  x,
  y,
  turn,
  pips,
  fill,
  edge,
}: {
  x: number;
  y: number;
  turn: number;
  pips: [number, number][];
  fill: string;
  edge: string;
}) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn})`}>
      <rect x="-22" y="-22" width="44" height="44" rx="12" fill={edge} />
      <rect x="-20" y="-21" width="39" height="39" rx="11" fill={fill} />
      <path d="M-15 -14 q14 -6 28 -1" stroke="#fff" strokeOpacity="0.55" strokeWidth="4" strokeLinecap="round" fill="none" />
      {pips.map(([a, b]) => (
        <circle key={`${a},${b}`} cx={a} cy={b} r="4" fill="#fffaf0" />
      ))}
    </g>
  );
}

function Dice() {
  return (
    <g>
      <path
        d="M60 8 C48 22 40 34 38 46 M60 8 C72 24 80 38 82 54"
        stroke="#7b5c44"
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
      />
      <circle cx="60" cy="9" r="6" fill="#f6c544" stroke="#c99123" strokeWidth="2" />
      <Die
        x={38}
        y={66}
        turn={-9}
        fill="#e56b6f"
        edge="#b8474f"
        pips={[
          [-9, -9],
          [9, -9],
          [0, 0],
          [-9, 9],
          [9, 9],
        ]}
      />
      <Die
        x={82}
        y={78}
        turn={11}
        fill="#e56b6f"
        edge="#b8474f"
        pips={[
          [-9, -9],
          [0, 0],
          [9, 9],
        ]}
      />
    </g>
  );
}

function Dragon() {
  return (
    <g>
      <path
        d="M34 98 C14 96 10 78 22 70 C24 80 32 84 42 84"
        fill="#4f9d8f"
        stroke="#35766b"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M42 62 C22 40 24 30 14 24 C34 22 48 34 54 54 Z"
        fill="#f6c544"
        stroke="#c99123"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path d="M36 104 C28 80 40 58 62 58 C86 58 92 84 86 104 Z" fill="#5cb3a3" stroke="#35766b" strokeWidth="2.5" />
      <path d="M50 104 C46 86 52 72 63 72 C76 72 78 90 75 104 Z" fill="#fffaf0" opacity="0.85" />
      <ellipse cx="46" cy="104" rx="10" ry="6" fill="#4f9d8f" />
      <ellipse cx="80" cy="104" rx="10" ry="6" fill="#4f9d8f" />
      <path
        d="M52 24 l-5 -16 12 11 Z M76 24 l8 -15 3 17 Z"
        fill="#e56b6f"
        stroke="#b8474f"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M44 40 C42 22 58 16 70 18 C88 20 98 34 96 46 C94 58 80 62 66 60 C54 59 45 52 44 40 Z"
        fill="#5cb3a3"
        stroke="#35766b"
        strokeWidth="2.5"
      />
      <path d="M54 26 q12 -6 24 -2" stroke="#fff" strokeOpacity="0.55" strokeWidth="4" strokeLinecap="round" fill="none" />
      <circle cx="60" cy="38" r="5" fill="#3a3541" />
      <circle cx="82" cy="39" r="5" fill="#3a3541" />
      <circle cx="61.5" cy="36.5" r="1.7" fill="#fff" />
      <circle cx="83.5" cy="37.5" r="1.7" fill="#fff" />
      <path d="M64 50 q9 6 18 0" stroke="#35766b" strokeWidth="2.5" fill="none" strokeLinecap="round" />
    </g>
  );
}
