import type { Application } from "pixi.js";
import { useEffect, useRef } from "react";

/** jsdom (unit tests) has no WebGL: the stage stays an empty box there. */
function canRender(): boolean {
  return typeof navigator !== "undefined" && !/jsdom/i.test(navigator.userAgent);
}

/**
 * Mounts a PixiJS application (2D canvas for the sky, the landscapes and the kite; wind traveller K0) and
 * hands it to `setup`, which draws and animates. Game state and measurement live outside the
 * renderer: `setup` only reads them. Nothing is logged here.
 */
export function PixiStage({
  setup,
  label,
  className,
}: {
  setup: (app: Application) => void | (() => void);
  label: string;
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const setupRef = useRef(setup);
  setupRef.current = setup;

  useEffect(() => {
    const el = host.current;
    if (!el || !canRender()) return;
    let disposed = false;
    let app: Application | null = null;
    let teardown: void | (() => void);
    void (async () => {
      const { Application } = await import("pixi.js");
      const a = new Application();
      try {
        await a.init({
          resizeTo: el,
          antialias: true,
          backgroundAlpha: 0,
          preference: "webgl",
          autoDensity: true,
          resolution: window.devicePixelRatio || 1,
        });
      } catch (err) {
        console.error("renderer unavailable", err);
        return;
      }
      if (disposed) {
        a.destroy(true);
        return;
      }
      app = a;
      a.canvas.setAttribute("aria-hidden", "true");
      el.appendChild(a.canvas);
      teardown = setupRef.current(a);
    })();
    return () => {
      disposed = true;
      if (typeof teardown === "function") teardown();
      app?.destroy(true, { children: true });
    };
  }, []);

  return <div ref={host} className={className} role="img" aria-label={label} data-testid="pixi-stage" />;
}
