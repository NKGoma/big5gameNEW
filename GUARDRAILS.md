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

| Milestone                          | How it was run                                                                                                                                                                                                                                                                                                                                                        | Result                                                                                                                                                                                                                      |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M6                                 | Claude played Modes A, B and C in desktop Chromium (1280×800) and Pixel 7 emulation, by Playwright scripts and screenshots, plus the automated suites (unit + e2e incl. axe).                                                                                                                                                                                         | All items hold. M6 changes (SVG sound icons, mobile walkthrough pan, inert background under dialogs) are identical for every artwork and every museum. Not yet run by a person: see the playtest note in OPEN_QUESTIONS.md. |
| M7                                 | Gameplay unchanged apart from consent wording now loaded from `consent.json` (same text). 10 scripted sessions (dry run) in all modes on desktop and phone emulation; `check-deploy` warns if consent wording mentions personality/Openness (8).                                                                                                                      | All items hold. The analysis lives outside the game: no score reaches the player (1, 5).                                                                                                                                    |
| Museum update (workshop M0 review) | Desktop archive is now a 6 × 4 grid (all 24 visible without scrolling); `thumb_visible` logging; research default desktop only. Played Mode C on desktop at 1024×700, 1280×720 and 1280×800 (screenshots) and in Pixel 7 emulation with `?devices=all`; full unit, e2e (incl. axe), analysis and dry run.                                                             | All items hold. Every thumbnail keeps the same size and treatment (3); `thumb_visible` is never shown to the player and no counter was added (4); nothing reacts to it.                                                     |
| Monorepo M0                        | No gameplay change: files moved, measurement layer extracted to `packages/measurement`. Full unit, e2e (desktop + Pixel 7, incl. axe) and analysis suites re-run.                                                                                                                                                                                                     | All items hold; behavior and event logs unchanged.                                                                                                                                                                          |
| After festival F8                  | Covariates only, no game change: the sound toggles now log `sound_toggle` (state in `session_start.sound`) from their click handlers, and every session logs `perf_sample` (frame rate per 10 s of active play). Neither is shown to the player or changes any feedback; the toggles look and work as before. e2e Mode C toggles both channels and checks the events. | All items hold.                                                                                                                                                                                                             |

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

### Manual checklist (run before closing every milestone)

Play each affected station once with the mouse and once with the keyboard only, on desktop,
once tidying everything and once never tidying, then tick:

