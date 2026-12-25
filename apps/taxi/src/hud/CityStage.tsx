import { useEffect, useRef } from "react";
import type { Game } from "../game.ts";
import type { Scene } from "../render/scene.ts";

/** jsdom (unit tests) has no WebGL: the city stays an empty box there. */
const canRender = () => typeof navigator !== "undefined" && !/jsdom/i.test(navigator.userAgent);

/**
 * The city canvas and the one animation loop: steps the game, then draws it. The renderer only reads
 * the game's state; nothing is logged here.
 */
export function CityStage({
  game,
  onFrame,
  onScene,
}: {
  game: Game;
  onFrame: (dt: number) => void;
  onScene: (s: Scene | null) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const frame = useRef(onFrame);
  frame.current = onFrame;

  useEffect(() => {
    const el = host.current;
    if (!el || !canRender()) return;
    let raf = 0;
    let last = 0;
    let draw: ((dt: number) => void) | null = null;
    let cleanup = () => {};
    let disposed = false;
    let drawnAt = 0;
    let pending = 0;
    let slow = 0; // the frame time, smoothed
    let drew = false; // the frame before this one drew the city
    let cost = 0; // how long such a frame takes, in ms, smoothed
    const loop = (t: number) => {
      const dt = last === 0 ? 0 : Math.min(0.25, (t - last) / 1000);
      if (drew) cost += (t - last - cost) * 0.3;
      drew = false;
      last = t;
      if (draw) {
        slow += (dt - slow) * 0.1;
        game.tick(dt);
        frame.current(dt);
        pending += dt;
        // behind a menu the city needs fewer frames; a slow computer gives most of its time to the menu,
        // however long one drawing of the city takes there
        const rest = slow > 0.05 || cost > 100 ? Math.min(5000, Math.max(450, cost * 6)) : 30;
        if (game.driving() || t - drawnAt > rest) {
          draw(pending);
          drew = true;
          pending = 0;
          drawnAt = t;
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    void (async () => {
      const [{ Application }, { createScene }, { buildCity }] = await Promise.all([
        import("pixi.js"),
        import("../render/scene.ts"),
        import("../city/build.ts"),
        document.fonts?.load("600 20px 'Fredoka Variable'"),
      ]);
      const app = new Application();
      try {
        await app.init({
          resizeTo: el,
          antialias: true,
          preference: "webgl",
          autoDensity: true,
          autoStart: false,
          resolution: Math.min(2, window.devicePixelRatio || 1),
        });
      } catch (err) {
        console.error("renderer unavailable", err);
        return;
      }
      if (disposed) return app.destroy(true);
      app.canvas.setAttribute("aria-hidden", "true");
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const scene = createScene(app, buildCity(), game.world, game.view, still);
      el.appendChild(app.canvas);
      el.dataset.ready = "true";
      onScene(scene);
      draw = (dt) => {
        scene.frame(dt);
        app.render();
      };
      cleanup = () => {
        onScene(null);
        scene.destroy();
        app.destroy(true, { children: true });
      };
    })();
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      cleanup();
    };
  }, [game, onScene]);

  return <div ref={host} className="city" role="img" aria-label="The city from above, with your cab" data-testid="city" />;
}
