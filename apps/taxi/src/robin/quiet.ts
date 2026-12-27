/** Robin says nothing this close to anything else that happens (v3 PRD §5, §10), before and after. */
export const QUIET_S = 10;
/**
 * Except before a stop, which comes sooner for a fast driver: there it is enough that the question can be
 * answered on the way. Otherwise the event would slip into the next fare, with another workload.
 */
export const BEFORE_STOP_S = 8;
/**
 * And nothing at all of Robin's within this time before and after one of dispatch's uncertain messages:
 * the openings of the map are compared there (config.messageWindowMs, the same 20 s).
 */
export const MESSAGE_S = 20;