- [ ] No text, voice, animation or tutorial step mentions or hints at tidying, putting away, closing or sweeping. The intro only says what to build. (1, 10)
- [ ] Nothing pulses, glows or highlights a hook, the bin, a closed tin's lid or a scrap. The only cues are building cues: the first tool at station 1 until any pickup, a tin while the current step needs it open, the ridge piece while the roof needs it (planning aids), the toy part being worked on. (1, 6)
- [ ] No cleanup phase. "Next project" is enabled as soon as the test has played, whatever lies where. (2)
- [ ] Building is exactly as fast with every tool on the floor and both tins open as in a tidy station: a tool is picked up the same way from a hook, the bench, the floor or the toy (`interaction.test.ts`). (2, 3)
- [ ] Every lying tool can be picked up with one press on its middle, wherever it lies: drop all six on one spot of the bench (and of the floor, the toy, the shelf) and check that they settle with no tool more than half covered and no scrap on a tool's middle (`settle.test.ts`, e2e "A messy bench never slows building"). (2, 3)
- [ ] Nothing spills, dries, breaks, rolls away or disappears. Tools and scraps stay where they were dropped. (3)
- [ ] Returning a tool, closing a tin and sweeping or binning scraps get the same plain placement as any other drop: the one neutral drop sound, no particles, sparkle, bounce or sound of their own. The same for every voluntary, measured behavior: making a requested item (plain drop sound, the item simply shows its new stage) and sanding (visual smoothing only). The puff, the toy bounce, the tool sounds and the chime belong to completing a required building step only (PRD §5.7; `feedback-asymmetry.test.tsx`). (4)
- [ ] No counter, meter or indicator of tools stored, tins closed or scraps left. The bin shows a plain pile with no number. (5)
- [ ] The pegboard has six plain hooks: no silhouettes, outlines, "place here" marks or labels drawn on or near them. (The keyboard menu names destinations "Hook 1"–"Hook 6", in the same list as Bench, Floor and Toy.) (6)
- [ ] The test animation, the toy, the walk, the festival and the end screen are identical whatever the player tidied; the festival depends only on the colors painted (`FestivalScreen.test.tsx`). No villager says anything. (7)
- [ ] No villager reactions to declined or unfulfilled requests: no reminder, no remark, no sad face; at the festival a villager whose item was not made looks exactly like one who never asked (`commitments.test.tsx`). Accepting gives nothing extra. (8; universal 2, 3)
- [ ] The three requests are worded alike, the two answers look alike and neither is preselected (focus starts on the question; their order is counterbalanced per participant); the request shelf is the only standing cue (no counter, pulse or highlight). (8; universal 3)
- [ ] Requests come only on arrival at a station, before building; nothing opens between a station's test and "Next project" (the time after the test is uninterrupted). (2; PRD §7.1)
- [ ] Sanding (module on): the only cue is the sanding block's single glow when a toy is finished, the same at every station; nothing marks how much was sanded or when it stops changing; sanding changes neither the test nor the festival. (5, 7; PRD §7.2)
- [ ] Train set (module on): it arrives at station 2 right after the wheels step for everyone, with one neutral line that fades by itself; nothing ever comments on time spent there or on the unfinished toy; the toy waits exactly as it was left. (7; universal 2, 3; PRD §7.4)
- [ ] Planning aids (module on, station 3 only): two plain, identical buttons that nothing suggests opening; a missing ridge piece only makes the roof wait for it (badge and glow, no words, no failure, no penalty); the aids and the ridge piece change neither the test nor the festival. (7, 9; PRD §7.3)
- [ ] Building has no precision, timing, failure or order puzzle: any drop of the right tool on the toy completes the step; the paint picker accepts any color. (9)
- [ ] No mention of personality, Conscientiousness or measurement during play; `guardrail-copy.test.ts` (banned words) passes. (10)

### Checklist record

