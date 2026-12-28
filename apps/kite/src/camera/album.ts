import type { Landscape } from "@little-worlds/schema";
import type { Logger } from "@little-worlds/measurement";
import { createStore, type StoreApi } from "zustand/vanilla";
import type { SkyPoint } from "../flight/flight.ts";
import { bestInFrame, nearestInFrame, type Subject } from "./camera.ts";
import { WONDERS } from "./subjects.ts";

/**
 * The camera and the album for grandma (photo journey spec §2–3). Snap takes a photo of the
 * subject most inside the viewfinder if it is at least 60% in frame; otherwise nothing happens
 * (the press is still logged, as `subjectType: "none"`). Every photo gets the same polaroid
 * feedback, at every moment and in every event window. The album keeps the latest photo of each
 * subject; retakes are logged. Logging happens only here, called from handlers.
 */

/** How long the polaroid develops and flies into the album (identical for every photo). */
export const POLAROID_MS = 1_800;

export type WindowContext = "baseline" | "cue" | "interruption" | "recovery" | "none";

export interface Photo {
  subjectId: string;
  landscape: Landscape;
  /** How many times this subject was photographed (1 = first photo). */
  takes: number;
  /** Where the kite was (the album draws the photo from it). */
  kite: SkyPoint;
  view: number;
}

export interface AlbumState {
  photos: Record<string, Photo>;
  /** The polaroid developing now (the same for every photo). */
  polaroid: { subjectId: string; n: number; until: number } | null;
  shots: number;
  album: { since: number } | null;
}

export interface AlbumDeps {
  logger: Logger;
  now: () => number;
  timers: { setTimeout(fn: () => void, ms: number): unknown; clearTimeout(h: unknown): void };
}

export interface SnapContext {
  landscape: Landscape;
  subjects: readonly Subject[];
  kite: SkyPoint;
  view: number;
  /** Subjects that cannot be photographed now (a wonder under the interruption's mist). */
  hidden: ReadonlySet<string>;
  windowContext: WindowContext;
}

export type Album = ReturnType<typeof createAlbum>;

export const wondersDone = (photos: Record<string, Photo>) => WONDERS.filter((w) => photos[w.id]).length;

export function createAlbum(deps: AlbumDeps) {
  let polaroidTimer: unknown = null;
  const store: StoreApi<AlbumState> = createStore<AlbumState>()(() => ({ photos: {}, polaroid: null, shots: 0, album: null }));

  return {
    store,
    /** Snap (button or S). Returns the subject photographed, or null if nothing was in frame. */
    snap(c: SnapContext): Subject | null {
      const s = store.getState();
      const got = bestInFrame(c.subjects, c.kite, c.view, c.hidden);
      if (!got) {
        const near = nearestInFrame(c.subjects, c.kite, c.view);
        deps.logger.log("photo_snap", {
          subjectId: near && c.hidden.has(near.subject.id) ? near.subject.id : "none",
          subjectType: "none",
          landscape: c.landscape,
          inFramePct: round3(near?.pct ?? 0),
          isRetake: false,
          windowContext: c.windowContext,
          covered: !!near && c.hidden.has(near.subject.id),
          movementType: "snap",
        });
        return null;
      }
      const prev = s.photos[got.subject.id];
      deps.logger.log("photo_snap", {
        subjectId: got.subject.id,
        subjectType: got.subject.type,
        landscape: c.landscape,
        inFramePct: round3(got.pct),
        isRetake: !!prev,
        windowContext: c.windowContext,
        covered: false,
        movementType: "snap",
      });
      const n = s.shots + 1;
      if (polaroidTimer !== null) deps.timers.clearTimeout(polaroidTimer);
      polaroidTimer = deps.timers.setTimeout(() => {
        polaroidTimer = null;
        store.setState({ polaroid: null });
      }, POLAROID_MS);
      store.setState({
        shots: n,
        polaroid: { subjectId: got.subject.id, n, until: deps.now() + POLAROID_MS },
        photos: {
          ...s.photos,
          [got.subject.id]: {
            subjectId: got.subject.id,
            landscape: c.landscape,
            takes: (prev?.takes ?? 0) + 1,
            kite: c.kite,
            view: c.view,
          },
        },
      });
      return got.subject;
    },
    openAlbum() {
      if (store.getState().album) return;
      deps.logger.log("album_open", { wondersDone: wondersDone(store.getState().photos) });
      store.setState({ album: { since: deps.now() } });
    },
    closeAlbum() {
      const a = store.getState().album;
      if (!a) return;
      deps.logger.log("album_close", {
        openMs: Math.round(deps.now() - a.since),
        wondersDone: wondersDone(store.getState().photos),
      });
      store.setState({ album: null });
    },
    stop() {
      if (polaroidTimer !== null) deps.timers.clearTimeout(polaroidTimer);
      polaroidTimer = null;
    },
  };
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;
