import type { ActivityTracker } from "./activity.ts";
import type { TimerApi } from "./env.ts";
import type { Logger } from "./logger.ts";

export type OpenSource = "thumb" | "arrow" | "slot";
export type ZoomInput = "wheel" | "pinch" | "button";

export const ZOOM_DEBOUNCE_MS = 250;
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

/**
 * Tracks artwork viewing (open/close, zoom, pan) and turns it into events. Game components
 * report what happened; durations and maxima are computed here, never in the game layer.
 */
export class ViewingTracker {
  private current: { artworkId: string; openedAt: number; maxZoom: number } | null = null;
  private pendingZoom: { artworkId: string; from: number; to: number; input: ZoomInput; timer: unknown } | null = null;
  private pan: { artworkId: string; startedAt: number } | null = null;

  constructor(
    private readonly logger: Logger,
    private readonly activity: ActivityTracker,
    private readonly timers: TimerApi,
  ) {}

  get openArtworkId(): string | null {
    return this.current?.artworkId ?? null;
  }

  open(artworkId: string, source: OpenSource): void {
    if (this.current) this.close();
    this.current = { artworkId, openedAt: this.logger.now(), maxZoom: MIN_ZOOM };
    this.logger.log("artwork_open", { artworkId, source });
  }

  close(): void {
    const cur = this.current;
    if (!cur) return;
    this.endPan();
    this.flushZoom();
    const now = this.logger.now();
    this.current = null;
    this.logger.log("artwork_close", {
      artworkId: cur.artworkId,
      openMs: Math.round(now - cur.openedAt),
      activeMs: Math.round(this.activity.activeMsBetween(cur.openedAt, now)),
      maxZoom: round2(cur.maxZoom),
    });
  }

  /** Report a scale change. Consecutive changes are merged until 250 ms of quiet. */
  zoom(artworkId: string, fromScale: number, toScale: number, input: ZoomInput): void {
    const from = clampZoom(fromScale);
    const to = clampZoom(toScale);
    if (from === to) return;
    if (this.current?.artworkId === artworkId) this.current.maxZoom = Math.max(this.current.maxZoom, to);
    const p = this.pendingZoom;
    if (p && (p.artworkId !== artworkId || p.input !== input)) this.flushZoom();
    if (this.pendingZoom) {
      this.pendingZoom.to = to;
      this.timers.clearTimeout(this.pendingZoom.timer);
      this.pendingZoom.timer = this.timers.setTimeout(() => this.flushZoom(), ZOOM_DEBOUNCE_MS);
    } else {
      this.pendingZoom = {
        artworkId,
        from,
        to,
        input,
        timer: this.timers.setTimeout(() => this.flushZoom(), ZOOM_DEBOUNCE_MS),
      };
    }
  }

  flushZoom(): void {
    const p = this.pendingZoom;
    if (!p) return;
    this.timers.clearTimeout(p.timer);
    this.pendingZoom = null;
    if (round2(p.from) === round2(p.to)) return;
    this.logger.log("zoom", { artworkId: p.artworkId, fromScale: round2(p.from), toScale: round2(p.to), input: p.input });
  }

  startPan(artworkId: string): void {
    if (this.pan) return;
    this.pan = { artworkId, startedAt: this.logger.now() };
  }

  endPan(): void {
    const p = this.pan;
    if (!p) return;
    this.pan = null;
    this.logger.log("pan", { artworkId: p.artworkId, durationMs: Math.round(this.logger.now() - p.startedAt) });
  }
}

export function clampZoom(s: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, s));
}

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}