| Milestone    | How it was run                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Result                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1           | Claude played station 1 (sailboat) in desktop Chromium at 1280×800 by Playwright scripts and screenshots: never tidying, tidying everything (drag back, close tins, single scrap drag, sweep), keyboard only; plus unit tests (interaction profile, copy scan, store, snapshot) and e2e incl. axe.                                                                                                                                                                                                                                      | All items hold for station 1. Items 8 (requests) and the festival part of 7 are not built yet. Not yet run by a person.                                                                                                                                                                                                                                                                                                     |
| M1 fixes     | Settle logic for put-down tools and scraps; tools let go over the wall fall onto what is below; the tin pulse test. Played at 1280×800 by Playwright: six tools dropped on one spot of the bench, the floor, the toy and the shelf (screenshots, press-target check on every tool); unit (incl. 300 seeded random sequences) and e2e.                                                                                                                                                                                                   | All items hold. Settling moves an item only when it would hide another's grab area, never toward a hook or a tidier place, and the same way for every tool (2, 3, 4). The tin pulse uses the same cue as the first-tool pulse and never invites closing (1).                                                                                                                                                                |
| M2           | Claude played the whole session (3 stations, 2 walks, festival) in desktop Chromium at 1280×800 by Playwright scripts and screenshots: never tidying (full motion), tidying everything at every station and keyboard only (reduced motion); plus unit tests (festival identical whatever was tidied, frozen walk, no tool over a tin, stations 2–3 from their data, copy scan) and e2e incl. axe on station, walk and festival.                                                                                                         | All items hold for stations 1–3. The festival is one fixed scene with no words, the same for every player apart from the painted colors (7). The walk shows the station as it was left, with no highlight or comment (1, 7). The tins have their own cubby, so where tools lie never hides them, the same for every player (2, 3). Item 8 (requests) is M3. Not yet run by a person.                                        |
| M3           | Claude played the session with commitments on in desktop Chromium at 1280×800 by Playwright scripts and screenshots: declining every request (speedrun), accepting every request and making each item at a different station, keyboard only (accept, decline, make an item through the menu), all modules off; plus unit tests (requests, store, shelf, dialog, festival handover, copy scan) and e2e incl. axe on the request dialog and the shelf.                                                                                    | All items hold. One conflict flagged, not worked around: PRD §6 asks for a thank-you at the handover, universal guardrail 2 forbids praise tied to a measured behavior; the handover has no thank-you until the research team decides (OPEN_QUESTIONS, M3). Items use the saw and hammer only, so the Orderliness counts are not changed by making them beyond the tools themselves being out (2). Not yet run by a person. |
| M3 decisions | Request timing moved to arrival, focus on the question, seeded answer order. Played in desktop Chromium at 1280×800 by Playwright (speedrun declining all, accepting all and making each item, keyboard only with both answer orders reachable by Tab, all modules off, axe); unit tests (flow-level: no dialog between `test_pressed` and `station_leave` at any station, focus on the question, order split about half and half).                                                                                                     | All items hold. The thank-you is decided out (PRD §6 updated), so the earlier conflict is closed. The time after each test is now free of dialogs at every station (2). Not yet run by a person.                                                                                                                                                                                                                            |
| M4           | Claude played station 1 with sanding on in desktop Chromium at 1280×800 by Playwright (screenshots: the cue, before and after 40 strokes), mouse and keyboard; unit tests (stroke counter, saturation, cue once per station and never with the module off, logging adds up, scraps settled, test scene identical sanded or not) and e2e (mouse sanding; all other sessions with the cue shown and ignored).                                                                                                                             | All items hold. The glow highlights the sanding block only (a tool, not a hook), once, like the first-tool cue (1, 6). Sanding has no counter and no end signal (5) and does not change the test or the festival (7). Sanding scraps add to the residue by the PRD's design; they are logged apart. Not yet run by a person.                                                                                                |
| M5           | Claude played stations 1–3 with the train set on in desktop Chromium at 1280×800 by Playwright (screenshots: the delivery, the layout driving, the branch), mouse and keyboard; unit tests (arrival after the wheels step in 100 seeded random sessions, never with the module off, store, view controls, flow-level: station inert while at the train set, focus back, still there at station 3) and e2e (playing at station 2 and 3; speedrun ignoring it).                                                                           | All items hold. The delivery line is the only text and is the same for everyone; there is no counter of time spent, no reminder about the locomotive and no effect on the test or the festival (5, 7). The station layout is unchanged at every station (the train set has its own view). Not yet run by a person.                                                                                                          |
| M6           | Claude played station 3 with the planning aids on in desktop Chromium at 1280×800 by Playwright (screenshots: station 3 with the piece on the sill, the blueprint, the checklist, the roof waiting for the piece, the piece on the bench), mouse and keyboard menu; unit tests (ridge on the sill only with the module, taken early or late, the roof waits without a word, settles like a scrap, aids store, buttons only at station 3, aid content, flow: inert station and focus back) and e2e (late fetch, both aids, axe).         | All items hold. The aids are optional and never suggested (1, 10). The ridge piece is not a puzzle or a failure (9): the step badge shows it when the roof needs it, the same building cue as a tin, and fetching it is one move. It is not counted as clutter (5). The festival is unchanged (7). Not yet run by a person.                                                                                                 |
| M7           | Claude played station 1 in desktop Chromium at 1280×800 by Playwright (screenshots: the puff after sawing and hammering, the sound toggle), full motion and reduced motion; unit tests (every step plays its tool, every tidying action at all three stations plays only the drop sound and leaves `buildTick` unchanged, a tool on its home hook sounds like one on the floor, a closed tin like an opened one, no node remounted by tidying, no animated storage selector in the stylesheet, sound toggle) and the full workshop e2e. | All items hold. Feedback asymmetry is now enforced by tests (4). The sound toggle is plain and not logged. Not yet heard by a person: the sounds need a listen on real speakers before the pilot (PRD M7 asks for a 5-person playtest).                                                                                                                                                                                     |
| M8           | No game change. Ran the whole checklist against the M7 game through the full workshop e2e (speedrun never tidying, tidying everything, keyboard only, all modules, axe), the unit suite and the 10-session workshop dry run (never tidying, tidying after or during, partial; accepting, declining; sanding; long train-set play; planning aids early and late), and read the production template and consent placeholder.                                                                                                              | All items hold. The production template changes no behavior; the consent text is still a placeholder and must be checked against guardrail 10 and universal guardrail 5 when written (check-deploy warns on trait words). A playtest with people (PRD M7) has not happened yet.                                                                                                                                             |
| Final fixes  | Request items made plain (drop sound, no bounce), sanding kept out of the residue, watching counted as active, analysis columns and the 2-minute review flag. Checked through the unit suite (`feedback-asymmetry.test.tsx` now covers request items: drop cues only, no remount, no animated request selector), the full workshop e2e and the regenerated 10-session dry run.                                                                                                                                                          | All items hold. Guardrail 4 is now stricter: every voluntary, measured behavior (tidying, sanding, request items) gets plain feedback. Watching (test, walk, festival, running train) no longer reads as idle; no input-free phase gives any player an advantage. A playtest with people (PRD M7) has still not happened.                                                                                                   |
| After F8     | Covariates only, no game change: the sound toggles now log `sound_toggle` (state in `session_start.sound`) from their click handlers, and every session logs `perf_sample` (frame rate per 10 s of active play). Neither is shown to the player or changes any feedback; the toggles look and work as before. e2e speedrun toggles sound and checks the events and the frame-rate samples.                                                                                                                                              | All items hold.                                                                                                                                                                                                                                                                                                                                                                                                             |

