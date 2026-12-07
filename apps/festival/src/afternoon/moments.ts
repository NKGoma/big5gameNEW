import type { VillagerId } from "@little-worlds/schema";

/**
 * The scheduled invitations of day 1 (PRD §5.3), by afternoon clock time (active time). Group
 * decisions come from `data/group-decisions.json`; the gathering and the sunset are below.
 * Lines are TO VERIFY.
 */
export const INVITATIONS: readonly { inviteId: number; atMs: number; villagerId: VillagerId }[] = [
  { inviteId: 1, atMs: 90_000, villagerId: "bea" },
  { inviteId: 2, atMs: 330_000, villagerId: "emil" },
  { inviteId: 3, atMs: 480_000, villagerId: "gio" },
];

/** The lantern bell (PRD §5.3, 4:30). */
export const GATHERING_AT_MS = 270_000;
/** Floating a practice lantern (with the group at the square, or alone): the same length either way. */
export const FLOAT_MS = 20_000;
/** The lantern release at sunset (PRD §5.1: 1:00). */
export const FINALE_MS = 60_000;

/** A moment that falls during an activity waits for its next natural pause, at most this long. */
export const MAX_DEFER_MS = 20_000;

export type Moment =
  | { kind: "invitation"; inviteId: number; villagerId: VillagerId }
  | { kind: "decision"; decisionId: number }
  | { kind: "gathering" }
  | { kind: "sunset" };

export interface MomentQueueDeps {
  /** Session time. */
  now: () => number;
  timers: { setTimeout(fn: () => void, ms: number): unknown; clearTimeout(h: unknown): void };
  /** True while an activity step is playing (not a natural pause): the moment may wait ≤ 20 s. */
  midStep: () => boolean;
  /** True while another dialog is open: the moment waits until it closes, whatever the delay. */
  blocked: () => boolean;
  /** Shows the moment. `deferredMs`: session ms it waited. */
  show: (m: Moment, deferredMs: number) => void;
}

/**
 * Fires every moment for every player, wherever they are (PRD §5.3): at once if the player is at a
 * natural pause, else at the next pause, or after MAX_DEFER_MS at the latest. Moments queue in
 * order; one dialog at a time.
 */
export function createMomentQueue(deps: MomentQueueDeps) {
  const pending: { m: Moment; dueAt: number; forced: boolean; timer: unknown }[] = [];

  const flush = (force: boolean) => {
    while (pending.length > 0 && !deps.blocked()) {
      const head = pending[0]!;
      if (!force && !head.forced && deps.midStep()) return;
      pending.shift();
      deps.timers.clearTimeout(head.timer);
      deps.show(head.m, Math.round(deps.now() - head.dueAt));
      force = false; // only the moment whose deadline passed skips the pause
    }
  };

  return {
    /** The clock reached the moment's time. */
    due(m: Moment) {
      const entry = { m, dueAt: deps.now(), forced: false, timer: null as unknown };
      entry.timer = deps.timers.setTimeout(() => {
        entry.forced = true;
        if (pending[0] === entry) flush(true);
      }, MAX_DEFER_MS);
      pending.push(entry);
      flush(false);
    },
    /** A natural pause, or a dialog closed: show what is waiting. */
    pause() {
      flush(false);
    },
    get waiting(): number {
      return pending.length;
    },
  };
}
