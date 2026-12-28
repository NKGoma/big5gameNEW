/**
 * The diner's four dishes on the same plate, drawn with the same care (PRD §4.4: named, with a picture).
 * The three that are offered only once look like nothing the player has eaten here; no label says so.
 */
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

const flower = (x: number, y: number, color: string) => (
  <g>
    {[0, 72, 144, 216, 288].map((a) => (
      <ellipse key={a} cx={x} cy={y - 6} rx="4" ry="6" fill={color} transform={`rotate(${a} ${x} ${y})`} />
    ))}
    <circle cx={x} cy={y} r="3.4" fill="#ffe08a" />
  </g>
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
  // green pancakes, a cactus on top, a pink fruit cut open
  cactus_pancakes: (
    <g>
      <ellipse cx="90" cy="98" rx="46" ry="16" fill="#4f7f45" />
      <ellipse cx="90" cy="91" rx="46" ry="16" fill="#8fc46a" />
      <ellipse cx="90" cy="84" rx="44" ry="15" fill="#4f7f45" />
      <ellipse cx="90" cy="77" rx="44" ry="15" fill="#a6d47c" />
      <path d="M80 76 v-38 q0 -11 11 -11 q11 0 11 11 v38 Z" fill="#3c8a63" />
      <path
        d="M80 60 h-9 q-8 0 -8 -8 v-9 M102 54 h8 q8 0 8 -8 v-8"
        stroke="#3c8a63"
        strokeWidth="9"
        strokeLinecap="round"
        fill="none"
      />
      <path d="M87 36 v32 M95 36 v32" stroke="#cfe8b0" strokeWidth="2" strokeDasharray="2 5" />
      <circle cx="91" cy="26" r="7" fill="#f05a9d" />
      <circle cx="91" cy="26" r="3" fill="#ffe08a" />
      <ellipse cx="148" cy="88" rx="15" ry="13" fill="#e23d86" />
      <ellipse cx="148" cy="87" rx="11" ry="9" fill="#fffaf5" />
      <path d="M143 84 h1 M150 82 h1 M154 88 h1 M147 91 h1 M141 89 h1" stroke="#2f2b36" strokeWidth="2.4" strokeLinecap="round" />
    </g>
  ),
  // bright blue noodles in a dark bowl, with purple flowers and a wedge of lime
  blue_noodles: (
    <g>
      <ellipse cx="90" cy="86" rx="54" ry="26" fill="#3a3541" />
      <ellipse cx="90" cy="79" rx="50" ry="21" fill="#1f4fc4" />
      <path
        d="M46 78 q10 -14 22 -2 t22 -2 t22 0 t20 2 M50 88 q12 -12 22 0 t22 0 t24 -2 M56 68 q12 -10 22 0 t20 -2 t22 4"
        stroke="#4f9bff"
        strokeWidth="6"
        strokeLinecap="round"
        fill="none"
      />
      <path d="M52 83 q12 -10 22 0 t22 0 t24 0" stroke="#a9d2ff" strokeWidth="3" strokeLinecap="round" fill="none" />
      {flower(74, 66, "#a14fd0")}
      {flower(112, 74, "#c77af0")}
      {flower(92, 90, "#a14fd0")}
      <path d="M136 62 a15 15 0 0 1 26 14 Z" fill="#7dbb3c" />
      <path d="M139 64 a11 11 0 0 1 20 10 Z" fill="#d9f0a0" />
    </g>
  ),
  // a black waffle under curls of seaweed, with orange pearls
  seaweed_waffle: (
    <g>
      <path d="M44 74 l52 -18 l44 20 l-50 26 Z" fill="#2a2830" />
      <path d="M44 74 v9 l46 28 v-9 Z M140 76 v9 l-50 26 v-9 Z" fill="#17161b" />
      <path d="M57 70 l45 24 M70 65 l45 23 M83 61 l44 21 M58 82 l50 -20 M73 91 l50 -21" stroke="#55525f" strokeWidth="3.4" />
      <path
        d="M70 72 q-10 -16 4 -24 q12 -6 8 -16 M88 74 q-8 -20 8 -26 q14 -6 6 -18 M106 76 q-2 -16 12 -20 q10 -6 4 -14"
        stroke="#2f9c74"
        strokeWidth="7"
        strokeLinecap="round"
        fill="none"
      />
      <path d="M72 70 q-6 -14 5 -20 M91 72 q-5 -16 9 -22" stroke="#8fe0b4" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      {[
        [80, 80],
        [90, 84],
        [100, 78],
        [92, 74],
        [150, 90],
        [158, 84],
        [148, 80],
      ].map(([x, y]) => (
        <circle key={`${x}`} cx={x} cy={y} r="5" fill="#ff8a2e" stroke="#ffd0a0" strokeWidth="1.4" />
      ))}
    </g>
  ),
};