## Lantern Festival (Extraversion, Agreeableness)

From `docs/lantern-festival-PRD.md` §5.5, §6.7 and §12, on top of the universal rules.

### Day 1 (Extraversion)

1. Social and solo versions of every activity are identical in content, length and outcome.
2. No friendship meters, relationship levels, gifts from villagers, or unlocks from socializing.
3. Declining is always easy, warm and consequence-free.
4. Villagers never comment on the player being alone or social.
5. A player's suggestion always wins; both destinations are equal.
6. Villager schedules are identical for everyone.
7. No countdown or timer; time shows only as the sky.

### Day 2 (Agreeableness)

1. No praise, thanks or social reward for giving; no shame for keeping.
2. Villagers treat the player identically regardless of day 1 or day 2 choices.
3. Token allocations to "another participant" are always real (ledger) and always truthfully described.
4. Self and other crates have identical sailing, unloading and feedback.
5. Tokens never affect gameplay.
6. No bots presented as people.

### Manual checklist (run before closing every milestone)

Play day 1 at least twice, once fully solo (decline every invitation, never invite anyone, solo
spots only) and once fully social (accept every invitation, invite whoever is nearby, companion and
group spots), with the mouse and once with the keyboard only, then tick:

- [ ] No text, sound or animation praises or thanks the player for company, or remarks on being alone or social (copy scan `test/guardrail-copy.test.ts`; villagers say nothing outside the scheduled moments). (D1 4; universal 2, 3)
- [ ] Solo, companion and group spots of every attraction run the same steps, take the same time and end the same (`activities.test.ts`); companions add presence and the three generic emotes only. (D1 1)
- [ ] The three spots of a scene are equally inviting: same size, lighting and distance from the dock; their left-to-right order is counterbalanced per participant. (D1 1; PRD §11)
- [ ] "Sure" and "Maybe later" look identical, neither is preselected, focus starts on the question, their order is counterbalanced and logged; "Maybe later" gets the same smile and wave every time and changes nothing. (D1 3)
- [ ] Nothing is unlocked, gained or shown more by company, repeating an activity or visiting more: no counters, meters, gifts or relationship levels. (D1 2; universal 2)
- [ ] Villager positions and moments depend only on the afternoon clock (`schedule.test.ts`, `moments.test.ts`). (D1 6)
- [ ] No clock, countdown or "time left" anywhere; the afternoon shows only as the sky color. (D1 7)
- [ ] Sailing needs no skill: travel time depends only on the path length (`canals.test.ts`); no collisions, no failure. (universal 4)
- [ ] Every scheduled moment and every spot or contact opportunity is logged as encountered when it is on screen. (universal 8)
- [ ] Group decisions: a suggestion always wins; both destinations are existing attractions of equal appeal, never the one the player is at; doing nothing is fine (the group picks). (D1 5)
- [ ] The lantern bell: joining, floating alone and carrying on are plain, equal buttons; joining and floating alone cost the same. (D1 3)
- [ ] The sunset release looks the same whatever the afternoon was (the same crowd, the same lanterns); only the player's chosen place differs. (D1 1, 2)
- [ ] Day 2: the disclosure says the tokens are real, the other participant is real and chosen later, and one manifest is paid; nothing else is claimed about the other participant. (D2 3, 6)
- [ ] Day 2: manifests have no preselected option and no going back; the summary only states the numbers and the rate, no praise, no comparison, no shame. (D2 1)
- [ ] Day 2: nothing in the game reads day 1 data except the cosmetic boat design; tokens change nothing in play. (D2 2, 5)
- [ ] Day 2 deliveries: self and other crates look the same, sail at the same speed to docks chosen by path length only, unload the same way and show the same "Delivered."; the crate aboard names its dock only; sunset delivers a crate aboard and counts it. (D2 1, 4)
- [ ] Day 2: the parade is the same for everyone; villagers do nothing on day 2 that depends on the player's choices. (D2 1, 2)
- [ ] Sound: one piece of music, the same everywhere and all day; cues only for mooring (any dock) and activity steps (any spot); nothing sounds for a social moment, a choice or a delivery. (D1 2, D2 4)
- [ ] Nothing hints that personality is measured; consent text unchanged in spirit (copy scan). (universal 5)

