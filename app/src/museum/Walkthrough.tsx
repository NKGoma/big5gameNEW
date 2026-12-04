import { useRef, useState } from "react";
import { useApp, useMeasurement } from "../config/AppContext.tsx";
import { useMuseum } from "./MuseumContext.tsx";
import { Painting } from "./Painting.tsx";
import { Room } from "./Room.tsx";

/**
 * A slow pan across the finished wall, with optional plaques (title and artist, only here and
 * only if config.showPlaquesInWalkthrough). No score, profile or judgment of any kind.
 */
export function Walkthrough({ onKeepDecorating, onFinish }: { onKeepDecorating: () => void; onFinish: () => void }) {
  const { config, byId } = useApp();
  const session = useMeasurement();
  const settings = useMuseum((s) => s.settings);
  const wall = useMuseum((s) => s.wall);
  const roomRef = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const [finishing, setFinishing] = useState(false);

  const saveImage = async () => {
    if (!roomRef.current || saving) return;
    session.logger.log("save_image", {});
    setSaving(true);
    try {
      const { toPng } = await import("html-to-image");
      const url = await toPng(roomRef.current, { pixelRatio: 2, cacheBust: false });
      const a = document.createElement("a");
      a.href = url;
      a.download = "my-tiny-museum.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      console.warn("[tiny-museum] save image failed", err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="walkthrough" data-testid="walkthrough">
      <div className="walkthrough-viewport">
        <div className="walkthrough-pan">
          <Room
            ref={roomRef}
            settings={settings}
            className="room--view room--fit"
            renderSlot={(i) => {
              const id = wall[i];
              const art = id ? byId.get(id) : undefined;
              return (
                <div className="slot is-view">
                  {id && <Painting id={id} frame={settings.frames[i] ?? "thin-black"} full />}
                  {art && config.showPlaquesInWalkthrough && (
                    <div className="plaque" data-testid="plaque">
                      <span className="plaque-title">{art.title}</span>
                      <span className="plaque-artist">
                        {art.artist}
                        {art.year ? `, ${art.year}` : ""}
                      </span>
                    </div>
                  )}
                </div>
              );
            }}
          />
        </div>
      </div>
      <div className="walkthrough-bar">
        <button
          type="button"
          className="btn btn--tool"
          onClick={() => void saveImage()}
          disabled={saving}
          data-testid="save-image"
        >
          {saving ? "Saving…" : "Save image"}
        </button>
        <button type="button" className="btn btn--tool" onClick={onKeepDecorating} data-testid="keep-decorating">
          Keep decorating
        </button>
        <button
          type="button"
          className="btn btn--primary"
          disabled={finishing}
          onClick={() => {
            setFinishing(true);
            onFinish();
          }}
          data-testid="finish"
        >
          Finish
        </button>
      </div>
    </main>
  );
}
