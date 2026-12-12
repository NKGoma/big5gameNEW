/**
 * Every line Lantern Night shows (festival PRD §11: minimal text). Lines marked TO VERIFY are
 * research decisions (Lantern Night spec §13 open question 1) tracked in OPEN_QUESTIONS.md.
 */
export const COPY = {
  /** TO VERIFY (Lantern Night spec §1). */
  intro: "Tonight is the lantern parade. Make your lantern, then help light the canal.",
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
  /** The lantern (Lantern Night spec §2). All TO VERIFY (spec §13 question 1). */
  lanternTitle: "Your lantern",
  lanternHint: "Every stall and quiet spot gives one lantern piece.",
  lanternProgress: (n: number, required: number) => `${n} of ${required} pieces`,
  lanternComplete: (n: number, required: number) =>
    n > required ? `Complete, with ${n - required} ${n - required === 1 ? "decoration" : "decorations"}` : "Complete",
  pieceGot: (name: string) => `${name} for your lantern.`,
  pieceAlready: "You already have this piece.",
  lanternHelp: "The lantern makers help you finish.",
  /** The float test (spec §2.3): both answers take the same time and give the same stamp. TO VERIFY. */
  floatTestLine: "The lantern bell rings: everyone tests their lantern on the water.",
  floatGroup: "Test it with everyone at the square",
  floatAlone: "Test it on my own at a quiet spot",
  floating: "Your lantern is on the water.",
  floatStamp: "Lantern floats",
  /** The treasurer's bell ends phase A (spec §2.4); the boat sails there by itself. TO VERIFY. */
  bell: "The treasurer's bell rings. Your boat sails to the treasurer's boat.",
  endMakingDebug: "Ring the treasurer's bell (debug)",
  /** The token disclosure (PRD §6.2, verbatim, at its first use) and the payment rule (§6.3). TO VERIFY. */
  disclosure: [
    "The treasurer registers your lantern for the parade.",
    "Some of your choices today decide festival tokens for you and for another participant in this study. Tokens become a real bonus payment. The other participant is a real person, chosen at random later. You won't meet them.",
    "Here you split parade tokens six times. One of the six will be chosen at random, and its tokens are paid.",
  ],
  continue: "Continue",
  tradingDock: "Treasurer's boat",
  /** Phase B (spec §3): the SVO as built, framed as registering the lantern. TO VERIFY. */
  svoTitle: "Parade tokens",
  manifestOf: (k: number, n: number) => `${k} of ${n}`,
  manifestHint: "Choose how to split these tokens.",
  yourCargo: "Your tokens",
  otherCargo: "Other participant's tokens",
  optionLabel: (self: number, other: number) => `Your tokens ${self}, other participant's tokens ${other}`,
  dispatch: "Confirm",
  /** Bonus summary (PRD §6.6): neutral and factual. */
  summaryTitle: "Festival tokens",
  yourTokens: (x: number) => `Your tokens: ${x}.`,
  otherTokens: (y: number) => `Tokens your choices gave other participants: ${y}.`,
  rate: (r: string) => `Bonus is paid at ${r}.`,
  /** Deliveries (PRD §6.4): self and other crates read the same; nothing is highlighted. */
  /** Phase C (spec §4): each crate is a box of canal lights; the line is the same for every crate. TO VERIFY. */
  deliveryIntro: "The canal still needs its lights.",
  menuTitle: "Canal lights for the next trip",
  menuHint: "Load one box of lights, or rest by the water. You can also sail around.",
  crateFor: { self: "For you", other: "For another participant" } as Record<"self" | "other", string>,
  distance: { near: "Near", canal: "Along the canal", far: "Far island" } as Record<"near" | "canal" | "far", string>,
  crateTokens: (n: number) => `${n} tokens`,
  crateTrip: (dock: string, distance: string, seconds: number) => `${dock} · ${distance} · about ${seconds} s`,
  rest: "Rest by the water",
  restTime: "30 s, no cargo",
  resting: "You rest by the water.",
  cargoAboard: (dock: string) => `A box of lights for ${dock} is aboard. Sail there to light it.`,
  delivered: "Delivered. The dock is lit.",
  villagersLight: "Sunset: the villagers light the rest of the canal.",
  /** The finale position (spec §5): the parade is the same for both answers. TO VERIFY. */
  finaleLine: "The lantern parade is about to begin.",
  finaleFlotilla: "Sail in the middle of the flotilla",
  finaleQuietBank: "Watch from the quiet bank",
  parade: "The lantern parade sails around the lit canal. Your lantern floats with it.",
  sunsetDebug: "Sunset now (debug)",
  /** For screen readers: where the boat is (a visually hidden status line on the map). */
  sailingTo: (dock: string) => `Sailing to ${dock}.`,
  sailingOn: "Sailing along the canal.",
  mooredAt: (dock: string) => `Moored at ${dock}.`,
};