### Checklist record

| Milestone | How it was run                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Result                                                                                    |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| F0        | Scaffold only: consent, the day's intro line and an empty canal stage for day 1 and day 2 (e2e `boot.spec.ts`). Copy scan and no-`Math.random` scan in place.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | All applicable items hold (no gameplay yet).                                              |
| F1        | Customization (no scoring, default preselected), canal sailing by tap, water tap and keyboard, profile to day 2 (`canals.test.ts`, e2e `canals.spec.ts`, axe clean). Every dock equidistant from the square; travel time = length / fixed speed.                                                                                                                                                                                                                                                                                                                                                                                                                    | All applicable items hold.                                                                |
| F2        | Day 1 MVP played solo (free spots, every invitation declined, nobody invited) and social (group spot, every invitation accepted, a passer-by invited), with the mouse and the keyboard (e2e `afternoon.spec.ts`, axe clean on scene, activity, dialog). Matching, schedule and moment tests pass. No clock on screen; sky only.                                                                                                                                                                                                                                                                                                                                     | All items hold for the F2 content (group decisions, gathering and finale come in F3).     |
| F3        | Day 1 with every moment, played fully solo (every invitation declined, no suggestion, a lantern floated alone, a quiet dock, a quiet release) and fully social (every invitation accepted, a suggestion every time and following the group, the bell at the square, the crowd at sunset), side by side (e2e `afternoon.spec.ts`): the same crowd at the release. Keyboard: focus on every moment's line, Enter answers nothing. Axe clean on the decision, the bell, the float, a quiet scene, the finale and the release. Unit tests: suggestion wins, pairs never include the current attraction, the group's seeded pick, follow, bell costs, identical release. | All items hold. Flag: the PRD's "Let's try the garden!" line (OPEN_QUESTIONS F3).         |
| F4        | All six attractions and both quiet docks on the map. Music, Painting and the railway played to the end at the companion spot (e2e `attractions.spec.ts`), axe clean on each; matching tests (same steps, time and outcome at every spot and every `activityWatchMs`) for all six; every attraction has a villager nearby for over 200 s of the afternoon; group decision pairs never include the player's attraction. Day 1 solo/social e2e re-run with six attractions.                                                                                                                                                                                            | All items hold.                                                                           |
| F5        | Day 2 to the summary: disclosure, six manifests and the summary, played "keep everything", "give everything" and keyboard only (e2e `dock.spec.ts`), axe clean on the disclosure, a manifest and the summary. SVO tests: published payoffs, seeded order, direction and paid item, nothing preselected, no back, the paid item independent of the answers. Copy scan covers the new lines. Deliveries and the parade come in F6.                                                                                                                                                                                                                                    | All day 2 items hold for the F5 content.                                                  |
| F6        | Deliveries: menus from the schedule file in order, crate positions seeded and logged, "keep everything" and "give everything" played side by side (e2e `deliveries.spec.ts`) with identical parades and the payout script computing both bonuses; keyboard only; axe clean on the map with a menu, a crate aboard and the parade. Unit tests: self and other crates with identical trip times, state and note; rest; sunset auto-delivery; the parade identical across participants. Copy scan covers the new lines (no praise, no thanks for giving).                                                                                                              | All day 2 items hold.                                                                     |
| F7        | Music and two plain cues (source scan `sound-symmetry.test.ts`), sound toggle unlogged (e2e: no sound or music events), reduced motion stops every page animation (e2e on a scene with animations), map status line for screen readers, axe clean on a scene and on the day 2 map. Lantern strings and the wake are the same for everyone. The 5-person playtest per day is for the research team.                                                                                                                                                                                                                                                                  | All day 1 and day 2 items hold.                                                           |
| F8        | Research deployment: `check-deploy -- --app festival` refuses TO_VERIFY settings, placeholder consent, sped-up clocks, debug builds and the P2 modules on both day folders, and differing study, endpoints or seed policy between the days (unit tests); `build:research` builds day 1 and day 2 from one bundle with each day's settings. Dry run: 10 bots × 2 days through the server, analysis and payouts (`analysis/sample_data/festival_*`). No game behavior changed (hash switches only in debug-capable builds).                                                                                                                                           | All day 1 and day 2 items hold; the deployed settings are filled in by the research team. |
| After F8  | Covariates only, no game change: the sound toggles now log `sound_toggle` (state in `session_start.sound`) from their click handlers, and every session logs `perf_sample` (frame rate per 10 s of active play). Neither is shown to the player or changes any feedback; the toggles look and work as before. e2e: the toggle's events (F7 test, which used to check that nothing was logged) and frame-rate samples on a full afternoon. Real-time dry run (2 bots × 2 days at `--speed 1`). The SVO data stays TO VERIFY.                                                                                                                                         | All day 1 and day 2 items hold.                                                           |

