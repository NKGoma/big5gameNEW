# Guardrails (hard rules)

These override feature requests, design ideas and implementation judgment, in every location.
If something conflicts with them, the guardrail wins: flag the conflict, don't work around it.

The universal guardrails apply everywhere; each location adds its own. Where a universal rule and
a location rule both apply, follow both. The stricter one decides.

## Universal (all locations, research mode)

From the master GDD (`docs/little-worlds-master-GDD.md` §6).

1. No scores, profiles, percentiles or personality feedback during or after play until a scoring model is validated.
2. No rewards, praise, achievements, unlocks, counters or progress bars tied to any measured behavior.
   This applies to voluntary measured behaviors, not to progress through required tasks that are
   identical across modes (such as the museum's "n / 24" rating counter in Modes A/B).
3. No penalties, shame, disappointment or nudges for the opposite behavior.
4. No skill, timing or puzzle demands in any measured activity.
5. No hints that personality is measured during play, beyond the general consent text.
6. No bots presented as people. No invented losses or gains for real participants.
7. No lasting damage to anything the player created.
8. Opportunities are logged as _encountered_ before they count; unencountered = missing, not "no".
9. Every measured choice has a fully legitimate opposite. Opening the museum after 30 seconds, never tidying, spending the festival alone, keeping one's bonus, or flying on without checking the weather are all valid ways to play.

## Tiny Museum (Openness)

From `docs/tiny-museum-PRD.md` §13.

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

### Manual checklist (run before closing every milestone)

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

### Known tension (flagged, not worked around)

- **Development placeholders print their id and style** on the card (museum PRD §6.4 asks for "flat-color
  cards showing the id and style"). That would break guardrail 9 with participants, so the
  placeholders are development-only: `npm run validate-manifest` warns while they are in place,
  and they must be replaced before any data collection. See OPEN_QUESTIONS.md.

### Checklist record

| Milestone                          | How it was run                                                                                                                                                                                                                                                                                            | Result                                                                                                                                                                                                                      |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M6                                 | Claude played Modes A, B and C in desktop Chromium (1280×800) and Pixel 7 emulation, by Playwright scripts and screenshots, plus the automated suites (unit + e2e incl. axe).                                                                                                                             | All items hold. M6 changes (SVG sound icons, mobile walkthrough pan, inert background under dialogs) are identical for every artwork and every museum. Not yet run by a person: see the playtest note in OPEN_QUESTIONS.md. |
| M7                                 | Gameplay unchanged apart from consent wording now loaded from `consent.json` (same text). 10 scripted sessions (dry run) in all modes on desktop and phone emulation; `check-deploy` warns if consent wording mentions personality/Openness (8).                                                          | All items hold. The analysis lives outside the game: no score reaches the player (1, 5).                                                                                                                                    |
| Museum update (workshop M0 review) | Desktop archive is now a 6 × 4 grid (all 24 visible without scrolling); `thumb_visible` logging; research default desktop only. Played Mode C on desktop at 1024×700, 1280×720 and 1280×800 (screenshots) and in Pixel 7 emulation with `?devices=all`; full unit, e2e (incl. axe), analysis and dry run. | All items hold. Every thumbnail keeps the same size and treatment (3); `thumb_visible` is never shown to the player and no counter was added (4); nothing reacts to it.                                                     |
| Monorepo M0                        | No gameplay change: files moved, measurement layer extracted to `packages/measurement`. Full unit, e2e (desktop + Pixel 7, incl. axe) and analysis suites re-run.                                                                                                                                         | All items hold; behavior and event logs unchanged.                                                                                                                                                                          |

## Little Workshop (Conscientiousness)

From `docs/little-workshop-PRD.md` §11. The game must **never**:

1. Instruct, hint or nudge the player to tidy, put away, close or sweep, in text, voice, animation or tutorial.
2. Contain a cleanup phase, a "clean workshop" bonus or any state where tidiness unlocks or speeds anything.
3. Penalize mess: no spills, no lost tools, no slower building, no villager remarks.
4. Give tidying actions more satisfying feedback than ordinary placement (PRD §5.7).
5. Show any counter, meter or indicator of tidiness, tools stored or scraps left.
6. Use shadow boards, tool silhouettes, "place here" outlines or labels on hooks. Storage must be visible and convenient but not a prompt.
7. Make the finale, the toys or villager reactions depend on tidiness, sanding, train-set play or planning.
8. Show villager disappointment about declined or unfulfilled requests.
9. Include skill, timing, precision or puzzle elements in building.
10. Reveal during play that personality is measured, or which behaviors matter.

A manual checklist for the workshop is written in M1, with the first playable station.
