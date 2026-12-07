import type { Tin } from "@little-worlds/schema";

/** A lidded tin on the shelf. Open: the lid leans against it and the contents show. */
export function TinArt({
  tin,
  open,
  contents,
  paintHex,
}: {
  tin: Tin;
  open: boolean;
  contents: "nails" | "screws" | "paint";
  paintHex?: string;
}) {
  const body = tin === "paint" ? "#d9d4c7" : "#9aa3a9";
  const band = tin === "paint" ? "#c9b48a" : "#7d868d";
  return (
    <svg viewBox="0 0 80 70" aria-hidden="true" focusable="false">
      <ellipse cx="34" cy="66" rx="26" ry="3" fill="rgb(0 0 0 / 0.12)" />
      <path d="M10 22h48v38c0 4-11 7-24 7S10 64 10 60z" fill={body} />
      <rect x="10" y="36" width="48" height="12" fill={band} />
      {contents === "paint" && <circle cx="34" cy="42" r="4" fill={paintHex ?? "#c2452d"} />}
      {contents !== "paint" && <path d="M27 42h14M33 38v8" stroke="#e8ecef" strokeWidth="2.5" strokeLinecap="round" />}
      <ellipse cx="34" cy="22" rx="24" ry="6" fill={open ? "#4a443c" : "#b5bcc1"} />
      {open && contents === "paint" && <ellipse cx="34" cy="23" rx="20" ry="4.5" fill={paintHex ?? "#c2452d"} />}
      {open && contents !== "paint" && (
        <g stroke="#cfd5d9" strokeWidth="2" strokeLinecap="round">
          <path d="M22 22l6 3M30 20l4 5M38 21l6 2M27 25l7-1M41 25l5-3" />
        </g>
      )}
      {open ? (
        <g transform="translate(62 30) rotate(78)">
          <ellipse cx="0" cy="0" rx="24" ry="6" fill="#c3c9cd" />
          <ellipse cx="0" cy="-1.5" rx="20" ry="4" fill="#d6dbde" />
        </g>
      ) : (
        <g>
          <ellipse cx="34" cy="19" rx="25" ry="6.5" fill="#c3c9cd" />
          <ellipse cx="34" cy="17.5" rx="21" ry="4.5" fill="#d6dbde" />
        </g>
      )}
    </svg>
  );
}

/** A small wood scrap (the same few shapes, by index). */
export function ScrapArt({ variant }: { variant: number }) {
  const shapes = ["M2 10l10-7 14 2 6 6-12 5-14-1z", "M3 6l20-3 9 7-6 7-19-2z", "M4 12l6-9 18 3 3 8-16 3z"];
  return (
    <svg viewBox="0 0 34 20" aria-hidden="true" focusable="false">
      <path d={shapes[variant % shapes.length]} fill="#d8b07f" stroke="#b88a57" strokeWidth="1.2" />
      <path d="M9 9h12" stroke="#c49a69" strokeWidth="1" />
    </svg>
  );
}

export function BinArt() {
  return (
    <svg viewBox="0 0 100 120" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path d="M8 18h84l-8 98H16z" fill="#8a5d37" />
      <path d="M8 18h84l-1 10H9z" fill="#a7774c" />
      <path d="M22 34l4 74M50 34v74M78 34l-4 74" stroke="#7a5030" strokeWidth="3" />
    </svg>
  );
}

/** The pre-cut ridge piece for the birdhouse roof (planning aids, PRD §7.3): a small wooden prism. */
export function RidgeArt() {
  return (
    <svg viewBox="0 0 44 22" aria-hidden="true" focusable="false">
      <path d="M2 19 L22 3 L42 19 Z" fill="#c99a68" />
      <path d="M22 3 L42 19 L36 19 L19 6 Z" fill="#b07f50" />
      <path d="M2 19 H42" stroke="#8c6239" strokeWidth="2" />
    </svg>
  );
}
