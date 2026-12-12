import type { Landscape } from "@little-worlds/schema";

/**
 * Every line the player reads (wind traveller PRD §4, §5, §7, §12), in one place for the copy scan
 * (`test/guardrail-copy.test.ts`). No praise, no judgment of the player, no danger or urgency
 * words, no mental-health language. Weather captions live in data/weather-events.json (also
 * scanned). Wording TO VERIFY by the research team.
 */
export const COPY = {
  // photo journey spec §1 (TO VERIFY)
  intro: "Your grandmother flew kites on this island as a girl. She'd love photos of its six wonders.",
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
  // the camera and the album (photo journey spec §2–3)
  snap: "Snap",
  snapHint: "Press S to take a photo of what is in the frame.",
  photoAdded: (name: string) => `A photo of ${name} is in the album.`,
  viewfinder: "The camera's frame, beneath the kite.",
  inFrame: (name: string) => `In the frame: ${name}.`,
  album: "Album",
  albumTitle: "Album for Grandma",
  closeAlbum: "Close",
  wondersProgress: (done: number, total: number) => `Wonders ${done}/${total}`,
  bonusSlot: "a photo of your choice",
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
  // the landscape's time is up but a wonder is still missing (photo journey spec §6; TO VERIFY)
  overtime: (missing: number) =>
    missing === 1 ? "One more wonder to photograph here." : `${missing === 2 ? "Two" : missing} more wonders to photograph here.`,
  traveling: (to: string) => `Traveling to the ${to.toLowerCase()}…`,
  // the ending: the album is sent, and grandma's postcard (photo journey spec §2; TO VERIFY)
  albumSent: "You send the album to your grandmother.",
  postcardTitle: "A postcard",
  postcard: "Thank you for the pictures. The island looks just like I remember.",
  finish: "Finish",
  kiteAt: (x: number, y: number) =>
    `The kite is ${x < 0.34 ? "to the left" : x > 0.66 ? "to the right" : "in the middle"}, ${y < 0.34 ? "high" : y > 0.66 ? "low" : "halfway up"}.`,
  kiteGliding: "The kite is gliding.",
  kiteResting: "The kite is resting in the air.",
  checkinTitle: "One question",
  worry: "Right now, how worried do you feel?",
  irritation: "Right now, how irritated do you feel?",
  scale: ["not at all", "a little", "somewhat", "quite", "very"],
  checkinContinue: "Continue",
  checkinSkip: "Skip",
  debugSkip: "Skip ahead (debug)",
} as const;
