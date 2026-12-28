import type { FrameStyle } from "@little-worlds/schema";
import type { CSSProperties } from "react";
import { useApp, useArtworkLabel } from "../config/AppContext.tsx";

/**
 * A framed artwork. The frame is drawn around the image (padding + background), never over it;
 * the image keeps its exact aspect ratio and is never filtered, tinted or cropped.
 */
export function Painting({ id, frame, full = false }: { id: string; frame: FrameStyle; full?: boolean }) {
  const { byId, assetUrl } = useApp();
  const label = useArtworkLabel();
  const art = byId.get(id);
  if (!art) return null;
  return (
    <div className={`painting frame--${frame}`} style={{ "--r": art.width / art.height } as CSSProperties} data-artwork={id}>
      <img
        className="painting-img"
        src={assetUrl(full ? art.image : art.thumb)}
        alt={label(id)}
        width={art.width}
        height={art.height}
        draggable={false}
        decoding="async"
      />
    </div>
  );
}
