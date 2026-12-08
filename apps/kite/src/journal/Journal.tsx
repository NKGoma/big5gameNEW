import { LANDSCAPES, type KiteDesign, type Landscape } from "@little-worlds/schema";
import { COPY } from "../copy.ts";
import type { Picture } from "../flight/flight.ts";
import { KITE_HEX } from "../art/colors.ts";

/**
 * The travel journal (wind traveller PRD §5.3): one page per landscape, whatever the player did,
 * with the pictures they took added to it. The same structure for everyone (§13.4): during the
 * trip it shows the pages of the landscapes reached so far; at the end, all three.
 */
export function JournalPages({ pages, pictures, design }: { pages: Landscape[]; pictures: Picture[]; design: KiteDesign }) {
  return (
    <ol className="journal-pages" data-testid="journal-pages" data-pages={pages.length} data-pictures={pictures.length}>
      {pages.map((l) => {
        const own = pictures.filter((p) => p.landscape === l);
        return (
          <li key={l} className="journal-page" data-testid={`journal-page-${l}`}>
            <h3>{COPY.journalPage(COPY.landscape[l])}</h3>
            <Postcard landscape={l} design={design} viewpoint={1} kite={null} label={COPY.landscape[l]} />
            {own.length === 0 ? (
              <p className="journal-note">{COPY.journalEmpty}</p>
            ) : (
              <ul className="journal-pictures">
                {own.map((p, k) => (
                  <li key={k}>
                    <Postcard
                      landscape={l}
                      design={design}
                      viewpoint={p.viewpoint}
                      kite={p.kite}
                      label={`${COPY.landscape[l]}, ${COPY.viewpoint(p.viewpoint).toLowerCase()}`}
                      small
                    />
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function journalPagesUpTo(landscape: Landscape | null): Landscape[] {
  if (!landscape) return [...LANDSCAPES];
  return LANDSCAPES.slice(0, LANDSCAPES.indexOf(landscape) + 1);
}

const SKY: Record<Landscape, [string, string]> = {
  meadow: ["#8cc4ea", "#dcefd9"],
  coast: ["#7db7e0", "#e4f1f4"],
  summit: ["#6f9fd2", "#dde6f2"],
};
const GROUND: Record<Landscape, string> = { meadow: "#74ad5c", coast: "#e8d6a8", summit: "#8d9a7f" };

/** A small drawing of a landscape from a viewpoint, with the kite where it was. */
function Postcard({
  landscape,
  design,
  viewpoint,
  kite,
  label,
  small,
}: {
  landscape: Landscape;
  design: KiteDesign;
  viewpoint: number;
  kite: { x: number; y: number } | null;
  label: string;
  small?: boolean;
}) {
  const [top, bottom] = SKY[landscape];
  const id = `g-${landscape}-${viewpoint}-${small ? "s" : "l"}-${kite ? Math.round(kite.x * 100) : "n"}`;
  const shift = (viewpoint - 1) * 18;
  return (
    <svg className={small ? "postcard postcard--small" : "postcard"} viewBox="0 0 160 100" role="img" aria-label={label}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={top} />
          <stop offset="1" stopColor={bottom} />
        </linearGradient>
      </defs>
      <rect width="160" height="100" fill={`url(#${id})`} />
      {landscape === "meadow" && (
        <path d={`M${-20 - shift} 78 Q ${30 - shift} 58 ${80 - shift} 74 T ${190 - shift} 70 V100 H-20 Z`} fill="#84bb6e" />
      )}
      {landscape === "coast" && <rect x="0" y="66" width="160" height="10" fill="#4f9bc4" />}
      {landscape === "summit" && (
        <path
          d={`M${-10 - shift} 74 L ${30 - shift} 38 L ${60 - shift} 70 L ${100 - shift} 30 L ${150 - shift} 74 Z`}
          fill="#93a9c6"
        />
      )}
      <rect x="0" y="76" width="160" height="24" fill={GROUND[landscape]} />
      {kite && (
        <g transform={`translate(${kite.x * 160} ${kite.y * 72}) rotate(12)`}>
          <path
            d="M0 -8 L6 0 L0 10 L-6 0 Z"
            fill={KITE_HEX[design.colors[0]]}
            stroke={KITE_HEX[design.colors[1]]}
            strokeWidth="1.2"
          />
        </g>
      )}
    </svg>
  );
}