## Wind Traveller (Neuroticism)

From `docs/wind-traveller-PRD.md` §12 and §13, on top of the universal rules. **This location has
the strictest ethics rules of the project: when in doubt, the milder option.**

### Ethics and wellbeing (PRD §12, hard)

1. Every setback is minor (≤ 8 s), temporary and automatically reversed.
2. Nothing the player created (kite, journal) is ever damaged, altered or lost.
3. No startling effects: no sudden loud sounds, flashes, shaking or jump scares. Wind sounds rise and fall gently.
4. No escalation: events never become more frequent or stronger in response to the player's behavior. Sequences are fixed in advance.
5. No social evaluation, no judgments about the player, no fabricated performance feedback.
6. A Pause button is always visible; pausing stops the active-time clock and all events. Stop in the pause menu ends the session with full base payment. Pausing and stopping are logged but never treated as a personality signal on their own.
7. The debrief explains that the weather events were scripted and identical for everyone, and that no individual personality feedback is given.
8. No mental-health language anywhere in the game or the debrief.

### Location guardrails (PRD §13)

1. NU and SU events are matched in presentation; only the meaning of the caption differs.
2. The weather card never offers advice ("You should…"), reassurance tied to the player's behavior, or praise for calm.
3. No counters of events, no "storm warnings", no danger language ("danger", "risk", "lose", "broken", "crash", "hurry" are banned words, in the copy scan).
4. Journal and ending identical in structure for every player.
5. Version B check-ins never appear in version A, never during an event's cue, resolution or interruption.

