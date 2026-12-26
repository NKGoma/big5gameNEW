/**
 * What happens after a choice, in ms: one table for all options, so that nothing the player picks
 * looks better, sounds better or takes longer (PRD §5.1). `diner.test.ts` runs both options of
 * every choice against it.
 */
export const FEEDBACK = {
  /** The dish is eaten: the same bites in the same time. */
  eatMs: 4200,
  /** After "Keep" or "Change", and after "Read this one". */
  settleMs: 900,
  /** "It clicks open." stays on the counter this long. */
  openedMs: 2400,
  /** The driver's words after the voucher: as long after either answer. */
  replyMs: 2600,
  /** Writing one field of the logbook. */
  writeMs: 5500,
} as const;
