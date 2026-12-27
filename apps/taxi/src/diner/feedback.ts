/**
 * What happens after a choice, in ms: one table for all options, so that nothing the player picks
 * looks better, sounds better or takes longer (PRD §5.1). `diner.test.ts` runs both options of
 * every choice against it. The waits are short enough for a slow player (12 s per step) to reach the
 * newspaper in the 65 s before the logbook, also in break 2 with its voucher (tested).
 */
export const FEEDBACK = {
  /** The dish is eaten: the same bites in the same time. */
  eatMs: 2200,
  /** After "Keep" or "Change", and after "Read this one". */
  settleMs: 700,
  /** "It clicks open." stays on the counter this long. */
  openedMs: 2400,
  /** The driver's words after the voucher: as long after either answer. */
  replyMs: 1800,
  /** Writing one field of the logbook: a page of three takes about 10 s, now or at the end of the shift. */
  writeMs: 3000,
} as const;
