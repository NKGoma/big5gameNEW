import type { KiteDesign } from "@little-worlds/schema";
import { KITE_HEX } from "./colors.ts";
import { OUTLINES, tailAnchor } from "./shapes.ts";

/** The kite as SVG (designer preview, journal pages). Decorative unless a label is given. */
export function KiteArt({ design, size = 160, label }: { design: KiteDesign; size?: number; label?: string }) {
  const [main, accent] = design.colors.map((c) => KITE_HEX[c]) as [string, string];
  const pts = OUTLINES[design.shape].map(([x, y]) => `${x},${y}`).join(" ");
  const [tx, ty] = tailAnchor(design.shape);
  const id = `clip-${design.shape}`;
  return (
    <svg
      viewBox="-60 -60 120 170"
      width={size}
      height={(size * 170) / 120}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className="kite-art"
    >
      <defs>
        <clipPath id={id}>
          <polygon points={pts} />
        </clipPath>
      </defs>
      <polygon points={pts} fill={main} stroke="#3b3a4a" strokeOpacity="0.35" strokeWidth="1.5" />
      <g clipPath={`url(#${id})`}>
        {design.pattern === "stripes" &&
          [-36, -12, 12, 36].map((x) => <rect key={x} x={x - 5} y={-60} width={10} height={120} fill={accent} />)}
        {design.pattern === "dots" &&
          [
            [-14, -14],
            [14, -14],
            [0, 6],
            [-16, 22],
            [16, 22],
          ].map(([x, y]) => <circle key={`${x},${y}`} cx={x} cy={y} r={6} fill={accent} />)}
        {design.pattern === "sun" && <circle cx={0} cy={0} r={15} fill={accent} />}
        {design.pattern === "plain" && <polygon points={pts} fill="none" stroke={accent} strokeWidth="6" />}
      </g>
      <line
        x1={OUTLINES[design.shape][0]![0]}
        y1={OUTLINES[design.shape][0]![1]}
        x2={tx}
        y2={ty}
        stroke="#3b3a4a"
        strokeOpacity="0.3"
      />
      <Tail kind={design.tail} x={tx} y={ty} color={accent} />
    </svg>
  );
}

function Tail({ kind, x, y, color }: { kind: KiteDesign["tail"]; x: number; y: number; color: string }) {
  const path = `M ${x} ${y} C ${x + 14} ${y + 18}, ${x - 14} ${y + 34}, ${x} ${y + 52} S ${x + 8} ${y + 80}, ${x - 2} ${y + 96}`;
  return (
    <g>
      <path d={path} fill="none" stroke="#3b3a4a" strokeOpacity="0.45" strokeWidth="1.5" />
      {kind === "ribbons" &&
        [0.3, 0.6, 0.9].map((k) => (
          <rect key={k} x={x - 7 + (k === 0.6 ? 4 : -2)} y={y + 96 * k - 3} width={14} height={6} rx={3} fill={color} />
        ))}
      {kind === "bows" &&
        [0.3, 0.6, 0.9].map((k) => (
          <path
            key={k}
            d={`M ${x - 9} ${y + 96 * k - 6} L ${x} ${y + 96 * k} L ${x - 9} ${y + 96 * k + 6} Z M ${x + 9} ${y + 96 * k - 6} L ${x} ${y + 96 * k} L ${x + 9} ${y + 96 * k + 6} Z`}
            fill={color}
          />
        ))}
      {kind === "streamer" && <path d={path} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" opacity="0.9" />}
    </g>
  );
}
