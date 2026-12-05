import type { ProjectDef } from "../projects/projects.ts";

const WOOD = "#d9b384";
const WOOD_DARK = "#b98a58";
const CANVAS = "#efe7d6";

interface ToyArtProps {
  project: ProjectDef;
  /** Steps done so far (the drawing shows the toy at that stage). */
  stage: number;
  paint: Record<string, string | null>;
}

function colorOf(project: ProjectDef, id: string | null | undefined, fallback: string): string {
  return project.colors.find((c) => c.id === id)?.hex ?? fallback;
}

/** The sailboat: plank → sawn hull → nailed hull → mast and sail → painted. */
function Sailboat({ project, stage, paint }: ToyArtProps) {
  const hull = stage >= 4 ? colorOf(project, paint.hull, WOOD) : WOOD;
  const sail = stage >= 4 ? colorOf(project, paint.sail, CANVAS) : CANVAS;
  if (stage === 0) {
    return (
      <g>
        <rect x="20" y="138" width="160" height="26" rx="3" fill={WOOD} />
        <path d="M26 146h148M26 156h120" stroke={WOOD_DARK} strokeWidth="1.5" opacity="0.6" />
      </g>
    );
  }
  return (
    <g>
      {stage >= 3 && (
        <g>
          <rect x="97" y="30" width="6" height="112" rx="2" fill={WOOD_DARK} />
          <path
            d="M106 36c30 26 44 60 46 96H106z"
            fill={paint.sail && stage >= 4 ? sail : CANVAS}
            stroke="#cfc4ad"
            strokeWidth="1.5"
          />
          <path
            d="M94 50c-18 22-26 50-28 82h28z"
            fill={paint.sail && stage >= 4 ? sail : CANVAS}
            stroke="#cfc4ad"
            strokeWidth="1.5"
          />
          <rect x="94" y="128" width="12" height="8" rx="2" fill="#4f7aa6" opacity="0.85" />
        </g>
      )}
      <path d="M22 134h156c-6 18-22 30-44 30H66c-22 0-38-12-44-30z" fill={hull} />
      <path d="M22 134h156" stroke={WOOD_DARK} strokeWidth="3" />
      {stage >= 2 && (
        <g>
          <rect x="34" y="128" width="132" height="7" rx="2" fill={stage >= 4 ? hull : WOOD} stroke={WOOD_DARK} strokeWidth="1" />
          {[46, 70, 94, 118, 142, 156].map((x) => (
            <circle key={x} cx={x} cy="131.5" r="1.8" fill="#6a6f75" />
          ))}
        </g>
      )}
      <path d="M36 150c30 6 98 6 128 0" stroke={WOOD_DARK} strokeWidth="1.5" opacity="0.5" fill="none" />
    </g>
  );
}

/** Stations 2 and 3 get their full drawings in M2; until then a simple block that changes per step. */
function Placeholder({ project, stage, paint }: ToyArtProps) {
  const main = stage >= 4 ? colorOf(project, paint[project.paintParts[0]!.id], WOOD) : WOOD;
  return (
    <g>
      <rect
        x="40"
        y={150 - stage * 22}
        width="120"
        height={14 + stage * 22}
        rx="6"
        fill={main}
        stroke={WOOD_DARK}
        strokeWidth="2"
      />
    </g>
  );
}

export function ToyArt(props: ToyArtProps) {
  return (
    <svg viewBox="0 0 200 170" aria-hidden="true" focusable="false">
      {props.project.id === "sailboat" ? <Sailboat {...props} /> : <Placeholder {...props} />}
    </svg>
  );
}