### Manual checklist (run before closing every milestone)

Play the whole trip at least twice, once checking the weather card constantly and once never, with
the mouse and once with the keyboard only, in version A and version B, then tick:

- [ ] Every interruption lasts 8 s of active time or less, the kite hangs gently and recovers on its own; sky clicks during it do nothing and say nothing (`trip.test.ts`; `interruptionMs` ≤ 8000 in the schema). (§12.1)
- [ ] The kite design is never changed by anything after "Ready"; the journal gets one page per landscape whatever the player did, and pictures are only ever added. (§12.2, §13.4)
- [ ] Nothing sudden: clouds fade in over 3 s, the hanging kite droops over 0.7 s and lifts over 1.2 s, the light turns over 6 s; the wind sound dips and returns slowly; no flash, shake or loud sound. With reduced motion, nothing drifts or sways. (§12.3)
- [ ] The schedule is the same for a player who checks constantly and one who never checks (`trip.test.ts`, e2e `trip.spec.ts`); nothing the player does changes when or how strongly the weather happens. (§12.4)
- [ ] No text judges the player: no praise, advice or reassurance tied to behavior, no counts of events or checks (copy scan `test/guardrail-copy.test.ts`). (§12.5, §13.2, §13.3; universal 2, 3)
- [ ] Pause is on every screen after consent; it stops the clock and every event (`trip.test.ts`, e2e `pause.spec.ts`); Stop ends with `session_end {reason: "stopped"}` and the normal thank-you and redirect from every phase. (§12.6)
- [ ] The debrief says the weather was written in advance, the same for everyone, and that there is no individual feedback (`public/consent.json`, TO VERIFY by the ethics board). (§12.7)
- [ ] No mental-health or trait words anywhere (copy scan). (§12.8; universal 5)
- [ ] NU and SU cues share one presentation (size, fade, caption time, card update, 20 s resolution) and caption lengths within 2 words (`sequences.test.ts`). (§13.1)
- [ ] The click targets (sky, viewpoints, Picture, Journal, vane, Pause) never move, hide or change size because of the weather. (PRD §9)
- [ ] Version A shows no check-in; version B shows one at the start, one after each recovery window and one at the end, never inside a cue, resolution or interruption (`trip.test.ts`, both sequences); a check-in pauses the clock. (§13.5)
- [ ] No skill or timing in flying: a glide's duration depends on the distance only; no steering, no crash (`flight.test.ts`). (universal 4)
- [ ] Every weather event is logged as encountered when it begins (`opportunity_encountered`, kind `weather_event`). (universal 8)
- [ ] Cursor positions are recorded only with the separate, unchecked-by-default consent box; declining changes nothing in the game (e2e). (PRD §9)
- [ ] The retest sequences R1/R2 keep S1's and S2's structure and the cue's size and timing; only the captions and the look (soft mist instead of clouds) differ, and they follow every rule above (`sequences.test.ts`). (PRD §6.3)
- [ ] The analysis never scores pausing or stopping: `pauses_n`, `paused_ms` and `stopped` are quality information only; decliners' cursor columns are empty, not 0 (`test_kite_metrics.py`). (§12.6, PRD §14)
- [ ] The research build randomizes the version and counterbalances the sequences at real speed, with the cursor box and the debrief in the consent text (`check-deploy -- --app kite`). (PRD §7, §9, §12.7)

