import { LANDSCAPES, type Landscape } from "@little-worlds/schema";
import { COPY } from "../copy.ts";
import type { Photo } from "./album.ts";
import { BONUS_SLOTS, subjectName, wondersOf } from "./subjects.ts";

/**
 * Grandma's album (photo journey spec §2): per landscape its two wonders (required) and three
 * bonus slots. A filled slot shows the latest photo; an empty one a plain dashed frame. The album
 * never comments on quality, speed or number of photos.
 */
export function AlbumPages({ upTo, photos }: { upTo: Landscape | null; photos: Record<string, Photo> }) {
  const pages = upTo ? LANDSCAPES.slice(0, LANDSCAPES.indexOf(upTo) + 1) : [...LANDSCAPES];
  return (
    <ol className="album-pages" data-testid="album-pages" data-pages={pages.length}>
      {pages.map((l) => {
        const bonus = Object.values(photos).filter((p) => p.landscape === l && !wondersOf(l).some((w) => w.id === p.subjectId));
        return (
          <li key={l} className="album-page" data-testid={`album-page-${l}`}>
            <h3>{COPY.landscape[l]}</h3>
            <ul className="album-slots">
              {wondersOf(l).map((w) => (
                <li
                  key={w.id}
                  className="album-slot album-slot--wonder"
                  data-testid={`slot-${w.id}`}
                  data-filled={!!photos[w.id]}
                >
                  {photos[w.id] ? <PhotoCard photo={photos[w.id]!} /> : <EmptySlot label={subjectName(w.id)} />}
                </li>
              ))}
              {Array.from({ length: BONUS_SLOTS }, (_, k) => (
                <li key={`b${k}`} className="album-slot album-slot--bonus" data-filled={!!bonus[k]}>
                  {bonus[k] ? <PhotoCard photo={bonus[k]!} /> : <EmptySlot label={COPY.bonusSlot} />}
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}

function EmptySlot({ label }: { label: string }) {
  return (
    <figure className="photo photo--empty">
      <span className="photo-frame" aria-hidden="true" />
      <figcaption>{capitalize(label)}</figcaption>
    </figure>
  );
}

const SKY: Record<Landscape, [string, string]> = {
  meadow: ["#8cc4ea", "#dcefd9"],
  coast: ["#7db7e0", "#e4f1f4"],
  summit: ["#6f9fd2", "#dde6f2"],
};
const GROUND: Record<Landscape, string> = { meadow: "#74ad5c", coast: "#e8d6a8", summit: "#8d9a7f" };

/** One photo: the subject on its landscape's colors (the same drawing for every photo of it). */
export function PhotoCard({ photo, large }: { photo: Pick<Photo, "subjectId" | "landscape">; large?: boolean }) {
  const [top, bottom] = SKY[photo.landscape];
  const id = `ph-${photo.subjectId}-${large ? "l" : "s"}`;
  return (
    <figure className={large ? "photo photo--large" : "photo"} data-subject={photo.subjectId}>
      <svg viewBox="0 0 120 90" role="img" aria-label={capitalize(subjectName(photo.subjectId))}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={top} />
            <stop offset="1" stopColor={bottom} />
          </linearGradient>
        </defs>
        <rect width="120" height="90" fill={`url(#${id})`} />
        <rect y="62" width="120" height="28" fill={GROUND[photo.landscape]} />
        <SubjectArt id={photo.subjectId} />
      </svg>
      <figcaption>{capitalize(subjectName(photo.subjectId))}</figcaption>
    </figure>
  );
}

/** Small drawings of each subject for the album (the scene draws them in PixiJS). */
export function SubjectArt({ id }: { id: string }) {
  switch (id) {
    case "windmill":
      return (
        <g transform="translate(60 40)">
          <path d="M-9 34 L-6 -6 L6 -6 L9 34 Z" fill="#c9a77c" />
          <path d="M-7 -6 L0 -14 L7 -6 Z" fill="#8a5f3a" />
          {[0, 90, 180, 270].map((a) => (
            <rect key={a} x="-2" y="-34" width="4" height="26" fill="#f4efe6" transform={`translate(0 -8) rotate(${a + 20})`} />
          ))}
        </g>
      );
    case "ponies":
      return (
        <g fill="#8a5f3a">
          {[38, 66].map((x, k) => (
            <g key={x} transform={`translate(${x} ${66 + k * 2})`}>
              <ellipse rx="11" ry="6" />
              <rect x="-9" y="3" width="3" height="10" />
              <rect x="6" y="3" width="3" height="10" />
              <path d="M8 -3 L16 -12 L19 -8 L12 2 Z" />
            </g>
          ))}
        </g>
      );
    case "lighthouse":
      return (
        <g transform="translate(60 20)">
          <path d="M-8 44 L-5 0 L5 0 L8 44 Z" fill="#f4efe6" />
          <rect x="-6.5" y="12" width="13" height="7" fill="#d2614f" />
          <rect x="-6.5" y="30" width="15" height="7" fill="#d2614f" transform="translate(-1 0)" />
          <path d="M-7 0 L0 -9 L7 0 Z" fill="#d2614f" />
          <circle cy="-3" r="3" fill="#ffd36e" />
        </g>
      );
    case "seal_rocks":
      return (
        <g>
          <path d="M20 70 Q40 50 62 68 Q80 56 100 70 Z" fill="#7d7468" />
          {[42, 78].map((x) => (
            <ellipse key={x} cx={x} cy="58" rx="9" ry="4" fill="#5d5a5f" />
          ))}
        </g>
      );
    case "stone_arch":
      return <path d="M30 70 L36 30 Q60 6 84 30 L90 70 L76 70 L72 38 Q60 26 48 38 L44 70 Z" fill="#a08a74" />;
    case "mountain_lake":
      return (
        <g>
          <path d="M10 62 L40 26 L60 50 L84 20 L112 62 Z" fill="#93a9c6" />
          <ellipse cx="60" cy="72" rx="40" ry="8" fill="#5fa2c9" />
        </g>
      );
    default:
      return <circle cx="60" cy="50" r="14" fill="#f2a7c3" />;
  }
}

/** The album icon: "Wonders n/6", the progress the player can see at any time. */
export function AlbumButton({
  done,
  total,
  wonders,
  shots,
  onOpen,
}: {
  done: number;
  total: number;
  /** The wonders photographed so far (test hook). */
  wonders: readonly string[];
  /** Photos taken so far (test hook). */
  shots: number;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      className="btn album-button"
      data-testid="album"
      data-done={done}
      data-wonders={wonders.join(" ")}
      data-shots={shots}
      onClick={onOpen}
    >
      <span className="album-icon" aria-hidden="true" />
      {COPY.wondersProgress(done, total)}
    </button>
  );
}

/** The photo developing and flying into the album: the same for every photo. */
export function Polaroid({ subjectId, landscape, n }: { subjectId: string; landscape: Landscape; n: number }) {
  return (
    <div className="polaroid" key={n} data-testid="polaroid" data-subject={subjectId} aria-hidden="true">
      <PhotoCard photo={{ subjectId, landscape }} large />
    </div>
  );
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
