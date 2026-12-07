/**
 * Every line the festival shows (festival PRD §11: minimal text). Lines marked TO VERIFY are
 * research decisions (PRD §16 open question 4) tracked in OPEN_QUESTIONS.md.
 */
export const COPY = {
  /** TO VERIFY (PRD §5.1). */
  introDay1: "It's festival day. The afternoon is yours.",
  /** TO VERIFY (PRD §6.1). */
  introDay2: "Tonight is the lantern parade. There's cargo to move before sunset.",
  begin: "Begin",
  finish: "Finish",
  backToBoat: "Back to the boat",
  /** Day 2 is built from milestone F5; until then the day ends after the intro (development only). */
  day2NotYet: "The parade preparations open in a later version of this build.",
} as const;
