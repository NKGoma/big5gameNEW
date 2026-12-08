import type { Landscape } from "@little-worlds/schema";

/**
 * Every line the player reads (wind traveller PRD §4, §5, §7, §12), in one place for the copy scan
 * (`test/guardrail-copy.test.ts`). No praise, no judgment of the player, no danger or urgency
 * words, no mental-health language. Weather captions live in data/weather-events.json (also
 * scanned). Wording TO VERIFY by the research team.
 */
export const COPY = {
  intro: "The island has wind to spare today. Take your kite wherever you like.",
  begin: "Begin",
  designTitle: "Your kite",
  designHint: "Choose how your kite looks.",
  shape: "Shape",
  mainColor: "Color",
  accentColor: "Second color",
  tail: "Tail",
  pattern: "Pattern",
  ready: "Ready",
  landscape: { meadow: "Meadow", coast: "Coast", summit: "Summit" } as Record<Landscape, string>,
  viewpoints: "Viewpoints",
  viewpoint: (k: number) => `Viewpoint ${k + 1}`,
  sky: "The sky. Click a point to fly the kite there, or use the arrow keys to choose a point and Enter to fly there.",
  picture: "Picture",
  pictureSaved: "Added to the journal.",
  journal: "Journal",
  closeJournal: "Close",
  weather: "Weather",
  weatherTitle: "Weather",
  close: "Close",
  pause: "Pause",
  paused: "Paused",
  resume: "Resume",
  stop: "Stop here",
  stopHint: "Stopping here ends the game. Your base payment stays the same.",
  travelHint: {
    meadow: "The light is moving toward the coast.",
    coast: "The light is moving toward the summit.",
    summit: "The light is turning to evening.",
  } as Record<Landscape, string>,
  travelOn: "Travel on",
  traveling: (to: string) => `Traveling to the ${to.toLowerCase()}…`,
  journalTitle: "Travel journal",
  journalPage: (l: string) => l,
  journalEmpty: "A page of wind and sky.",
  finish: "Finish",
  kiteAt: (x: number, y: number) =>
    `The kite is ${x < 0.34 ? "to the left" : x > 0.66 ? "to the right" : "in the middle"}, ${y < 0.34 ? "high" : y > 0.66 ? "low" : "halfway up"}.`,
  kiteGliding: "The kite is gliding.",
  kiteResting: "The kite is resting in the air.",
  checkinTitle: "A quick question",
  worry: "Right now, how worried do you feel?",
  irritation: "Right now, how irritated do you feel?",
  scale: ["not at all", "a little", "somewhat", "quite", "very"],
  checkinContinue: "Continue",
  checkinSkip: "Skip",
  debugSkip: "Skip ahead (debug)",
} as const;
