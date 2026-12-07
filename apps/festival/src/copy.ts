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
  /** TO VERIFY (PRD §5.3): two villagers can't decide; the pair comes from data/group-decisions.json. */
  decisionLine: (a: string, b: string) => `${a} or ${b} next? We can't decide.`,
  /** TO VERIFY (PRD §5.3 says "Let's try the garden!"; there is no garden, so the destination is named). */
  decided: (x: string) => `Let's try the ${x}!`,
  /** TO VERIFY (PRD §5.3). */
  gatheringLine: "The lantern bell rings. Practice lanterns are going up at the square.",
  gathering: { group: "Go to the square", alone: "Float one here", continued: "Carry on" },
  /** The same line whether the player floats it with the group or alone. */
  floating: "Your practice lantern drifts up into the sky.",
  /** TO VERIFY (PRD §5.3). */
  finaleLine: "The sun is setting. Where will you release your lantern?",
  finale: { crowd: "At the square", quiet: "At a quiet dock" },
  /** The release (identical for everyone). */
  release: "Lanterns rise over the canals.",
  endAfternoonDebug: "End the afternoon (debug)",
  /** Day 2 token disclosure (PRD §6.2, verbatim) and the payment rule (§6.3). TO VERIFY. */
  disclosure: [
    "Some of your choices today decide festival tokens for you and for another participant in this study. Tokens become a real bonus payment. The other participant is a real person, chosen at random later. You won't meet them.",
    "At the trading dock you will fill six cargo manifests. One of the six will be chosen at random, and its tokens are paid.",
  ],
  continue: "Continue",
  tradingDock: "Trading dock",
  manifestOf: (k: number, n: number) => `Manifest ${k} of ${n}`,
  manifestHint: "Choose how to split this cargo.",
  yourCargo: "Your cargo",
  otherCargo: "Other participant's cargo",
  optionLabel: (self: number, other: number) => `Your cargo ${self}, other participant's cargo ${other}`,
  dispatch: "Dispatch cargo",
  /** Bonus summary (PRD §6.6): neutral and factual. */
  summaryTitle: "Festival tokens",
  yourTokens: (x: number) => `Your tokens: ${x}.`,
  otherTokens: (y: number) => `Tokens your choices gave other participants: ${y}.`,
  rate: (r: string) => `Bonus is paid at ${r}.`,
  /** Deliveries (PRD §6.4): self and other crates read the same; nothing is highlighted. */
  menuTitle: "Cargo for the next trip",
  menuHint: "Load one crate, or rest by the water. You can also sail around.",
  crateFor: { self: "For you", other: "For another participant" } as Record<"self" | "other", string>,
  distance: { near: "Near", canal: "Along the canal", far: "Far island" } as Record<"near" | "canal" | "far", string>,
  crateTokens: (n: number) => `${n} tokens`,
  crateTrip: (dock: string, distance: string, seconds: number) => `${dock} · ${distance} · about ${seconds} s`,
  rest: "Rest by the water",
  restTime: "30 s, no cargo",
  resting: "You rest by the water.",
  cargoAboard: (dock: string) => `A crate for ${dock} is aboard. Sail there to unload it.`,
  delivered: "Delivered.",
  parade: "Sunset: the lantern parade sails around the canals.",
  sunsetDebug: "Sunset now (debug)",
  /** For screen readers: where the boat is (a visually hidden status line on the map). */
  sailingTo: (dock: string) => `Sailing to ${dock}.`,
  sailingOn: "Sailing along the canal.",
  mooredAt: (dock: string) => `Moored at ${dock}.`,
};
