import { useEffect, useRef, useState } from "react";
import { useApp, useArtworkLabel } from "../config/AppContext.tsx";
import { sfx } from "../ui/audio.ts";
import { ZoomableImage } from "../ui/ZoomableImage.tsx";
import { RatingScale, type RatingVariant } from "./RatingScale.tsx";

export const ADVANCE_DELAY_MS = 300;

interface Props {
  variant: RatingVariant;
  onComplete: () => void;
}

/**
 * One artwork per screen, in the participant's archive order; no back, no skip.
 * Selecting a value advances after 300 ms (a change within that window restarts it and is
 * logged as changedWithin300ms). Latency runs from the image's load event to the first
 * selection. Ratings are logged and then forgotten: nothing else in the app reads them.
 */
export function RatingSequence({ variant, onComplete }: Props) {
  const { order, byId, session, config, assetUrl } = useApp();
  const label = useArtworkLabel();
  const [index, setIndex] = useState(0);
  const [value, setValue] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const shownIndex = useRef(-1);
  const loadedAt = useRef<number | null>(null);
  const firstLatency = useRef<number | null>(null);
  const changed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const done = useRef(false);

  const id = order[index] as string;
  const art = byId.get(id);

  // Log the screen once per index (guarded, so a re-run of the effect cannot double-log).
  useEffect(() => {
    if (shownIndex.current === index || done.current) return;
    shownIndex.current = index;
    session.logger.log("rating_shown", { artworkId: id, index });
    session.viewing.open(id, "thumb");
  }, [index, id, session]);

  // Preload the next two images so loading time doesn't vary.
  useEffect(() => {
    for (const next of order.slice(index + 1, index + 3)) {
      const a = byId.get(next);
      if (a) new Image().src = assetUrl(a.image);
    }
  }, [index, order, byId, assetUrl]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const markLoaded = () => {
    if (loadedAt.current === null) loadedAt.current = session.logger.now();
    setLoaded(true);
  };

  const advance = (finalValue: number) => {
    timer.current = null;
    session.logger.log("rating_given", {
      artworkId: id,
      index,
      value: finalValue,
      latencyMs: Math.round(firstLatency.current ?? 0),
      changedWithin300ms: changed.current,
    });
    session.viewing.close();
    loadedAt.current = null;
    firstLatency.current = null;
    changed.current = false;
    setValue(null);
    setLoaded(false);
    if (index + 1 >= order.length) {
      done.current = true;
      onComplete();
    } else {
      setIndex(index + 1);
    }
  };

  const onSelect = (v: number) => {
    if (!loaded || done.current) return;
    sfx("select");
    if (firstLatency.current === null) {
      firstLatency.current = session.logger.now() - (loadedAt.current ?? session.logger.now());
    } else if (v !== value) {
      changed.current = true;
    }
    setValue(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => advance(v), ADVANCE_DELAY_MS);
  };

  if (!art) return null;
  const counter = config.ratingScale.showCounter ? `${index + 1} / ${order.length}` : null;

  return (
    <section className={`rating rating--${variant}`} aria-label="Rating" data-testid="rating-screen">
      {counter && (
        <p className="rating-counter" aria-live="polite" data-testid="rating-counter">
          {counter}
        </p>
      )}
      <div className={`rating-stage ${variant === "archive" ? "crate" : ""}`} key={id}>
        {variant === "archive" && <div className="crate-lid" aria-hidden="true" />}
        <ZoomableImage
          artworkId={id}
          src={assetUrl(art.image)}
          alt={label(id)}
          width={art.width}
          height={art.height}
          onLoad={markLoaded}
          onError={markLoaded}
          className="rating-image"
          // Same size formula in Modes A and B (the crate frame sits outside it), so the artwork is
          // displayed at the same size in both modes.
          style={{ width: `min(var(--rating-max-w), calc(var(--rating-max-h) * ${art.width / art.height}))` }}
        />
      </div>
      <RatingScale value={value} disabled={!loaded} onSelect={onSelect} variant={variant} />
    </section>
  );
}
