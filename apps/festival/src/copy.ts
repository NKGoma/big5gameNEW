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
  /** TO VERIFY (PRD §5.3): the villager's only line, the same at every invitation. */
  inviteQuestion: "Want some company?",
  sure: "Sure",
  maybeLater: "Maybe later",
  goOnAlone: "Go on alone",
  again: "Again",
  /** Labels of the three spots of a scene (equal in length and tone; the art shows who sits there). */
  spotLabel: { solo: "Sit at the free spot", companion: "Sit beside one person", group: "Sit with three people" },
  moveToFreeSpot: "Move to the free spot",
  invite: (name: string) => `Invite ${name}`,
  /** F2 placeholder for the sunset finale (F3). */
  sunset: "The sun sets over the canals.",
  endAfternoonDebug: "End the afternoon (debug)",
  /** Day 2 is built from milestone F5; until then the day ends after the intro (development only). */
  day2NotYet: "The parade preparations open in a later version of this build.",
};