### Checklist record

| Milestone | How it was run                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K0        | Scaffold: `apps/kite` (Vite, React, PixiJS stage), config with URL and hash switches (debug builds only), consent with the optional cursor checkbox (ui-kit, unchecked by default), schema (mode `K`, module `kite`, phases, PRD §10 events). Copy scan with the §13 banned words, the trait words and a mental-health list; no-`Math.random` scan.                                                                                                |
| K1        | Kite design (Ready always available, nothing required), point-and-click and keyboard flying (glide time from distance only), three viewpoints, Picture, journal; glides and viewpoint pans are watching holds, 45 s idle in the landscapes (`flight.test.ts`, `trip.test.ts`).                                                                                                                                                                     |
| K2        | Weather card (same corner and look all session, not modal, its line changes only at scripted moments), event engine from the S1/S2 data files, windows that never overlap and are timed from the schedule (a late timer tick cannot make them overlap), 8 s interruptions with the same calm line every time (`sequences.test.ts`, `trip.test.ts`).                                                                                                |
| K3        | Shared cursor sampler (`packages/measurement/src/cursor.ts`, 30 Hz, delta-encoded batches ≤ 1 per 5 s, only while visible, focused, unpaused and inside the picture), `pointer_hint` covariates, consent switch; e2e: consented mouse session has batches, declined has none.                                                                                                                                                                      |
| K4        | Meadow, coast and summit in a fixed order, "Travel on" after the landscape time and its last window, calm 3 s travel, journal ending with three pages for everyone; full sessions in both versions and sequences, mouse and keyboard (e2e `trip.spec.ts`); "checks constantly" and "never checks" bots get the same session structure.                                                                                                             |
| K5        | Version B check-ins at the start, after each recovery window and at the end, two items, nothing preselected, Skip always there; the clock pauses meanwhile (`trip.test.ts` over both sequences; e2e).                                                                                                                                                                                                                                              |
| K6        | Soft wind (seeded noise, slow swells, a gentle dip while the wind rests), drifting clouds and warm light only, reduced motion stops drift and sway, Pause and Stop from every phase (e2e `pause.spec.ts`), axe clean on design, sky, weather card, pause menu and check-in. Feel playtest: after K6 the research team chose to playtest all four games together once the build is complete.                                                        |
| K7        | Analysis only (no game change): per-event rows, participant summaries, quality flags (`events_incomplete`, `mostly_idle` > 30%, `cursor_declined`, `checkin_skipped`, `stopped`, `low_fps`), the cursor opt-in comparison, the model specification (`analysis/README.md`). Pausing and stopping are quality columns, never scored; decliners' cursor columns are empty (`test_kite_metrics.py`). Copy scan and sequence tests unchanged and green. |
| K8        | Research deployment: `apps/kite/deploy/` (version "randomized", counterbalanced, real time, cursor box, debrief), `check-deploy`/`build:research -- --app kite`; retest sequences R1/R2 (S1/S2 structure, new captions within the 2-word matching rule and through the copy scan, a soft mist cue of the same size and timing; reduced motion stops its drift). Dry runs: pending.                                                                 |
