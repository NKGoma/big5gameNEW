# Guardrails (hard rules)

These come from PRD §13. They override feature requests, design ideas and implementation
judgment. If something conflicts with them, the guardrail wins: flag the conflict, don't work
around it.

The game must **never** include:

1. Scores, ratings or feedback about artistic taste.
2. Rewards for exploring more artworks, viewing longer or zooming.
3. Rare, legendary, featured or highlighted artworks.
4. Progress bars or counters for discovering the collection (the neutral rating counter in Modes A/B is the only exception).
5. Achievements, badges or praise of any kind tied to choices.
6. Locked or earnable customization options.
7. Penalties, warnings or nudges for skipping artworks or opening the museum early.
8. Any hint about which behavior indicates Openness, or that the game measures personality during play (the consent screen describes the study in general terms approved by the ethics board).
9. Artist names, titles, styles or "value" labels during play.
10. Text or audio that frames exploring as the "right" way to play (e.g. "Don't miss…", "You haven't seen…").
11. Visitor reactions that judge specific artworks or the player's choices.
12. Any dependency between Mode B ratings and later gameplay.

All paths through the game are equally legitimate. **Opening the museum after 30 seconds with
"Fill for me" is a fully valid way to play.**

## Manual checklist (run before closing every milestone)

Play each affected mode once on desktop and once in mobile emulation, then tick:

- [ ] No score, rating feedback, profile or "type" statement anywhere (incl. the end screen). (1, 5)
- [ ] No sound, animation, text or visual that is stronger for opening/zooming/viewing more. Feedback is identical for every artwork and every action of the same kind. (2)
- [ ] All 24 thumbnails look the same: same size, no badges, no "new" markers. The "on display" mark and favorite heart are identical for all. (3)
- [ ] No "x / 24 viewed" or similar collection progress. Only the neutral "n / 24" counter on rating screens (Modes A/B, if `showCounter`). (4)
- [ ] No achievements, badges, confetti, "great choice!" etc. (5)
- [ ] Every customization option is available from the start. (6)
- [ ] "Open museum" is always visible and enabled; the confirmation is neutral ("Open your museum?") and never mentions empty slots or unviewed works. "Fill for me" is as prominent as other controls. (7)
- [ ] No mention of personality, Openness or measurement during play. (8)
- [ ] No artist, title, year or style during play. Alt text is "Artwork N" (N = position in the participant's archive order). Plaques appear only in the walkthrough, and only if `showPlaquesInWalkthrough`. (9)
- [ ] No microcopy that nudges exploration ("Don't miss…", "You haven't seen…"). (10)
- [ ] Opening visitors behave identically for every museum and never react to specific artworks. (11)
- [ ] Mode B ratings are not read by any museum code (unit test `modeB.no-dependency.test.tsx` passes). (12)
- [ ] Lighting presets change the room only; artwork pixels are never filtered, tinted or cropped.

## Known tension (flagged, not worked around)

- **Development placeholders print their id and style** on the card (PRD §6.4 asks for "flat-color
  cards showing the id and style"). That would break guardrail 9 with participants, so the
  placeholders are development-only: `npm run validate-manifest` warns while they are in place,
  and they must be replaced before any data collection. See OPEN_QUESTIONS.md.

## Checklist record

| Milestone | How it was run                                                                                                                                                                                                                                   | Result                                                                                                                                                                                                                      |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M6        | Claude played Modes A, B and C in desktop Chromium (1280×800) and Pixel 7 emulation, by Playwright scripts and screenshots, plus the automated suites (unit + e2e incl. axe).                                                                    | All items hold. M6 changes (SVG sound icons, mobile walkthrough pan, inert background under dialogs) are identical for every artwork and every museum. Not yet run by a person: see the playtest note in OPEN_QUESTIONS.md. |
| M7        | Gameplay unchanged apart from consent wording now loaded from `consent.json` (same text). 10 scripted sessions (dry run) in all modes on desktop and phone emulation; `check-deploy` warns if consent wording mentions personality/Openness (8). | All items hold. The analysis lives outside the game: no score reaches the player (1, 5).                                                                                                                                    |
