/** The diner's four dishes on the same plate, with as many parts each (PRD §4.4: named, with a picture). */
export function DishPicture({ dish, eaten = 0 }: { dish: string; eaten?: number }) {
  return (
    <svg viewBox="0 0 200 150" width="200" height="150" aria-hidden="true">
      <ellipse cx="100" cy="98" rx="90" ry="40" fill="#2b2540" opacity="0.14" />
      <ellipse cx="100" cy="90" rx="88" ry="42" fill="#fffdf6" stroke="#d9cdb4" strokeWidth="3" />
      <ellipse cx="100" cy="88" rx="66" ry="29" fill="#f1e9d6" />
      <g className="dish-food" style={{ clipPath: eaten ? `inset(0 ${eaten * 100}% 0 0)` : undefined }}>
        {FOOD[dish]}
      </g>
      <path d="M182 40 v34 M176 40 v14 q6 8 12 0 v-14" stroke="#9aa6ad" strokeWidth="4" strokeLinecap="round" fill="none" />
    </svg>
  );
}

const leaf = (x: number, y: number, a: number) => (
  <ellipse cx={x} cy={y} rx="8" ry="4" fill="#6e9f57" transform={`rotate(${a} ${x} ${y})`} />
);

const FOOD: Record<string, React.ReactNode> = {
  eggs_on_toast: (
    <g>
      <path d="M46 78 q-4 -14 12 -16 h46 q12 2 10 16 l-4 22 q-2 8 -12 8 h-38 q-10 0 -12 -8 Z" fill="#c98f4e" />
      <path d="M52 78 q-2 -10 8 -11 h42 q8 1 7 11 l-4 18 q-2 6 -9 6 h-32 q-8 0 -9 -6 Z" fill="#eec78a" />
      <path d="M58 76 q8 -14 26 -8 q22 -4 22 12 q2 16 -20 16 q-26 2 -28 -20 Z" fill="#fffdf6" />
      <circle cx="82" cy="81" r="10" fill="#f6b73c" />
      <circle cx="79" cy="78" r="3" fill="#ffe08a" />
      <circle cx="134" cy="82" r="11" fill="#e0563f" />
      <circle cx="148" cy="93" r="9" fill="#e0563f" />
      {leaf(130, 100, 20)}
      {leaf(142, 74, -30)}
    </g>
  ),
  berry_pancakes: (
    <g>
      <ellipse cx="94" cy="96" rx="46" ry="17" fill="#c98f4e" />
      <ellipse cx="94" cy="88" rx="46" ry="17" fill="#eab56a" />
      <ellipse cx="94" cy="82" rx="44" ry="16" fill="#c98f4e" />
      <ellipse cx="94" cy="75" rx="44" ry="16" fill="#f0c47e" />
      <path d="M70 72 q24 -12 46 2 q-2 12 -10 14 q-8 -6 -14 2 q-12 2 -22 -18 Z" fill="#b8683f" opacity="0.65" />
      <circle cx="86" cy="68" r="7" fill="#c23f57" />
      <circle cx="100" cy="66" r="7" fill="#4a4e9b" />
      <circle cx="94" cy="75" r="6" fill="#4a4e9b" />
      <circle cx="146" cy="90" r="7" fill="#c23f57" />
      {leaf(108, 74, 30)}
      {leaf(142, 78, -20)}
    </g>
  ),
  tomato_soup: (
    <g>
      <ellipse cx="90" cy="84" rx="52" ry="25" fill="#7ea3b8" />
      <ellipse cx="90" cy="80" rx="52" ry="24" fill="#a9c6d3" />
      <ellipse cx="90" cy="79" rx="43" ry="18" fill="#e0563f" />
      <path d="M64 76 q12 -9 26 0 t26 0" stroke="#fff3da" strokeWidth="5" fill="none" strokeLinecap="round" />
      <circle cx="80" cy="88" r="4" fill="#eec78a" />
      <circle cx="104" cy="86" r="4" fill="#eec78a" />
      <path d="M134 88 q14 -20 26 -4 q4 12 -10 18 q-14 2 -16 -14 Z" fill="#c98f4e" />
      <path d="M140 88 q10 -13 17 -2 q1 8 -8 11 q-8 1 -9 -9 Z" fill="#eec78a" />
      {leaf(92, 70, -10)}
      {leaf(100, 74, 40)}
    </g>
  ),
  cheese_omelet: (
    <g>
      <path d="M44 92 q2 -32 48 -32 q46 0 46 30 q-46 24 -94 2 Z" fill="#e2a838" />
      <path d="M50 88 q6 -24 42 -24 q36 0 40 22 q-40 16 -82 2 Z" fill="#f8d368" />
      <path d="M60 96 q14 8 26 4 q2 10 8 2 q18 0 30 -6" stroke="#fff0b5" strokeWidth="6" fill="none" strokeLinecap="round" />
      <path d="M66 76 q14 -8 30 -6" stroke="#fff3c4" strokeWidth="4" fill="none" strokeLinecap="round" />
      <circle cx="150" cy="84" r="8" fill="#e0563f" />
      <circle cx="144" cy="97" r="8" fill="#e0563f" />
      {leaf(100, 74, 15)}
      {leaf(114, 80, -25)}
      {leaf(154, 100, 30)}
    </g>
  ),
};
