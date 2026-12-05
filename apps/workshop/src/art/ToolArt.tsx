import type { ToolId } from "@little-worlds/schema";

/**
 * Tool drawings, lying flat in a 120 × 40 box (handle on the left). On a hook the same drawing
 * is turned upright. Every tool gets the same plain treatment wherever it is.
 */
function Shape({ tool }: { tool: ToolId }) {
  switch (tool) {
    case "hammer":
      return (
        <g>
          <rect x="6" y="17" width="82" height="9" rx="4" fill="#b98552" />
          <rect x="6" y="17" width="82" height="3" rx="1.5" fill="#cf9d6a" />
          <path d="M86 6h14c4 0 7 3 7 7v16c0 4-3 7-7 7H86z" fill="#5d6268" />
          <path d="M107 12l9-3v24l-9-3z" fill="#4a4e53" />
          <rect x="86" y="6" width="21" height="4" rx="2" fill="#80868d" />
        </g>
      );
    case "screwdriver":
      return (
        <g>
          <rect x="6" y="11" width="44" height="18" rx="8" fill="#c8553d" />
          <rect x="10" y="13" width="36" height="4" rx="2" fill="#e07b62" />
          <rect x="50" y="15" width="8" height="10" rx="2" fill="#8d9298" />
          <rect x="58" y="18" width="50" height="4" fill="#a4a9ae" />
          <path d="M108 17l8 3-8 3z" fill="#8d9298" />
        </g>
      );
    case "brush":
      return (
        <g>
          <rect x="4" y="16" width="62" height="8" rx="4" fill="#d9a35b" />
          <circle cx="10" cy="20" r="2" fill="#a77a3e" />
          <path d="M66 13h16v14H66z" fill="#a9adb2" />
          <path d="M82 12c10 0 22 2 32 8-10 6-22 8-32 8z" fill="#3d3127" />
          <path d="M82 15c8 0 18 2 26 5-8 3-18 5-26 5z" fill="#5a4838" />
        </g>
      );
    case "clamp":
      return (
        <g>
          <path d="M16 6h70v8H26v12h60v8H16z" fill="#4f7aa6" />
          <rect x="16" y="6" width="70" height="3" fill="#6f98c2" />
          <rect x="84" y="2" width="6" height="36" rx="2" fill="#7c8288" />
          <rect x="90" y="16" width="26" height="8" rx="3" fill="#b98552" />
          <rect x="74" y="16" width="10" height="8" rx="2" fill="#a3a8ad" />
        </g>
      );
    case "saw":
      return (
        <g>
          <path d="M4 10c0-3 3-6 6-6h22c3 0 6 3 6 6v20c0 3-3 6-6 6H10c-3 0-6-3-6-6z" fill="#b98552" />
          <rect x="12" y="13" width="18" height="12" rx="5" fill="#f2e6d4" />
          <path d="M38 8h76l2 14-78 10z" fill="#b9bfc5" />
          <path
            d="M38 32l78-10v4l-3 2-3-2-3 2-3-2-3 2-3-2-3 2-3-2-3 2-3-2-3 2-3-2-3 2-3-2-3 2-3-2-3 2-3-2-3 2-3-2-3 2-3-2-3 2-3-2-3 2-3-2-3 2-3-2-3 2z"
            fill="#9aa1a8"
          />
          <path d="M38 8h76v3H38z" fill="#d5dade" />
        </g>
      );
    case "sanding_block":
      return (
        <g>
          <rect x="22" y="8" width="76" height="20" rx="5" fill="#c99a6b" />
          <rect x="22" y="8" width="76" height="5" rx="2.5" fill="#ddb385" />
          <rect x="20" y="26" width="80" height="8" rx="2" fill="#a88c5e" />
          <path d="M24 28h72v4H24z" fill="#bca476" />
        </g>
      );
  }
}

export function ToolArt({ tool, upright = false }: { tool: ToolId; upright?: boolean }) {
  return upright ? (
    <svg viewBox="0 0 40 120" aria-hidden="true" focusable="false">
      <g transform="translate(40 0) rotate(90)">
        <Shape tool={tool} />
      </g>
    </svg>
  ) : (
    <svg viewBox="0 0 120 40" aria-hidden="true" focusable="false">
      <Shape tool={tool} />
    </svg>
  );
}
