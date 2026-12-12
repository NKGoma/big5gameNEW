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
  if (stage === 0) return <Plank />;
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

/** The plank every toy starts from (stage 0). */
function Plank() {
  return (
    <g>
      <rect x="20" y="138" width="160" height="26" rx="3" fill={WOOD} />
      <path d="M26 146h148M26 156h120" stroke={WOOD_DARK} strokeWidth="1.5" opacity="0.6" />
    </g>
  );
}

const IRON = "#3b3936";
const SCREW = "#8b9096";

/** The locomotive: plank → sawn boiler and cab → screwed-on wheels → chimney → painted. */
function Locomotive({ project, stage, paint }: ToyArtProps) {
  if (stage === 0) return <Plank />;
  const body = stage >= 4 ? colorOf(project, paint.body, WOOD) : WOOD;
  const cab = stage >= 4 ? colorOf(project, paint.cab, WOOD) : WOOD;
  const trim = stage >= 4 ? "rgb(0 0 0 / 0.18)" : WOOD_DARK;
  const lift = stage >= 2 ? 0 : 14; // before its wheels the body rests on the bench
  return (
    <g>
      <g transform={`translate(0 ${lift})`}>
        {stage >= 3 && (
          <g>
            <rect x="128" y="74" width="14" height="26" rx="2" fill={stage >= 4 ? IRON : WOOD_DARK} />
            <rect x="123" y="66" width="24" height="10" rx="3" fill={stage >= 4 ? IRON : WOOD_DARK} />
            <path d="M166 124l14 14h-14z" fill={stage >= 4 ? IRON : WOOD_DARK} />
          </g>
        )}
        <rect x="64" y="96" width="104" height="40" rx="18" fill={body} />
        <path d="M70 104h90M92 98v36M118 98v36M144 98v36" stroke={trim} strokeWidth="1.5" fill="none" opacity="0.7" />
        <rect x="26" y="70" width="52" height="66" rx="4" fill={cab} />
        <rect x="21" y="62" width="62" height="10" rx="3" fill={cab} stroke={trim} strokeWidth="1.2" />
        <rect x="38" y="82" width="26" height="20" rx="3" fill="#cfe6f2" stroke={trim} strokeWidth="1.5" />
        <rect x="24" y="134" width="146" height="9" rx="2" fill={WOOD_DARK} />
      </g>
      {stage >= 2 &&
        [52, 94, 136].map((x) => (
          <g key={x}>
            <circle cx={x} cy="148" r="15" fill={stage >= 4 ? IRON : WOOD_DARK} />
            <circle cx={x} cy="148" r="9" fill="none" stroke={stage >= 4 ? "#6d6a66" : WOOD} strokeWidth="2" />
            <circle cx={x} cy="148" r="3" fill={SCREW} />
          </g>
        ))}
    </g>
  );
}

/** The birdhouse: plank → sawn panels → clamped walls → roof and perch → painted. */
function Birdhouse({ project, stage, paint }: ToyArtProps) {
  if (stage === 0) return <Plank />;
  const walls = stage >= 4 ? colorOf(project, paint.walls, WOOD) : WOOD;
  const roof = stage >= 4 ? colorOf(project, paint.roof, WOOD_DARK) : WOOD_DARK;
  if (stage === 1) {
    // the cut pieces lie side by side: front, back, two sides
    return (
      <g>
        <path d="M24 164v-30l22-16 22 16v30z" fill={WOOD} stroke={WOOD_DARK} strokeWidth="1.2" />
        <circle cx="46" cy="144" r="7" fill={WOOD_DARK} />
        <path d="M74 164v-30l22-16 22 16v30z" fill={WOOD} stroke={WOOD_DARK} strokeWidth="1.2" />
        <rect x="124" y="134" width="24" height="30" rx="2" fill={WOOD} stroke={WOOD_DARK} strokeWidth="1.2" />
        <rect x="152" y="134" width="24" height="30" rx="2" fill={WOOD} stroke={WOOD_DARK} strokeWidth="1.2" />
      </g>
    );
  }
  return (
    <g>
      <path d="M58 164V100l42-32 42 32v64z" fill={walls} />
      <path d="M58 164V100l42-32 42 32v64z" fill="none" stroke="rgb(0 0 0 / 0.15)" strokeWidth="1.5" />
      <path d="M62 120h76M62 142h76" stroke="rgb(0 0 0 / 0.1)" strokeWidth="1.5" />
      <circle cx="100" cy="112" r="12" fill="#4a3324" />
      {stage >= 3 && (
        <g>
          <path d="M44 106l56-46 56 46-8 8-48-39-48 39z" fill={roof} />
          <path d="M44 106l56-46 56 46" fill="none" stroke="rgb(0 0 0 / 0.18)" strokeWidth="1.5" />
          <rect x="97" y="130" width="6" height="16" rx="3" fill={WOOD_DARK} transform="rotate(90 100 138)" />
          <circle cx="100" cy="52" r="6" fill="none" stroke={IRON} strokeWidth="2.5" />
        </g>
      )}
    </g>
  );
}

const DRAWINGS = { sailboat: Sailboat, locomotive: Locomotive, birdhouse: Birdhouse } as const;

export function ToyArt(props: ToyArtProps) {
  const Drawing = DRAWINGS[props.project.id];
  return (
    <svg viewBox="0 0 200 170" aria-hidden="true" focusable="false">
      <Drawing {...props} />
    </svg>
  );
}
