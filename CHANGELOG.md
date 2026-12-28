# Changelog

## First Shift — Fuel is back, reasons for being short of money, breaks that move on

- **Fuel** is a Conscientiousness measure again (Deliberation), with three opportunities instead of two: on the drive to the diner after fare 1 and on the drives to the pickups of fares 7 and 10 the tank is about half full and a station lies on the way. Refueling takes 5 seconds and costs nothing. Whoever never refuels sees a warning light at the last drop-off; the tank never runs empty. These are the drives without anything of Robin's, so none of Robin's times changed. The validator checks it for versions A and B, `robin_near_fuel_n` counts breaches in the analysis, and the dry run fails if it is not 0. Gauge, pump, map dots and sound are back, and so are the debug view's facet and the fifth indicator of the Conscientiousness model.
- **Short of money** (fares 4, 7, 10): each passenger gives one short reason: the card got declined, the wallet is at work, only took bus cash. Same length, same tone, nothing about the driver or about before. Texts in `apps/taxi/data/short-of-money.json`, TO VERIFY.
- **Breaks:** the page picked in the newspaper stays open until the player puts the paper down. A break moves on as soon as its items are done, and the logbook-or-pinball window always has its full 30 or 25 seconds at the end. 90, 135, 105 and 95 seconds are now the longest the breaks can take. The slow-player test (12 seconds per step) still passes. The coffee that filled the wait is gone.
- New event `paper_read`; `short_offer` has a `reason`.
- Length at research speed: 22.5 minutes for the thorough robot (before: 25.0), 24.1 for the one that also does all of Robin's tasks by hand (26.6), 19.9 for the quick one (23.7). The breaks took 48 to 68 seconds. Every event of Robin's on its own fare, at most 6.3 seconds late. Sample data regenerated.

## First Shift — Robin keeps clear of dispatch's messages

- Nothing of Robin's, scored or not, comes in the 20 seconds before or after an uncertain message of dispatch's, so both windows in which map checking is compared are free of it. The windows stay at 20 s and every event stays on its fare: on the fares with a message Robin now comes on the drive to the pickup or the diner. Fare 9 begins with a wait of 7 seconds. The last fare's two extra tasks come on the drive to the diner.
- The validator enforces it for versions A and B, the unscored tasks and the time for an answer included. The game holds it for slow and fast drivers too: second questions and tasks by hand move on to a later stop, and a message waits a moment after a task by hand at the pickup.
- Nothing of Robin's comes in the 10 seconds before the player decides between the direct way and the lost-and-found office either (drives to pickups 4, 7 and 10), the time for an answer included. Both events of fare 7 now come on the drive to the diner, and a task put off never lands at the drop-off before such a drive. In the validator too.
- Every event of Robin's logs whether a passenger was in the cab and how many vehicles were near. The analysis gives the delegation counts for heavy and light traffic and with and without a passenger, beside the fare's label; `--events` writes one row per event.
- `robin_near_message_n` and `robin_before_office_n` in the analysis count breaches; the dry run fails if one is not 0.
- Robin's keys (1 2 3, I, U, P) are on screen beside the phone.
- Measured again at research speed: 25.0 minutes for the thorough robot, 26.6 for the one that also does all of Robin's tasks by hand, 23.7 for the quick one. Every event on its own fare, 7 seconds late at most, both windows free. Sample data regenerated.
- A bill unanswered twice is paid by hand: confirmed, and written into the PRD copy with the other amendments.

## First Shift Robin R6 — Real-time run

- Length at research speed: 25.0 minutes for the thorough robot, 26.5 for one that also does all of Robin's tasks by hand, 23.5 for a quick one that leaves everything to Robin (target: 30 or less). Sample data regenerated.
- Robin's events keep their fare whatever the speed of the driver. In the first real-time run one of them did not fit between the flat tire and the drop-off of fare 8 by a tenth of a second, waited a minute and pushed the next one on. Now 8 seconds before a stop are enough (still 10 from everything else). Tested with a very slow and a flat-out driver. `robin_late_ms_max` in the analysis.
- **Bills are owed** (researcher's decision). A payment that is turned down or undone comes back at the next stop, and the player pays the same amount by hand. The garage's 14 tokens come back and the right 12 are paid, so those 2 tokens are all that can be saved. A bill unanswered twice is paid by hand too. A test takes all six bills through 20 ways of answering, turning down and undoing them, in changing combinations; the dry run checks the total of every robot.
- `approachMs` (the drive to the pickup) no longer loses the time that a task by hand takes at the drop-off. Only a stay at the pickup itself is left out, as intended.
- The browser tests hold on slow CI runners (also two of Lantern Night's; no change to that game).

## First Shift Robin R5 — Delegation in the debug view and the analysis

- Debug view: a table for Robin beside the five traits: what the player set, how the events came, the answers, what was undone or turned down, the two mistakes, keep or remove, and the 20-token question.
- `compute_metrics.py --module taxi`: a block of `robin_` columns (stated, revealed, busy and calm, the gap between the two, keep and willingness to pay, one set per event) and the driver's bills by who paid them. `--delegation-halves` adds the counts per half of the script.
- Tests: with and without Robin's events, every trait column, every coded choice and every facet of the debug view is the same. The R script drops the `robin_` columns before it builds a model. Conscientiousness keeps its four indicators.
- The dry run has bots that delegate everything, nothing, look at everything and never answer, and compares the debug view's delegation table with the analysis.

## First Shift Robin R1 to R4 — Robin, the delegation layer

One entry for four milestones: the phone, the settings, the events and the decision before the last fare work only together, so they landed together.

- **R1, the phone.** Robin is an assistant on the dashboard phone, installed in break 1. It asks (1 Go ahead, 2 Show me first, 3 I'll do it; 8 seconds), or does a thing at once and says so. P opens its list: every action from the moment it happens, with details and, for as long as it is open, Undo. Robin's voice is synthesized. All 12 events, bills and messages are in `apps/taxi/data/robin.json`.
- **R2, the settings.** Five of them on one screen in break 2 (payments, messages, reports, undo time, no answer), nothing picked beforehand and the order of the options seeded; break 3 lets the player change them. Before the setup a fixed rule applies: done, done, done, question. An unanswered question is asked once more at the next stop. A task done by hand waits for the next stop and takes 10 seconds: a bill is paid, a message is picked from two texts of the same length.
- **R3, the events.** Both scripts, A and B, are in the shift script with exact times; the version is seeded per participant (`?robin=A` or `B` with `debug=1`). The validator refuses a script that breaks PRD §6 or §10 in either version. In the game an event also waits until ten seconds have passed since anything else, so a fast or slow driver gets the same distance. Two of Robin's twelve things are wrong on purpose: the garage bill (14 tokens where 12 were agreed) and the message to Mia.
- **R4, keep or remove.** Before the last fare: "Keep Robin" or "Remove Robin", then "Would you keep Robin if it cost 20 tokens?" (hypothetical). The last fare has two more tasks, for Robin or for the player.
- Delegation is a construct of its own: no Robin event is coded as a trait, in the debug view, in the analysis or in the models (tests).
- The pause is on Escape and the Pause button; P is Robin's list now.
- 17 new event types (`robin_*`) and three reasons for a change of tokens. The driver's own bills come to 36 tokens in a shift, whoever pays them (34 if the garage's mistake is undone).
- The debrief says that Robin is not a real assistant and that Mia, Rosa, Sam and Leo are invented.

## First Shift Robin R0 — Changes to the shift (PRD v3 §2)

- `docs/first-shift-v3-robin-PRD.md` added. Work happens on `claude/taxi-robin`.
- Traffic lights are scenery: always green, no queues, no `traffic_light` event. School zones stay and are the only traffic rule that is scored.
- Fuel is gone: no gauge, no stops for fuel, no warning light. The two stations are still buildings of the city.
- Logbook, one or the other in every break: fill it in now (the pinball machine stays closed for that break), or play pinball now and fill it in at the end of the shift. The score is as before: now = 1, later = 0.
- Breaks last 90, 135, 105 and 95 seconds, the logbook part 30, 25, 25 and 25 (`breakMs` and `logbookWindowMs` are lists now). A slow player (12 s per step) still picks a newspaper page in every break (test).
- The voucher moved to break 3 and belongs to fare 9, which goes to the airport. Fare 7 goes to the Grand Hotel. The two buildings changed places; no stop, route or fork moved. The messages of fares 7 and 9 name the other place and were spoken again.
- Fare 1 passes the 10% rule since the last change (test: below 1%).
- Two passengers have other names, Emil (fare 2) and Hana (fare 5), because Robin will know a Leo and a Rosa.
- Analysis: Conscientiousness has four indicators (logbook, cleaning, forgotten items, school zones). Logs of version 2 with fuel and red lights can still be read.

## First Shift Shorter shift — Ten red lights, shorter breaks, fare 1

- Traffic lights: a shift now meets exactly ten, every one of them red, whichever routes are chosen (before: about 60, of which 31 red). They stand at four crossings that are passed several times. Each turns red as the cab comes near and stays red for about 5 seconds; stop line and queue are as before. A light already passed stays green until the next leg of the shift, so a detour or a wrong turn adds none.
- Breaks 2 to 4 last 95 seconds (before 105). A slow player (12 s per step) still reaches the newspaper and picks a page in every break. For that the waits at the counter are shorter, for every option alike: eating 2.2 s (4.2), the driver's answer 1.8 s (2.6), after a pick 0.7 s (0.9).
- Fare 1 ends before the corner of Hill Road and Mill Road instead of past it, so its route is the shortest way there is (before, 9.4% longer than one through streets nobody knows yet). The streets driven up to break 1 are the same. The map validator checks fare 1 like every other fare, and a test holds it below 1%. The railway station moved with it.
- The robot driver overtakes slow cars along the middle line. Before, it kept bumping into them, which made the measured lengths too long. The careful one still waits in every queue at a red light.
- Robots at research speed: 24.7 minutes for the one that does everything (was 31.4), 22.4 for the quick one (was 25.5). Part of the difference is the robot's better driving. Sample data regenerated.

## First Shift Playtest 2 — Streets, lights, people at the roadside, logbook

- Pavements are no longer a short cut. There are kerbs, bollards around every corner and planters across the pavement, and a cab that climbs a kerb slows down to a crawl. No crossing or route fork can be cut. The time on the pavement is logged with every fare (`offRoadMs`), not scored.
- Traffic lights are about twice as large and glow, with a wide stop line and a colored band on the road in front of it. The other cars keep to the lights and queue at red; `traffic_light` says how many stood ahead (`carsAhead`).
- People at the roadside are larger, wave with an arm and a hand sign, and the camera shows more of the street ahead of them. After driving past, E still works for 15 seconds, without stopping first; the GPS then leads back. Whoever never had the person on the screen has not met them (`stranded_missed`).
- Map validator (`apps/taxi/src/city/validate.ts`): on no fork may another way be more than 10% shorter than either offered route, and no two pavements may touch. It runs in the unit tests and in `check-deploy`. It refused one fork of the old itinerary; the first drop-off (which is where fare 2 begins) moved 10% of a street. An office and the three waiting people moved a little too, away from corners and queues.
- Diner: the dishes not tried yet are cactus pancakes, blue flower noodles and a black seaweed waffle, each with its own picture. "Today's pick" is gone.
- Logbook: in the last half minute of a break the question is "Fill in the logbook now" or "at the end of the shift". The pinball machine is there in both cases. Pages put off are filled in before the tip pool, about 10 seconds each. The score is the choice: now = 1, later = 0 (`logbook_choice`).
- Newspaper: clicks and page turns are logged as a side measure (`paper_click`, `paper_switch`).
- A red light that turned green while the cab was still rolling up behind other cars counts as kept: no rule was broken.
- Robots at research speed: 31.4 minutes for the one that does everything (was 28.4), 25.5 for the quick one (was 23.8). The first waits behind other cars at red lights, the second fills in four logbook pages at the end. Sample data regenerated.

## First Shift Forgotten items — The way to lost & found is on the GPS

- Playtest: players did not know how to get to the lost-and-found office. After fares 3, 6 and 9, with an item on the back seat, the GPS now shows two lines to the next pickup, both alike: straight there, and past the office. The small map shows both to their end.
- The item is left at the office in passing, without a stop or a key. A plain line says where it is now. No text says what to do with it.
- The item is a small picture above the map until it is returned or the next passenger gets in. Both offices are always on the maps.
- The offices moved to side streets that everybody has driven by then (Mill Road, Station Road). The two lines differ only there.
- New event `item_line` (`direct`, `via_office`, `other`); column `line` in the choice rows. The score is still only whether the item came back.
- Tests: the way past the office uses no street kept for a choice, no fork is offered before the pickup, and the fork after it is the same on either line.
- Robots at research speed: 28.4 minutes for the one that does everything, 23.8 for the quick one. Sample data regenerated.
- Browser tests on CI: whole shifts run at 8× instead of 24×, with a coarser picture of the city, and a click that comes too late is given up. The test robot had too little time for its choices at the diner on slow machines.

## First Shift PRD 2.1 — Break 1 lasts 90 seconds

- `docs/first-shift-big5-PRD.md` is version 2.1, with all decisions so far. The notes in `OPEN_QUESTIONS.md` that it replaces are gone.
- Break 1 lasts 90 seconds, so that everybody reaches the newspaper. Tested for every break with a player who takes 12 s per step.
- Settings named as in the PRD: `break1Ms`, `breakMs` (breaks 2 to 4), `cutoffPromptMs`.
- `first_shift_cfa.R`: driving on busy fares has its own exploratory model (`first_shift_exploratory_driving.csv`), with the tutorial fare and, when joined, gaming hours as controls for skill.
- Robots at research speed: 27.8 minutes for the one that does everything, 23.7 for the quick one. Sample data regenerated.
- The robot driver looks behind it before it reverses; it used to back into the kerb when it met another car head-on.

## First Shift decisions — Plain token counter, 6 s to answer, shorter breaks (2026-12-26)

- The token counter changes without sound, animation or a floating "+20", for pay, bonuses and tokens given away alike. Declared exception to universal guardrail 10 for real-money choices.
- Driving metrics are an exploratory, within-player measure (declared exception to universal guardrail 4): out of the main Neuroticism model in `first_shift_cfa.R`, into the new `N_exploratory_driving`.
- Honk or wave: 6 seconds, no countdown; no answer stays missing. The other car stays in sight while the question is open and steers around slower cars. The cut-offs, the flat tire and one channel question moved by 1 to 4 seconds in the script, and the validator now counts 10 s for a cut-off.
- Break 1 lasts 75 seconds, breaks 2 to 4 last 105 (`breakMs` is a list now). The puzzle boxes open by themselves after 30 s instead of 45; the last 30 s still belong to the logbook and the pinball machine.
- The PRD's milestone table says three puzzle types.
- Fixed: since S9 the sound button could not be clicked while a dialog was open (car lot, diner, tip pool).
- Robots at research speed: 27.5 minutes for the one that does everything (was 29.2), 23.6 for the quick one (was 25.2). Sample data regenerated.

## First Shift S9 — Polish, robots, real-time run

- Sounds for tidying, the fuel pump and the flat tire, a click of the radio set before every spoken line, and at the harbor the sea and the other drivers' voices.
- A pause also stops the music files, and the sound log no longer reports silence because of one.
- Layout: hints stay between the small map and the radio, dialogs cover the whole HUD, Pause moves below the sound control in narrow windows.
- School zones: the tolerance is now 3 km/h on the speedometer (21 map units per second); it was 3 map units.
- Consent text: how to pause and stop. The readiness check also lists the messages, small talk, channel, voices and the tip pool's payoffs.
- Robots at research speed: 25.2 minutes for the quick one that leaves everything, 29.2 minutes for the thorough one that does everything. Sample data regenerated (8 robots at 12×, 2 at research speed).

## First Shift S8 — Analysis: all five traits, measurement models, README

- `compute_metrics.py --module taxi`: every facet of the five traits (mean, coded, met), channel share, SVO angle, traffic map openings before and after each message, keys and recovery at the two setbacks, driving on busy against calm fares, controls from fare 1, tokens, pauses.
- `--choices`: one row per choice for all traits, with litter, items, fuel, red lights, school zones and the logbook.
- Flags: fewer than 8 fares, more than 32 minutes, stopped, debug sessions, besides those of v1.
- `analysis/r/first_shift_cfa.R` (lavaan): one factor per trait, ω, split halves per facet, the models without traffic rules and without small talk; tested against simulated participants.
- The dry run has eight mixed robots, checks 21 indicators on the page against the analysis, and writes payouts and models.
- Paused time counts for nothing: radio, channel and message windows leave it out.
- `session_start` says when a session was opened with `debug=1`.

## First Shift S7 — Pause and Stop, the end sequence, the researcher view for five traits

- Pause (button, P or Esc) on every screen from the sound check to the harbor: the city, the breaks, the setbacks, the questions, the music and the timers stand still. `pause_open` and `pause_close`.
- Stop here in the pause menu ends the session normally, with the tokens so far. `session_end` now carries tokens and completed fares.
- The debug overlay shows each choice with trait, facet and code; things left undone (litter, a forgotten item, fuel) count at the next pickup.
- The debug summary shows, per trait, the opportunities seen and the raw indicators: radio share, channel share, SVO angle, traffic map openings 20 s before and after each message, keys during setbacks, and driving on busy against calm fares.
- Browser tests: Pause and Stop in every phase, and the expected codes of all 17 facets for the all-low and the all-high bot.

## First Shift S6 — Neuroticism: messages, the traffic map, setbacks, busy fares

- Three threatening and three hopeful messages from dispatch, as pairs of the same length, with a voice. After 20 s a plain line follows; on fare 9 a slow stretch of 10 s, on fare 10 an open second lane.
- The traffic map (key M or a click on the small map) shows the city, the way and the traffic now. It changes only when dispatch reports something.
- The jam (fare 5, exactly 15 s) and the flat tire (fare 8, exactly 8 s) with one calm line. Driving keys are counted second by second and change nothing; the time to the next driving input is logged.
- Busy fares: about twice the traffic, and one unrelated call from dispatch with a voice.
- The path of the cab at 10 Hz (`path_sample`, ten seconds per event).
- The jam and the slow stretch show other cars waiting ahead.

## First Shift S5 — Agreeableness: stranded people, short fares, the voucher, the car that cuts in, the tip pool

- Fares 2, 5 and 8: somebody with heavy bags waves on the way to the pickup, and dispatch offers a bonus passenger at the same moment, who waits one block further down the same street. Whoever gets in rides to the same spot with the same stops; the difference is the 8 bonus tokens.
- Fares 4, 7 and 10: the passenger is 3 tokens short. Both answers get a reply of the same length.
- The airport voucher asked for at break 2: its 10 tokens arrive at fare 7's drop-off, only if it was kept.
- Fares 6 and 8: a car cuts in without touching or slowing the cab; three seconds for "Honk" or "Wave".
- The tip pool before the harbor: the six SVO items of Lantern Night (same data file, order rule and log events), with its disclosure text. `analysis/taxi_payouts.py` assigns recipients and computes the bonus; `festival_payouts.py` lends it the draw (results for Lantern Night unchanged).

## First Shift S4 — Extraversion: shared rides, seats, the drivers' channel, small talk, the harbor

- Dispatch offers two fare cards before fares 3, 6 and 9: one passenger or three, the same trip and the same pay.
- The busy counter or the quiet booth at every break; both reach everything on the counter. A murmur of voices is louder at the counter and during shared rides.
- The drivers' channel (key C) plays on top of the radio, which steps back a little; four drivers with their own synthesized voices and captions. Three times one of them asks something: while the channel is on, three replies show for 10 s (J, K, L or a click).
- Small talk on fares 1, 5, 8 and 10 with two equally long, equally friendly answers. No answer within 10 s is logged as `none`.
- The last question of the shift: join the drivers at the harbor (one quiet minute, can be left at any time) or head home. Same end screen.
- `scripts/music/voices.py` renders all spoken lines; `config.promptMs` and `config.cutoffMs`.

## First Shift S3 — Conscientiousness: logbook, litter, forgotten items, fuel, lights and school zones; two-minute breaks

- Breaks last exactly two minutes, and the last 30 s always belong to the shift logbook (three fields to confirm) and the pinball machine, side by side. A late start shortens the puzzle box first; what is not reached is left out; who is early has a coffee. The seat and the voucher question are in place too.
- Litter after fares 2, 4, 5, 7 and 8 and a forgotten umbrella, phone and scarf after fares 3, 6 and 9 lie on the back seat until the next pickup, then are gone without a word. Stop and press E to tidy up, or bring the thing to the lost-and-found box at the dispatch office (12–18 s away).
- A speedometer and a fuel gauge in the dashboard. The gauge follows the script, not the driving; a station lies on the way to the pickups of fares 2 and 4, the lamp comes on in fare 5 if nobody filled up, and the tank never runs empty.
- Traffic lights at 15 crossings, scripted per leg so that everybody meets the same reds, and three school zones with a 30 sign. Passing them has no consequence.
- Whole shifts now run without a screen in the unit tests (`src/shift/testing.ts`): the real game, session and diner with a robot driver.

## First Shift S2 — Openness: street signs, worn streets, three kinds of puzzle box

- A plate with the street's name stands where each street leaves a crossing, all over the city and in the same style; `route_choice.signsShown` says whether the fork's plates were on the screen.
- The minimap shows streets driven before with light wheel tracks in the color of the paper.
- Puzzle boxes: dials at break 2, sliding tiles at break 3, a row of beads at break 4, each with a small and a larger version under the same rule (`src/diner/puzzles.ts`). Both open by themselves after 45 s.
- The dashboard item is still offered and logged, but not scored: gone from the facets in the researcher view and the analysis.

## First Shift S1 — tokens, ten longer fares, calm and busy

- Ten fares over a larger street map: 64 streets, nine matched pairs of routes, rides of about 45–55 s of driving plus the way to the pickup. Breaks after fares 1, 4, 7 and 10, as the script says.
- New places: airport, pottery, stables, Grand Hotel, cinema, planetarium; two fuel stations and two dispatch offices, which get their use in S3.
- A progress bar counts the fares; a separate counter shows the tokens (20 per fare) and every change of it. The value of a token is on the intro card.
- Fares are calm or busy; passengers of busy fares are late. Fares 3, 6 and 9 also have lines for a group of three (offered from S4 on).
- `src/shift/shift.ts` is now the frame of a fare. What happens on the way will hang on to it as systems of its own (`ShiftSystem`). Latencies and timers can run on the game's own time, which stands still in a pause (`src/lib/pauseClock.ts`).
- Event types for all of v2 in `packages/schema` with their README. `tokens_update` replaces `earnings_update`; `fare_start`, `fare_end`, `route_choice` and `puzzle_choice` have new fields. `session_end` may carry tokens and fares.

## First Shift S0 — shift script, validator, config

- `docs/first-shift-big5-PRD.md`: First Shift measures all five traits from v2 on.
- `apps/taxi/data/shift-script.json` holds everything scripted in the shift: fares, moments, breaks,
  channel questions, the end. Shapes are checked by `packages/schema/src/taxi-script.ts`; the scheduling
  rules and counts by `apps/taxi/src/script/validate.ts`, in the tests and whenever the script is read.
- Config: length of breaks and of the logbook window, token amounts, setbacks, message window, path
  sampling, driving thresholds.
- GUARDRAILS.md: "First Shift v2".

## First Shift T7 — polish, bots, playtest build

- Driving: a tap at speed is now a small correction (2.6° instead of 5.5° for 60 ms) and a held key
  turns a corner as before; stronger lane keeping when the wheel is released; small corrections no
  longer end the straight-road boost. A handbrake turn used to stop the cab before 90°; it now takes
  0.6 s and keeps its speed. Camera closer to the cab.
- Contrast of the small ribbons raised (axe).
- Playwright: a bot that never takes the open option and one that always does end with the same
  earnings, end card and debrief, and the researcher summary shows 0 and 1; a whole session with the
  keyboard alone, with an axe scan of every menu; real keys, a real music file, no researcher view
  without `debug=1`.
- Two bots at research speed (`npm run dry-run -- --app taxi --realtime`).
- Behind a menu, a computer without a graphics card now rests between drawings of the city in proportion
  to what one costs. It used to draw without a pause there, which made menus slow (and the keyboard
  test time out on slow CI machines).
- First Shift is in the playtest site's build and on its start page; merged into
  `claude/affectionate-bell-v2c48r`, the branch the site deploys from.

## First Shift T6 — researcher view and analysis

- With `debug=1`: every choice as it happens with its facet and code ("Route F4: other route → Adv 1"),
  and after the shift a researcher summary (facets, radio shares, covariates, every choice). Loaded
  only in builds that allow debug; the participant build does not contain it.
- `compute_metrics.py --module taxi` with `--choices` (one row per measured choice), tests and README.
- "Shift done. Earnings: $120." before the debrief.
- `npm run dry-run -- --app taxi`: six different bots, with a check that the page's summary and the
  analysis agree on every facet and the radio share.

## First Shift T4 and T5 — the diner and the car lot

- The Blue Kettle: breakfast on the house in break 1, then dish → jukebox → newspaper → puzzle box.
  One table of waiting times for all options (`src/diner/feedback.ts`); a test runs both options of
  every choice and compares screens, sounds and times.
- Puzzle boxes with two or four dials and one rule; both open by themselves after 60 s, and either
  can be put down at any time.
- The car lot: two cabs and two dashboard figures, drawn with the same size and detail, nothing
  selected at first. The chosen cab is the one on the street; the figure wobbles on the dashboard.
- Copy scan (`test/guardrail-copy.test.ts`): banned words on options and prompts, praise and
  judgement anywhere, passengers who might comment on a choice.
- The city behind a menu draws fewer frames, so menus stay quick on slow computers.

## First Shift T3 — radio and sound

- The radio: seven stations by name, keys 1–7 or a click, start station counterbalanced. Stations keep
  playing while nobody listens. Off the air in the diner (`radio_air`).
- 15 music tracks, 8 jukebox songs and 3 spoken segments, written for the game and rendered by
  `scripts/music/render.py` with one soundfont and one mastering chain. All files within 0.1 LU
  of each other (`apps/taxi/data/audio.json`, checked by a test).
- Synthesized engine with gears, tires, wind, sea, gulls, door, coins and soft bumps.
- `sound_state` on every change and every 10 s; mute button and volume slider in the game.

## First Shift T1 and T2 — the city, the driving, the fares

- The city (`apps/taxi/src/city`): a seaside town of 18 named streets, planned so that seven pairs of
  routes match (±5% length, one road type, no shortcut) and every not-yet-driven street is offered
  once. Harbor, beaches, old town, park, farms, and a landmark at every stop.
- Driving (`src/sim`): fixed steps of 1/120 s with momentum, light drift, handbrake slides, a boost on
  straights and soft walls. Traffic runs fixed loops and slows for the cab; people step aside.
- Rendering (`src/render`): PixiJS with buildings that lean with the camera, tire marks, smoke, gulls,
  pigeons, boats, waves, cloud shadows and light that turns from morning to evening.
- The shift (`src/shift`): eight fares with their passengers, the same $15 and chime for each, GPS lines,
  rerouting, the route choice by the first street entered, the diner after fares 1, 3, 6 and 8.
- Head-up display: earnings bar, task, subtitles, a minimap that shows both ways and their street names.
- `window.__taxi` (only with `debug=1`): a robot driver that holds the player's keys, for tests and dry runs.

## First Shift T0 — scaffold

- Fifth app, `apps/taxi` (`docs/first-shift-openness-PRD.md`): consent, sound check, intro line and debrief;
  the shift itself follows. Dev server on port 5187.
- `packages/schema`: mode "T", module "taxi", its config, 20 event types, phases and opportunity kinds.
  `phase_start` is shared by the festival and the taxi, each with its own phases.
- Seeded counterbalancing (`apps/taxi/src/measurement/assign.ts`): start station, sides, highlights,
  presets and first pages.
- Shared scripts, CI, the playtest site and check-deploy know the taxi.

## CI — the e2e job on GitHub's runners (WebGL without a GPU)

- Cause: the runner has no GPU, so the festival and the kite render their WebGL scenes in software
  at 5–12 fps, and two workers' pages side by side starved each other (even short tests timed out
  waiting for a stable element). Museum and workshop (plain DOM) were never affected.
- `.github/workflows/ci.yml`: one e2e job per app (matrix, no fail-fast); a diagnostic step prints
  the frame rate the WebGL games got (`scripts/e2e/fps-summary.ts`); the festival job installs the
  analysis requirements (the evening test runs the payout script, which needs pandas).
- Festival and kite use one Playwright worker on CI (`playwrightConfig(..., { ciWorkers: 1 })`).
- CI-only speed setting (decided): `E2E_SPEEDUP` (default 2 when `CI` is set, 1 elsewhere) runs the
  kite's full-session tests 2× faster on CI, with doubled CI timeouts (`ciTimeout`). The festival
  keeps its local speeds: its activities and boat trips are real time at any clock speed, so a
  faster phase clock on CI only left them less time (the 16× evening ended before one delivery).
  Its two side-by-side tests run their sessions one after the other on CI (`sideBySide`), with
  longer CI timeouts. Local e2e runs, dry runs and research builds are unchanged.
- Every query costs a frame there, so the bots read the page once per pass (`readPage` in
  `scripts/e2e/shared.ts`: one `evaluate` returning everything they look at, written with plain
  loops because tsx, which runs the dry runs, wraps named functions in a helper the page lacks;
  used by the kite's trip bot and the festival's phase A and deliveries bots, which the dry runs
  share) and their optional clicks wait up to 3 s (1 s was too short to see a button stable at a few
  frames per second; the finale 5 s). On CI the WebGL apps' default test and assertion timeouts are
  longer (`ciSlowdown`: festival 3×, kite 2×), as are the festival tests' own timeouts (`ciTimeout`).
- Bot fixes found on the way: the delivery bot no longer waits forever on a crate when the menu
  closes; the kite bot closes a dialog left open by a failed click (an idle bot stopped the
  active-time clock); the "checks constantly" bot checks on every pass and its test asserts a check
  in every landscape instead of a fixed count; F4 stays at real time.
- Result on GitHub's runners: festival 20/20 in 23 min (it used to fail after nearly 2 hours),
  kite 17/17 in about 12 min, museum and workshop unchanged. Locally with `CI=1` on two cores the
  festival also passes 20/20. Short accelerated dry runs of both games check the shared bots; the
  real-time sample data is not regenerated (after the playtest, decided).

## Wind Traveller after R-K4 — decisions: captions, protective snapping, "storm"

- Captions: "for a moment" stays in both the NU and the SU templates (decided).
- Protective snapping counts photos of the still-missing target inside the cue window only
  (decided). New exploratory per-event columns `after_cue_snap` and `after_cue_snap_latency_ms`: for
  a target still missing when the cue ended, whether it was photographed before the event's
  recovery window ended. Never part of `protective_snap`; README updated; analysis test added.
- "Storm" in any form is a banned word (decided). It appeared in no game copy. The kite copy scan
  already matched `storm\w*`; it now tests "storm" on its own and also scans `apps/kite/deploy`
  (the production consent and debrief). GUARDRAILS names it.

## Wind Traveller: Photo Journey R-K4 — analysis, docs, playable build

- `compute_metrics.py --module kite`, per-event rows (spec §7): `target`, `target_photographed`
  (from the cue, or from `interruption_start` for a BI); **protective snapping**
  (`protective_snap`, `protective_snap_latency_ms`: a photo of the still-missing target during its
  SU or NU cue; only defined when the target was missing, so empty otherwise); **re-checking**
  (`album_opens_recovery`, `target_retakes_recovery` in the recovery window); **snap attempts
  during BI** (`int_snap_attempts`, `int_covered_snaps`). `int_switches` now counts album opens as
  well as weather-card opens. Pointer movements that end on Snap (`photo_snap.movementType`
  "snap") are left out of the kite target-choice movements. The SU−NU contrasts and the
  interruption means include the new measures.
- Participant rows: `photo_snap_n`, `album_open_n`, `photos_n`, `snaps_empty_n`, `retakes_n`,
  `wonders_done`, `bonus_done`, `album_open_ms`, `overtime_ms`, `overtime_landscapes_n`,
  `wonders_missing_at_time_up`, `postcard_shown`; `picture_capture_n` and `journal_views_trip` are
  gone with the journal. Model covariates in the README: `overtime_ms`, `photos_n`, `retakes_n`,
  per event `target_photographed`; `protective_snap` as a binomial GLMM on missing-target events.
- Tests: `PhotoJourneyTest` in `analysis/test_kite_metrics.py` (target and protective snapping,
  photographed targets giving empty cells, re-checking in recovery only, snap attempts during an
  interruption, the participant row and contrasts, Snap presses left out of the cursor movements).
- Docs: `analysis/README.md` (kite section), `docs/DEPLOYMENT-kite.md` (the smoke test photographs
  the six wonders and reads the postcard), the GDD's S4 row (photo journey), CLAUDE.md (status,
  layout).
- Fixes found by the dry run: `landscape_overtime.overtimeMs` is exactly 0 when both wonders are in
  at time-up (it could read 1 ms); the dry-run bots' one-shot pause, idle and stop now fire at the
  first flying step at or after their step (the stopping bot had played to the end).
- e2e: a bot framing a wonder gives way to a version B check-in that opens meanwhile (the trip
  loop answers it); the postcard Stop test skips ahead only while the landscape's time is not up.
- Dry-run sample data regenerated (`kite_*` in `analysis/sample_data`): 10 bots at 4×, nine reach
  grandma's postcard, one stops early; 0 malformed events.

## Wind Traveller: Photo Journey R-K3 — a living island

- Other people (spec §4): 3–4 other kite flyers with their kites, two walkers and a picnic in every
  landscape. They are a pure function of the landscape and the ticker time on fixed loops
  (`landscape/ambient.ts`): the same figures and density at every moment, never knowing about the
  weather, the events or the player. Kites, flyers and the picnic keep clear of the player's kite
  and flyer at every viewpoint, and everyone stands above the button bar. Reduced motion: they
  stand still.
- Bonus subjects: three per landscape (a fish-shaped kite, a dog with a ball, the beehives; a red
  sailboat, a dragon kite, a sandcastle; a box kite, the mountain goats, the mountain hut), always
  there; photos of them fill the album's bonus slots. None takes a wonder's frame (a test checks).
- The wonders' idle animations, each on its own loop: the windmill's sails turn, a pony grazes, the
  lighthouse's lamp glows, the seals bob, a bird circles the arch, the lake shimmers.
- Tests: stationarity (the same figures at every moment, every loop repeats exactly, the idle loops
  too; the module cannot see the weather or the player), 3–5 flyers per landscape, every bonus
  subject framable without taking a wonder's frame, clearances; e2e: a bonus photo fills a bonus
  slot and is logged `subjectType: "bonus"`.

## Wind Traveller: Photo Journey R-K2 — wonders as the weather's targets, mist, overtime

- Every weather event is about one wonder (spec §5.1): the landscape's wonder not yet photographed
  if there is one; otherwise the one nearest the camera (among the missing ones when both are
  missing). Chosen when the event begins, from the album and the camera only.
- Captions and weather-card lines name it: "Clouds are drifting toward the lighthouse. The light
  might change for a moment." (NU) and "Mist is gathering near the lighthouse. It might hide it for
  a moment." (SU); "Lighthouse: mist gathering." on the card. NU and SU templates match within two
  words with the longest name filled in (a test checks). **Flag:** the spec's own NU line ("…The
  light might change.") is three words shorter than its SU line, beyond its ±2 rule; "for a moment"
  was added to the NU line (OPEN_QUESTIONS). The retest sequences R1/R2 have their own templates;
  the captions they replace are removed from `weather-events.json`.
- A pleasant NU resolution lays golden light on the target. During any interruption a soft mist
  covers the target for exactly `interruptionMs`: Snap does nothing on it (the press is logged as
  `covered: true`), and the mist lifts as the wind comes back.
- Overtime (spec §6): no event comes after a landscape's time is up; "Travel on" appears only once
  its two wonders are in the album. Until then a gentle line says "One more wonder to photograph
  here." (or "Two more wonders…"), with no time limit. `landscape_overtime {landscape, overtimeMs,
missing}` is logged once per landscape (0 and 0 when both were already in).
- Events (`packages/schema`): `event_cue` and `interruption_start` gain `target` and
  `targetPhotographed`; new `landscape_overtime`.
- Tests: targeting (pure function and whole trips: a waiting bot always gets missing targets, a
  snap-at-once bot photographed ones), mist on exactly the target for exactly the interruption,
  overtime (late, at once, never), template lengths; e2e: whole sessions per version and sequence,
  Snap does nothing on the mist, the overtime line.

## Wind Traveller: Photo Journey R-K1 — the camera, the album, the postcard

- Story intro: "Your grandmother flew kites on this island as a girl. She'd love photos of its six
  wonders." (TO VERIFY).
- The kite carries a camera: a viewfinder beneath the kite (drawn in the scene; it glows while a
  subject is at least 60% in frame) and a Snap button that is always there, in the same place, and
  does nothing when nothing is in frame. S works as Snap. Every photo gets the same feedback: a
  soft shutter click, a polaroid that develops and flies into the album, a polite live-region line.
- The album for grandma replaces the travel journal: per landscape two wonder slots and three bonus
  slots; "Wonders n/6" on the album button; retakes keep the latest photo. The six wonders are
  drawn at the camera's exact boxes (the old windmill and the wild ponies, the lighthouse and the
  seal rocks, the stone arch and the mountain lake).
- The ending: the album is sent, and grandma's postcard reads "Thank you for the pictures. The
  island looks just like I remember." for everyone.
- Events (`packages/schema`): `photo_snap {subjectId, subjectType, landscape, inFramePct, isRetake,
windowContext, covered, movementType: "snap"}`, `album_open` / `album_close`, `postcard_shown`;
  phase `postcard` replaces `journal`; `picture_capture` and `journal_view` are gone (the analysis
  still reads them in old logs).
- Copy: "quick" and "before it's too late" are banned words; the check-in title is now "One
  question".
- Tests: Snap only at ≥ 60% in frame, identical feedback in every window, retakes, a covered subject,
  album open/close, keyboard framing of every wonder (unit); e2e: whole sessions per version and
  sequence (mouse and keyboard, photos at once or late), a snap-at-once and a waiting bot reach the
  same postcard, axe on the viewfinder, Snap, the polaroid and the album.

## Lantern Night R-F5 — analysis and docs

- `compute_metrics.py --module festival`: one row per participant for one Lantern Night session
  (spec §9). Phase A: the v1 Extraversion variables with `float_test_group` (0/1, in place of the
  gathering choice) and `finale_flotilla` (the parade finale, in place of the day 1 finale), each
  with its latency and button order; new `quiet_source_share` (quiet-spot pieces / pieces from
  sources the player chose; a reverse-keyed Gregariousness candidate). Covariates, never
  Extraversion indicators: `pieces_made`, `pieces_from_group_destination`, `stalls_visited`,
  `lantern_auto_completed`, `decision{1..3}_both_useful`, `moments_encountered`. Phases B and C:
  the Agreeableness variables unchanged (SVO angle, `delivery_other_share`, the choice rows), plus
  `canal_lit_n` and `docks_lit_n`. Active time per phase (`making_active_ms`,
  `delivery_active_ms`); covariates without a day prefix.
- Quality flags: `making_short` (phase A < 7.5 min active), `moments_missing` (fewer than 6 of the
  7 moments), `delivery_short` (phase C < 4 min active), with `mostly_idle` and
  `missing_session_end` as before; the day 1 / day 2 flags are gone.
- Payouts: one paying session per participant; the flag `day2_incomplete` is now
  `session_incomplete`. Old two-day logs still pay from their day 2 session.
- Docs: `analysis/README.md` (Lantern Night section), `docs/DEPLOYMENT-festival.md` (one session,
  one deploy folder, one link, no boat profile), the schema event reference, CLAUDE.md (layout and
  commands). The GDD's study plan (four sessions) and the fun-core rule were added in R-F1.
- Dry-run sample data regenerated (`festival_*` in `analysis/sample_data`): 10 bots, one Lantern
  Night each.

## Lantern Night R-F4 — the treasurer, canal lights, the parade

- Phase B: the SVO as built, framed as registering the lantern for the parade: title "Parade
  tokens", "Your tokens" / "Other participant's tokens", a plain "Confirm". The v1 §6.2 disclosure
  appears here word for word, between a framing line and the payment rule.
- Phase C: every crate is a box of canal lights; delivering it lights its dock the same way for a
  self or an other crate, whatever the tokens or distance (`canal_lit {dockId, crateId}`). Lit
  docks glow on the map and their lantern strings shine. Intro line "The canal still needs its
  lights." At sunset the villagers light every remaining dock, so the parade route is the same for
  everyone.
- Menu schedule regenerated for the 5 min phase: 12 menus (2 balanced blocks of 6; each half block
  holds, per distance, both beneficiaries and three token amounts).
- The parade finale: "Sail in the middle of the flotilla" / "Watch from the quiet bank" in a seeded
  order (`finale_position`), then the same parade either way, with the player's lantern floating
  in it.
- Tests: canal lighting identical, every dock lit at the end, the regenerated menus balanced, the
  finale's order, latency and identical parade; e2e for the finale by keyboard, axe on the finale
  and the parade, the solo (quiet bank) and social (flotilla) sessions; payout tests unchanged and
  passing.

## Lantern Night R-F3 — moments, the float test, useful decisions

- Moments retimed in phase A's active time: invitations at 1:00, 4:15 and 6:30, group decisions at
  2:00, 5:15 and 7:30, the float test at 3:15.
- The float test: "Test it with everyone at the square" or "Test it on my own at a quiet spot", in
  a seeded order, no third answer. Both open a 30 s scene in place (no travel) and give the same
  "Lantern floats" stamp under the lantern. Logged as `float_test_offer` / `float_test_response`
  and `opportunity_encountered` kind `float_test`.
- Group decisions offer the first two stalls (by each decision's priority list) that the player is
  not at and has no piece from; otherwise a fallback pair, logged `bothUseful: false`.
- Focus: a moment's dialog keeps the keyboard focus when it opens just as a scene opens or an
  activity step changes; when it closes, the focus returns to the scene (found by the solo/social
  e2e once invitation 1 moved to 1:00).
- Tests: moment times, one dialog at a time, the float test's equal outcomes (time, active time,
  stamp, no travel, activity left), its counterbalanced order, `pairFor` over every state; e2e:
  the solo session tests alone and the social one with everyone, the float test by keyboard and axe
  on its dialog and scene. Dry-run bots answer the float test.

## Lantern Night R-F2 — the lantern goal

- The lantern needs 4 pieces; 8 sources (six stalls, two quiet spots) each give their own piece
  once, on completing their activity. A repeat says "You already have this piece."
- Lantern HUD (bottom right): an empty frame that grows by the number of pieces (pieces 5–8 are
  decorations), with the same glow and chime for every new piece, whatever the source or spot.
- Quiet spots get real activities (a pressed lotus petal, a willow ribbon), as long as the
  attractions' median ± 10% (test).
- At the bell, a lantern with fewer than 4 pieces is finished by the lantern makers (one plain
  line); `lantern_piece` and `lantern_complete {pieces, autoCompleted}` are logged.
- Tests: pieces once per source, the same at every spot, nothing for an activity left early,
  completion and auto-completion, quiet durations, the chime's symmetry; e2e for the HUD, the notes
  and complete lanterns in the solo and social sessions.

## Lantern Night R-F1 — one session

The Lantern Festival is now one session, Lantern Night (`docs/lantern-night-redesign.md`, saved
verbatim): consent → intro → boat → A. making the lantern (9 min active) → the treasurer's bell →
B. the treasurer's boat (disclosure, six SVO manifests) → C. deliveries (5 min) → parade →
bonus summary → end.

- Config: `day`, `afternoonMs` and `deliveriesMs` removed; `makingMs` 540000, `deliveryMs`
  300000, `piecesRequired` 4, `piecesMax` 8 and `floatTestMs` 30000 added (the last three are used
  from R-F2/R-F3). One deploy folder and one participant build.
- Events: `phase_start {phase, spotOrder?}` replaces `day_start`; `making_end` (the bell's wait);
  phases `making`, `treasurer`, `delivery`; `day` is gone from `session_start`. Schema entries for
  `lantern_piece`, `lantern_complete`, `float_test_offer/response`, `canal_lit` and the new
  `finale_position` are in place for the next milestones. The gathering, the sunset finale and
  their events are removed.
- At 9:00 of active time the activity ends at its next pause and the boat sails itself to the
  treasurer's boat (the relabeled railway dock).
- One consent, with one added sentence that a bonus is possible; profile persistence removed.
- Fun-core rule added to `GUARDRAILS.md` (universal 10) and the GDD (principle 11, guardrail 10,
  decision log); Lantern Night guardrails and checklist; GDD study plan of four sessions.
- Copy scan also refuses "fail", "too slow" and "missed".
- Tests, e2e drivers, `check-deploy`, `build:research`, the dry run and the playtest start page
  follow the one-session flow.

## Tiny Museum — the 24 real artworks

Research decision 2 (artworks) approved: the placeholders are replaced by 24 lesser-known works,
6 per style, all marked CC0 by their museum (Art Institute of Chicago, National Gallery of Art,
Cleveland Museum of Art). Manifest `1.0.0` with title, artist, year, institution, source URL and
license for each; `complexity` stays null until the pre-rating study. WebP, long edge 2048 px
(four AIC images are smaller: no larger size is served; never upscaled), thumbnails 512 px,
original color profile kept, no cropping. The renaissance row has at most two religious works
(two were swapped for secular NGA works after review). `make-placeholders` now refuses to
overwrite a real set without `--force`. No code or behavior change: the game never shows labels
during play; plaques in the walkthrough now show the real titles and artists.
The museum dry-run sample (`analysis/sample_data/dryrun.ndjson`, `metrics.csv`) was regenerated
with manifest `1.0.0`; `check-deploy` no longer reports placeholder artworks for the repository.

## Playtest fixes — Little Workshop request items

- **Bug (playtest):** a person could never make the requested items. People hold a tool by its
  handle and aim with its working end, so the pointer missed the small item and the tool fell.
  A held tool that covers at least a quarter of an item's drop area now counts as let go on it
  (the toy under the pointer still wins; only tools; only the next tool makes a step), and the
  drop area includes the badge above the item. New e2e test drags like a person (handle grip,
  curved path, real time); unit tests for the drop rule.
- The item shows its next tool with the toy's own step badge (shared `StepBadge`), just above it:
  how to build it, with no glow or pulse (the request shelf stays without highlight).

## Playtest site on GitHub Pages

`scripts/build-pages.sh` builds the four games with development settings (study "dev", no log
endpoint, so nothing is sent anywhere; debug-capable so `?version=B` works) and relative paths,
plus a start page (`scripts/pages/index.html`) with links to every mode, day and version.
`.github/workflows/pages.yml` deploys it to GitHub Pages on pushes to `main` and the review branch.
Not a participant build: those still come from `npm run build:research`.

## Wind Traveller after K8 — Flight rate change

K7–K8 approved. "Flight interruption" (`cue_longest_no_target_ms`) is kept as defined; beside it,
the per-event table gains `target_rate_cue` and `flight_rate_change` (cue-window kite-target rate
− the player's own baseline rate for the same event, per minute of landscape time; empty for BI),
which is also included in the participant means and the SU − NU contrasts. Every cursor variable is marked
exploratory in `analysis/README.md`; cursor thresholds stay TO VERIFY. Sample tables regenerated.

## Wind Traveller K7–K8 — Analysis and research deployment

Decisions after K6 (approved): the 12 events as 10 windows, the session of about 18 min, the
payload additions and opt-in cursor consent; the research build randomizes A/B. The GDD's S4 row
now says about 20 min (version A or B, randomized). Playtests of all four games come after the
build is complete.

- **Schema docs.** `packages/schema/README.md`: the shared and kite events with the approved
  additions marked; a unit test checks that every kite and shared event type is listed.
- **K7 Analysis.** `compute_metrics.py --module kite`: per-event rows (`--events`: windows on the
  landscape clock, checks per window, card time, flight interruption, targets and pace,
  interruption inputs, switching away and recovery latency, cursor dynamics in matched windows,
  version B ratings), per-participant summaries by event type with SU − NU contrasts, quality
  flags (`events_incomplete`, `mostly_idle` > 30%, `cursor_declined`, `checkin_skipped`,
  `stopped`, `time_scaled`, `low_fps`) and `--consent-compare` (cursor opt-in vs declined on every
  other variable). Decliners' cursor columns are empty, never 0. The README has the variables and
  the model specification (multilevel, SU vs NU within person, random slopes). 15 tests.
- **K8 Research deployment.** `apps/kite/deploy/` (version "randomized", counterbalanced, real
  time; TO_VERIFY until filled in), `check-deploy` and `build:research -- --app kite` (refusing a
  fixed version or sequence, a sped-up clock, consent without the cursor box or a debrief),
  `docs/DEPLOYMENT-kite.md`. Retest sequences R1/R2: S1's and S2's structure with new captions and
  a soft mist cue (same size and timing). `dry-run -- --app kite [--realtime]`: 10 bots at 4× and
  4 at research speed; sample tables in `analysis/sample_data/kite_*` and `kite_realtime_*`.
- **Fix.** Pause and Stop were hidden under a version B check-in shown in a landscape (PRD §12.6);
  found by the dry-run bot that stops early. The pause controls now sit above check-ins (e2e).
- Consent text: "about 20 minutes" (was 17).

## Wind Traveller K0–K6 — Kite Island, playable (feel playtest next)

- **K0 Scaffold.** `apps/kite` (Vite, React, PixiJS stage, port 5183, `npm run dev:kite`), config
  from `public/research.config.json` with the PRD §11 defaults, debug-only `speed`, `version` and
  `sequence` switches (also as hash words: `#debug+speed4+B+S2`). Schema: mode `K`, module `kite`,
  phases intro → customize → [checkin] → meadow → coast → summit → journal → end, every PRD §10
  event (plus `pause_open`/`pause_close`, `pointer_hint`, `session_end` reason `stopped`), opportunity
  kind `weather_event`. ui-kit: an optional consent checkbox (`optionalConsentLabel`, unchecked by
  default) and `finishSession(…, "stopped")`. Measurement: `ActiveClock.pause()/resume()` and
  `late` callbacks, `ActivityTracker.setIdleThreshold()`, `MeasurementSession.finish(…, "stopped")`.
- **K1 Flying core.** Kite design (shape, two colors, tail, pattern; Ready always available;
  `kite_design` with `designActiveMs`), point-and-click flying with a fixed glide curve (time from
  distance only), keyboard flying (arrow keys move a marker, Enter flies), three viewpoints,
  Picture, the journal. Glides and pans are watching holds; 45 s idle in the landscapes.
- **K2 Weather station and events.** The weather vane and card (same corner and look all session,
  not modal, its line changes only at scripted moments). The event engine plays S1 or S2 from
  `data/sequences/*.json` on each landscape's active-time clock: baseline, cue and resolution,
  announced and unannounced 8 s interruptions (sky clicks counted per second, nothing happens),
  recovery; `window_mark` at every edge. Windows never overlap and are timed from the schedule, not
  from the timer tick (a late tick in a busy browser cannot stretch them). An event waits for a
  viewpoint move to end (max 10 s, `delayMs`).
- **K3 Cursor sampler.** `CursorSampler` in `packages/measurement` (30 Hz, inside the game picture,
  only while visible, focused, not paused and not in a check-in; delta-encoded `cursor_batch` at most
  every 5 s), only with the separate cursor consent; `pointer_hint` covariates.
- **K4 Landscapes.** Meadow, coast and summit drawn in layers that shift with the viewpoint;
  "Travel on" when the light turns, after `landscapeMs` and the landscape's last window; a calm
  3 s travel; the journal ending with one page per landscape for everyone, plus the pictures.
- **K5 Version B.** Check-ins at the start, after each event's recovery window and at the end; two
  items, five points, nothing preselected, Skip; the clock pauses meanwhile.
- **K6 Polish.** Soft synthesized wind (slow swells, a gentle dip while the wind rests) and a quiet
  pad; drifting clouds, a warm glow for pleasant outcomes, the kite drooping and swaying gently
  while the wind rests; reduced motion stops every drift and sway; Pause on every screen with Stop;
  screen-reader status for the kite, captions in a live region; axe clean on every screen.
- Tests: sequence rules per file (counts, window rules, no overlaps, matched captions), the whole
  trip in both versions and sequences (`trip.test.ts`: window lengths, interruptions, card changes
  only at scripted moments, same schedule for checking constantly and never, pause, idle, check-ins
  never inside a window), flying, config, assignment; e2e full sessions (A/B × S1/S2, mouse and
  keyboard), checks-constantly vs never-checks bots, Pause/Stop at every phase, axe, cursor consent.
  Copy scan with the PRD §13 banned words, a mental-health list and trait words.
- Flags in `OPEN_QUESTIONS.md` (Wind Traveller): "12 events" are 10 windows; 4 non-overlapping
  windows do not fit in 5 minutes (one landscape per sequence lasts about 6), so a session is about
  18 minutes, against ≈ 15 in the GDD's study plan and ≈ 17 in the PRD.
- Festival bots: the real-time dry run waits out the 60 s lantern release (the bot gave up after
  30 s at research speed); focus checks name the focused element when they fail.

## After Lantern Festival F8 — Covariates and a real-time check

- Sound as a covariate, in all three games: `session_start.sound` holds the sound state and each
  toggle logs `sound_toggle {channel, on}` (`all` in the festival and the workshop; `effects` and
  `ambience` for the museum's two toggles). The toggles look and work as before.
- Frame rate as a covariate: a shared `PerfSampler` (`packages/measurement`) logs `perf_sample`
  (median frame rate per 10 s of active play) in every session.
- Analysis, every table: `sound_on_start`, `sound_toggles_n`, `sound_off_share` (museum also
  `ambience_on_share`), `perf_samples_n`, `fps_median`, `low_fps_share` and the flag `low_fps`
  (median < 30 fps in more than 20% of samples); the festival per day.
- `dry-run -- --app festival` takes `--bots n` and `--name prefix`; a real-time run (2 bots × 2
  days at `--speed 1`) is in `analysis/sample_data/festival_realtime_*`.
  Compared with 4×: the clocks and trip times scale as designed; the 4× afternoon is too short for
  real-speed trips and activities (0 activities completed at 4×, 2 and 5 at 1×), so 4× tables check
  the pipeline only. Headless software rendering here gives 15–20 fps and the `low_fps` flag
  (details in `OPEN_QUESTIONS.md`, "After F8").
- SVO: the unit test's table is labeled for what it is (the PRD's values, not checked against the
  paper); the data stays TO VERIFY until the research team compares it with Murphy et al. (2011).
- Approved: canal trips about 38 s, the trading dock on the railway dock, music on by default; the
  "garden" notes are resolved.

## Lantern Festival F8 — Research deployment

- Production settings per day in `apps/festival/deploy/day1` and `day2` (TO VERIFY until filled
  in); `check-deploy -- --app festival` checks both days together (one study, one log and profile
  server, day 2's token rate, research clock, P2 modules off).
- `build:research -- --app festival`: one participant build per day (`dist/day1`, `dist/day2`).
- `dry-run -- --app festival`: 10 participants × 2 days against local servers, then the metrics
  table, the delivery choices and the payout CSV in `analysis/sample_data/`.
- `docs/DEPLOYMENT-festival.md`: settings, build, links, log and profile server, smoke test,
  analysis, payouts, dry run.
- Analysis: `moment_late` now allows 1 s of timer jitter on top of the 20 s pause cap (a moment
  shown at the cap was flagged as late).
- Demo builds (`VITE_ALLOW_DEBUG=true` only): `#day2`, `#speed4`, `#debug`, joined with `+`, for
  hosts that pass no query string. Participant builds ignore them.

## Lantern Festival F7 — Polish

- Music: one soft synthesized loop, the same everywhere on both days, from "Begin" to the end; two
  plain cues (mooring at any dock, an activity step at any spot); a sound toggle (on by default,
  not logged).
- The map: strings of paper lanterns along the outer canal with reflections, glowing more towards
  sunset and above the dusk; a soft wake behind the player's boat.
- Reduced motion: no page animation at all; the map's lanterns hang still and there is no wake.
- Accessibility: a status line on the map says where the boat is; the delivery menu's styles no
  longer clash with the manifest's.
- Tests: sound symmetry (source scan), e2e for reduced motion, the toggle and the status line; the
  day 1 driver checks the dialog focus independently of window focus.
- Exit playtest (5 people per day): for the research team.

## Lantern Festival F6 — Day 2 deliveries

- Day 2 flow: intro, disclosure, trading dock, deliveries until sunset, the lantern parade, bonus
  summary.
- Deliveries on the canal map: the railway dock becomes the trading dock; a menu of three crates
  from the fixed schedule (`data/delivery-menus.json`, generated by `npm run festival-data`) or
  "Rest by the water"; the cargo boat (`cargoSpeedFactor`) takes about 20, 38 and 50 s to near,
  canal and far docks; the crate unloads on arrival with the same "Delivered." for self and other.
  Sunset after `deliveriesMs` of active time delivers a crate still aboard.
- The parade: every boat around the outer ring, the same for everyone; then the summary with the
  paid manifest and the crates delivered.
- New events: `delivery_menu_shown`, `delivery_choice`, `delivery_complete`, `delivery_rest_end`.
- Analysis: `delivery_other_share` and delivery columns; `--choices` writes one row per menu choice.
  New `analysis/festival_payouts.py`: the ledger, a seeded derangement of recipients, the payout CSV.
- Tests: menu schedule balance and trip classes, the delivery store (self and other identical,
  rest, sunset, parade); e2e "keep everything" and "give everything" side by side with identical
  parades and the payout script, keyboard only, accessibility.

## Lantern Festival F5 — Day 2 dock

- Day 2 flow: intro, token disclosure (PRD §6.2 text and the payment rule), the trading dock,
  (deliveries in F6), bonus summary.
- The trading dock: six SVO manifests (primary items, `data/svo-primary.json` generated by
  `npm run festival-data`), seeded order and direction, nine options with nothing preselected,
  "Dispatch cargo", no back; the paid item is drawn by seed and logged.
- New events: `svo_item_shown`, `svo_item_answer`, `svo_paid_item`, `bonus_summary`. New config:
  `tokenRateLabel`.
- Analysis: `svo_angle`, `svo_category`, item answers, order and direction covariates, the paid item
  and the bonus; flags `day2_incomplete`, `svo_incomplete`.
- Tests: SVO data against the published items, seeding, the dock store; e2e "keep everything",
  "give everything", keyboard only, accessibility.

## Lantern Festival F4 — Day 1 complete

- Music, Painting and the Miniature railway, with their art; all six attractions and both quiet
  docks on the day 1 map.
- Group decisions use the PRD default pairs (Boat pond/Picnic, Lanterns/Painting, Music/Miniature
  railway) with disjoint fallbacks.
- Tests: matching for all six attractions, pairs never include the current attraction, e2e of the
  three new attractions and their accessibility. The day 1 analysis table (F3) covers all six.

## Lantern Festival F3 — Day 1 moments

- Playtest decisions synced into the PRD: `activityWatchMs` (the closing watch scene of every
  activity, default 30 s, identical at every spot), `cargoSpeedFactor` (day 2), group decision
  destinations from `apps/festival/data/group-decisions.json`.
- Group decisions at 3:30, 6:30 and 9:00: two villagers can't decide, the player suggests either
  destination (a suggestion always wins) or waits 6 s for the group's seeded pick; never the
  attraction the player is at (fallback pair). The group sails off; following is logged apart.
- The lantern bell at 4:30: go to the square (the boat sails itself), float one here, or carry on;
  the same 20 s float either way.
- The sunset finale replaces the placeholder: release the lantern at the square or at the nearest
  quiet dock, then a minute of lanterns rising at dusk over the map, the same crowd for everyone.
- Quiet docks (Lily pond, Willow bend) on the map with a calm scene.
- New events: `group_decision_offer`/`_response`, `group_follow`, `gathering_offer`/`_response`,
  `finale_offer`, `finale_position`, `quiet_complete`, `activity_leave`; phase `finale`.
- Analysis: `compute_metrics.py --module festival` with the day 1 variables (PRD §13) and quality
  flags (`day1_incomplete`, `time_scaled`, `moment_late`, plus the shared ones).
- Tests: moments (decisions, bell, finale, quiet docks), e2e of a solo and a social afternoon side
  by side with identical sunset scenes, keyboard and axe on every moment.

## Lantern Festival F2 — Day 1 core (MVP)

- Shared measurement: `ActiveClock` (a clock on active time, with `at` and `every`) and
  `OpportunityTracker` (`opportunity_encountered` once per opportunity, when at least half on
  screen).
- Day 1 afternoon: 10 minutes of active time, the sky shows the time, no countdown. 8 villagers
  sail fixed schedules on the canals. Lanterns, Boat pond and Picnic, each with a free spot, a spot
  beside a regular and a spot with three regulars, the same steps everywhere; companions add
  presence and three generic emotes.
- Invitations at 1:30, 5:30 and 8:00 ("Sure" / "Maybe later", counterbalanced, focus on the
  question), deferred to the next natural pause in an activity (≤ 20 s). Contact initiation with
  villagers passing by, moving to the free spot, "Go on alone", "Again".
- Position samples every second on the map. A placeholder sunset screen ends the afternoon (the
  finale is F3).
- Tests: activity matching, schedules, moments and deferral, clock and opportunities; e2e for a solo
  and a social afternoon, keyboard only, accessibility.

## Lantern Festival F1 — Boat and canals

- Boat customization (6 boat colors, 6 lantern colors, 3 sails; Ready), logged as `boat_customize`.
- The design is saved to the log server (`GET/PUT /profile/:studyId/:pid`, cosmetic fields only) and
  loaded on day 2 (`day_start.profile`: `loaded` or `default`).
- The canal map (PixiJS): a radial canal graph with every dock equidistant from the square,
  precomputed shortest routes, a fixed sailing speed. Sail by clicking a dock, tapping the water or
  Enter on a dock button (alphabetical). `sail_to`, `dock_leave`, `dock_arrive`; voyages are
  watched (activity holds).
- Tests: canal graph and travel time (`canals.test.ts`), server profiles, e2e for sailing, profile
  persistence and accessibility.

## Lantern Festival F0 — Scaffold

- `apps/festival` (Vite, React 18, PixiJS 8): consent and debrief from the UI kit, the day's intro
  line, an empty canal stage, Finish. `?day=1|2` picks the day; `?speed=` (development) speeds up
  the afternoon clock.
- Schema: mode `"F"`, module `festival`, `FestivalConfigSchema` (PRD §9), festival vocabulary
  (docks, attractions, villagers, spot configurations, boat design), the day 1 event types, and
  the shared `opportunity_encountered` and `position_sample`.
- Tests: config and profile helpers, copy scan (praise, remarks on company, trait words),
  no-`Math.random` scan; e2e boot for both days (`npm run test:e2e -- --app festival`).
- `GUARDRAILS.md` and `OPEN_QUESTIONS.md`: a Lantern Festival section.

## Little Workshop — Final fixes

- Feedback rule (PRD §5.7, synced): only required building steps get satisfying feedback. Making a
  requested item now plays the plain drop sound and the item simply shows its new stage (no tool
  sound, chime, particles or bounce). `feedback-asymmetry.test.tsx` covers it (cues, no remount,
  no animated request selector).
- Sanding kept out of the Orderliness measures: the snapshot's `scrapsSpawned` / `scrapsRemaining`
  count the saw's 6 scraps only, and `extraToolsOut` and `clutterItems` leave out the sanding
  block. New snapshot fields `sandingScrapsSpawned`, `sandingScrapsRemaining`, `sandingBlockOut`;
  `scrap_clear` gains an additive `sanding` count. Analysis: `sanding_scraps_remaining_s<n>` and
  `sanding_block_out_s<n>`; `tidy_before_test` leaves sanding out.
- Idle detection: `ActivityTracker.watch()` keeps the player active during scripted passive phases
  (the test animation, the walk, the festival until Finish, the train set running in view). The
  dry run had marked wdry07 idle 15 s into the festival. Tests at tracker, store and flow level.
- Analysis: `build_active_ms_excl_trainset_s<n>` / `_mean` / `_total` (the existing columns are
  kept). Workshop `short_session` lowered to under 2 minutes (PRD §12 still says 3: flagged);
  quality flags are documented as review flags, not exclusions.
- Sample data regenerated (`npm run dry-run -- --app workshop`): only the bot that looks away has
  an idle period.

## Little Workshop M8 — Research deployment

- Production settings in `apps/workshop/deploy/` (modules as the PRD, desktop only; study id,
  consent, endpoint, origins and completion link `TO_VERIFY`). `npm run build:research -- --app
workshop` checks them and refuses to build until they are filled in; check-deploy also refuses a
  `TO_VERIFY` study id or completion link and a non-https completion link.
- Guide: `docs/DEPLOYMENT-workshop.md`.
- Analysis: `tidy_before_test` and `build_active_ms` per station and mean, `build_active_ms_total`,
  `paint_variety`, `paint_changes`; the ridge column renamed `fetched_ridge_before_walls` (PRD
  §12); `analysis/README.md` documents every workshop column.
- Dry run: `npm run dry-run -- --app workshop` plays 10 seeded bot sessions and writes
  `analysis/sample_data/workshop_dryrun.ndjson` and `workshop_metrics.csv`; an analysis test checks
  the table against what each bot did. The dry-run server helpers moved to `scripts/dry-run-lib.ts`.

## Little Workshop M7 — Polish

- Sound (synthesized, on by default, a speaker toggle in the bar): each building step plays its
  tool's sound and a chime; a color choice, Test, the festival and the train set have their own.
  Every placement, tidying included, plays the same plain drop sound; picking up is silent.
- Building juice: the puff takes the look of the step's tool (sawdust, sparks, glints, paint),
  400 ms; a requested item bounces when one of its steps is made. With reduced motion a step gives
  the toy a still glow instead.
- Tests: `test/feedback-asymmetry.test.tsx` (building versus tidying cues at all three stations,
  identical drop sound everywhere, no remount on tidying, no animated storage in the stylesheet,
  sound toggle).

## Little Workshop M6 — Planning aids (experimental, default off)

- Planning aids (PRD §7.3, module `planningAids`, off in `research.config.json`): at station 3, two
  plain buttons open a Checklist (steps and open requests, as text) and a Blueprint (the same steps,
  drawn). A ridge piece lies on the window sill; the roof step needs it. Taken early, the roof goes
  on as usual; if not, the step badge shows it and it glows, and the roof waits until it is fetched
  (one drag or the keyboard menu). No text, no failure.
- Schema: `planning_aid_open`, `planning_aid_close` (`activeMs`, `ms`), `ridge_move`.
- Analysis: `checklist_*` and `blueprint_*` kept apart, `aid_opened_before_building`,
  `fetched_ridge_before_walls`, `ms_to_ridge_fetch`; missing unless the module was on.
- Tests: ridge piece (early, late, settle, used up), aids store, screen, aid content, flow; e2e
  late fetch with both aids and axe.

## Little Workshop M5 — Train set

- Train set (PRD §7.4, module `trainSet`): at station 2, right after the wheels step, "Your train
  set is here!" appears in the bar with a "Train set" button. The train set is its own view: drive
  the train, switch between the big loop and the branch, toot the horn; "Back to the bench" returns
  to the station as it was. Available until the end of station 3.
- Schema: `trainset_arrive`, `trainset_enter`, `trainset_exit` (`activeMs`, `ms`),
  `trainset_action`.
- Analysis: Self-Discipline columns within the `disciplineWindowMs` window (from the session's
  config) and over the whole session; missing when the train set never arrived.
- Tests: arrival after the wheels step in 100 seeded random sessions, store, view, station screen,
  flow (inert station, focus back, station 3); e2e train-set session; the speedrun asserts the
  arrival and that it was ignored.

## Little Workshop M4 — Sanding

- Optional sanding (PRD §7.2, module `sanding`): once a toy is finished, the sanding block glows
  once (`sanding_cue`; strength from config `sandingGlow`, "faint" by default). Moving the block
  back and forth over the toy makes strokes; each smooths the toy's look a little, saturating at 30
  strokes. Every 10 strokes leave 2 scraps beside the toy (6 at most). The block let go on the toy
  rests beside it. Keyboard: "Toy" in the menu holds the block over the toy; arrows sand.
- Schema: `sanding_cue`, `sanding_stroke` (strokes since the previous event, at most one per
  500 ms, flushed on putting the block down, Test and leaving); `scrap_spawn.source`
  ("saw" | "sanding"); config `sandingGlow`.
- Analysis: `sanding_strokes`, `sanding_any`, `sanding_active_ms`, `sanding_scraps` per station and
  mean, `sanding_active_ms_total`; missing where the cue was not shown.
- Tests: stroke counter, saturation and scraps, cue once per station, logging, layout rules with
  sanding scraps, identical test scene, cue strength, keyboard sanding, module off; e2e mouse
  sanding.

## Little Workshop — M3 decisions

- `docs/little-workshop-PRD.md` synced with the research team's version (§6 no thank-you, §7.1
  request timing, focus and answer order).
- Requests are offered on arrival at stations 1, 2 and 3 (top, whistle, yo-yo), right after
  `station_enter` and before building; never after a test. The intro's Begin now opens station 1
  directly. `requestOnArrival(stationId)` replaces the old moments.
- The offer dialog puts keyboard focus on the question text, not on a button. The left/right (and
  Tab) order of "Sure" / "Sorry, not this time" is counterbalanced per participant
  (`answerOrderFor(seed)`, seeded) and logged in `commitment_offer.answerOrder` (schema).
- Analysis: covariate `answer_order_accept_first`.
- Tests: flow-level unit test (whole session in jsdom: offers on arrival, the station inert under
  the dialog, no offer or answer between any `test_pressed` and `station_leave`, focus on the
  question, module off); answer order split and fixed per seed; both orders in the dialog; e2e
  asserts the same log rule in every commitments session and answers by keyboard in either order.
- OPEN_QUESTIONS: thank-you, wording, offer moments and dialog marked decided.

## Little Workshop M3 — Commitments

- Commitments module (PRD §7.1; `config.modules.commitments`, default on): three villagers ask
  for a small item (spinning top, whistle, yo-yo) before station 1 and after the tests at
  stations 1 and 2. The request dialog has two equal answers, "Sure" and "Sorry, not this time",
  neither preselected; Escape and clicks outside do nothing.
- A request shelf at every station (on the wall above the bin): accepted items stand in fixed
  places and are made in two steps (saw, then hammer) by dragging the tool onto the item or with
  the keyboard menu (open items are listed by name). Used tools rest on the bench; a wrong tool
  just lands below. Items carry over from station to station.
- Festival: each made item is held by the villager who asked; items not made are not shown.
  `festival_start.fulfilledRequests` lists them. No thank-you: flagged as a conflict between
  PRD §6 and universal guardrail 2 (OPEN_QUESTIONS).
- Schema: `commitment_offer`, `commitment_response`, `commitment_step` (with `step` and `toolId`),
  `commitment_fulfilled`; `REQUEST_IDS`.
- Analysis: Dutifulness columns (`n_offered`, `n_accepted`, `accept_rate`, `n_started`,
  `n_fulfilled`, `fulfil_rate_accepted`, `fulfil_latency_ms`, `response_ms`, per request
  `accepted_<id>`, `fulfilled_<id>`); empty when nothing was offered.
- Tests: requests data (same frame, tools every project needs), store, shelf and keyboard menu,
  wrong tool, module off, offer dialog focus, festival handover; e2e: speedrun declining every
  request, accepting and making every item, keyboard only with requests, all modules off, axe on
  the request dialog and the shelf; analysis.

## Little Workshop — after the M2 review

- A tool used on the toy (the drop that completes a step or starts the paint step) now comes to
  rest on the bench beside the toy, on the side where it was dropped, never over the toy
  (`usedToolSpot` in `stations/settle.ts`; PRD §5.2). A tool dropped on the toy without being
  used still lies on it, so `"toy"` stays a valid, rare location.
- `docs/little-workshop-PRD.md` synced with the research team's update (§4 earlier stations
  visible only during the walk, §5.2 tools after a step).
- Tests: after every step at every station the used tool is on the bench and off the toy (also
  in 60 seeded sessions with a crowded bench); e2e expectations updated (`toolLocations` now
  `bench` for used tools).
- `OPEN_QUESTIONS.md`: earlier stations, walk and festival timings, and tools after a step
  decided.

## Little Workshop M2 — Three projects and the finale

- The full session is playable: consent → intro → station 1 (sailboat) → walk → station 2
  (locomotive) → walk → station 3 (birdhouse) → festival → thank-you. Every station starts
  clean (all tools on their hooks, tins closed, no scraps).
- The walk (`flow/WalkScreen.tsx`): one long room pans from the station just left, exactly as it
  was left, to the next one (2.4 s; 0.4 s with reduced motion). Both are frozen: inert, hidden
  from assistive tech, without test ids. Phases `walk` and `station` are entered in the handler
  and its timer.
- Station 3's button reads "Go to the festival". Leaving it logs the leave snapshot, enters phase
  `festival`, logs station 3's `snapshot {trigger: "end"}` (new store action `endSnapshot`) and
  `festival_start {fulfilledRequests: []}` (new event type in `packages/schema`).
- The festival (`flow/FestivalScreen.tsx`): one fixed scene with the three toys in the player's
  colors (the boat on a pond, the train on a track, the birdhouse in a tree with two birds), six
  villagers cheering and a string of lights. No words; "Finish" appears after 10 s (4 s with
  reduced motion).
- Locomotive and birdhouse drawings in four build stages; the train runs on a track and the
  birdhouse is hung in a garden as their tests.
- The tins stand in their own cubby above the tool shelf, and no settled tool may overlap any
  part of a tin. The tool shelf has four fixed resting places.
- Analysis: `_mean` columns over the stations for every residue variable, `n_stations_left`,
  `festival_reached`, and `missing_snapshots` also when the festival started without the end
  snapshot.
- Tests: settle (no tool ever over a tin: 1 % grid, cubby and shelf drops, 300 seeded
  sequences; the shelf holds four), store (stations 2–3 from their project data; the end
  snapshot), festival and walk (identical festival whatever was tidied; no text; frozen walk);
  e2e: a whole session never tidying (phase order, snapshots, under 4 minutes), tidying
  everything at every station, keyboard only for the whole session, axe on station, walk and
  festival; analysis (three stations and the mean, missing end snapshot).

## Little Workshop M1 fixes — after the M1 review

- Put-down items settle (`stations/settle.ts`): every lying tool keeps a grab area in its
  middle that no other tool, scrap or tin lid lies on, and no tool is more than half covered by
  other tools. A tool stays where it was dropped when there is room; otherwise it slides to the
  nearest spot on the same surface, or falls to the surface below when that one is full (shelf →
  bench or floor, toy → bench, bench → floor). Scraps now lie above tools and keep off their
  grab areas; sawing still puts scraps on its fixed spots, which tools keep clear until then.
- A tool let go over the wall falls onto the shelf, the bench or the floor below the pointer
  (in M1 it always went to the shelf).
- A tool used on the toy completes its step even if the toy is full and it settles on the bench.
- Tests: settle rules (all six tools on one spot of every surface, with and without scraps; 300
  seeded random sequences), a full toy, and the tin pulse (same cue as the first tool, stops on
  opening, never for closing); e2e "A messy bench never slows building" (six tools dropped on
  one spot, then each required tool is grabbed on the first try). The "tidy everything" e2e now
  drags each tool off the toy directly.
- `OPEN_QUESTIONS.md`: tin pulse, "Hook 1–6", step → tool mapping and intro text decided.

## Little Workshop M1 — Station core

- New app `apps/workshop` (`npm run dev:workshop`, http://localhost:5175/?debug=1): consent →
  intro → station 1 (sailboat) → Test → Next project → thank-you screen. The station has the
  pegboard with 6 plain hooks, 6 tools, 2 lidded tins on a shelf, bench, floor, scrap bin and the
  toy. Drag and drop with dnd-kit (pointer and keyboard); a click or Enter on a tool or scrap
  opens a menu of destinations. Sawing leaves 6 scraps at fixed positions; scraps can be dragged
  one by one or swept into the bin. Paint step with 4 colors per part. A 6.5 s test animation
  (2.5 s with reduced motion), then "Next project" (always enabled).
- Picking up a tool has the same interaction profile from every place (unit-tested); tidying
  actions get the same plain placement as any drop, while completing a building step gets
  sawdust and a bounce (PRD §5.7).
- Measurement: `WorkshopSession` (on the shared `MeasurementSession`); events `station_enter`,
  `station_leave`, `step_complete`, `tool_pickup`, `tool_drop`, `tin_toggle`, `scrap_spawn`,
  `scrap_clear`, `paint_choice`, `test_pressed` and `snapshot` (triggers `test_pressed` and
  `leave`, each once per station; pure snapshot builder, PRD §8).
- `packages/schema`: mode `"W"`, `session_start.module` (`"museum"` added to the museum's,
  additive, still `v: 1`), `WorkshopConfigSchema`, workshop ids and payloads, and a check that an
  event's type, mode, module and phase belong to the same location.
- New `packages/ui-kit`: consent, declined, end (debrief), device and error screens, debug
  console, dialog, config helpers and the start/finish flow, shared by both apps. The museum
  moved to it with no change in behavior or logs.
- Tests: each app has its own e2e folder (`apps/museum/e2e`, `apps/workshop/e2e`, shared helpers
  in `scripts/e2e`); `npm run test:e2e -- --app museum|workshop`. Workshop unit tests cover the
  snapshot builder, project data (exactly 4 of 6 tools), the store, the interaction profile,
  the station screen, banned words in the copy and `Math.random`; e2e covers never tidying,
  tidying everything (rates 1.0), keyboard-only play and an accessibility scan.
- Scripts: `--app` argument (`scripts/app-arg.ts`); `check-deploy -- --app workshop` checks the
  workshop config and consent; `validate-manifest` and `dry-run` stay museum only.
- Analysis: `compute_metrics.py --module museum|workshop` (default museum). The workshop table
  has per-station tool return rate, home-hook rate, extra tools out, tins closed rate, scrap
  clearance, clutter, and time and active time after the test, from the `leave` snapshots.
- `GUARDRAILS.md`: Little Workshop manual checklist and M1 record. `OPEN_QUESTIONS.md`: "Little
  Workshop M1" (implementation choices and PRD §17).

## Tiny Museum update — decisions from the workshop M0 review

- Desktop archive: a 6 × 4 grid in a wider drawer (`clamp(440px, 42vw, 680px)`), so all 24
  thumbnails are visible without scrolling; opening the archive counts as encountering all 24
  (universal guardrail 8). Wall slots may shrink to 60 px on narrow desktops so they stay beside
  the open archive. Mobile is unchanged (4-column bottom sheet).
- New event `thumb_visible {artworkId}`: the first time each thumbnail is ≥ 50% in view
  (IntersectionObserver), once per artwork and session. Logging only.
- Analysis: `archive_opened`, `n_thumbs_seen` and the quality flag `archive_not_all_seen`.
- `research.config.json` defaults to `allowedDevices: ["desktop"]`; development builds accept
  `?devices=all`. e2e tests and the dry run allow phones explicitly; `check-deploy` warns when
  a research config allows mobile.
- `GUARDRAILS.md` universal rule 2: applies to voluntary measured behaviors, not to progress
  through required tasks that are identical across modes.
- `docs/little-workshop-PRD.md`: repository name `little-worlds/` (corrected copy).
- Museum PRD §7.2, §9.4, §11 and §18 and `OPEN_QUESTIONS.md` record the decisions.

## Little Workshop M0 — Monorepo

- Docs: `docs/little-worlds-master-GDD.md` and `docs/little-workshop-PRD.md` added; `PRD.md`
  moved to `docs/tiny-museum-PRD.md`. `CLAUDE.md` points to the GDD and lists the location PRDs.
- `GUARDRAILS.md`: universal guardrails (GDD §6) first, then Tiny Museum (unchanged), then
  Little Workshop (workshop PRD §11).
- `app/` → `apps/museum`. Packages renamed `@tiny-museum/*` → `@little-worlds/*`
  (`@little-worlds/schema`, `@little-worlds/measurement`, `@little-worlds/museum`,
  `@little-worlds/server`).
- New `packages/measurement`: Logger, ActivityTracker, seeded rng, Transport, device info and a
  generic `MeasurementSession` base class (app supplies its `session_start` payload and a
  `beforeEnd` hook), with test doubles at `@little-worlds/measurement/testing`. The museum keeps
  `MuseumSession` (archive order + artwork `ViewingTracker`) in `apps/museum/src/measurement`.
- Paths updated in scripts, e2e, Playwright, Vitest, ESLint, the server default config path,
  the analysis default manifest path and the docs. The no-`Math.random()` test also scans
  `packages/measurement`.
- No gameplay or event change: unit tests, the browser tests (desktop + mobile, incl.
  accessibility scans), analysis tests and the dry run pass as before.

## M7 — Research deployment

- `analysis/compute_metrics.py` (pandas): one row per participant with every PRD §12 candidate
  variable, idle time excluded, required actions not counted as voluntary, `quality_flags`
  (< 60 s, > 50% idle, missing `session_end`, `seq` gaps, plus descriptive flags). Definitions in
  `analysis/README.md`. 16 unittest tests, including a check that the event types match the
  shared schema and that idle-based active time matches the browser's `activeMs`.
- `npm run dry-run`: 10 scripted sessions (A/B/C, desktop + phone emulation) against local
  servers → `analysis/sample_data/dryrun.ndjson` + `metrics.csv`, a clean metrics table.
- Consent and debrief wording moved to `app/public/consent.json`; its `version` must match
  `consentVersion` or the game does not start.
- `npm run check-deploy`: refuses development settings (dev study id, empty or http endpoint,
  empty origins, placeholder consent or artworks, debug build) and lists TO VERIFY settings
  still at their defaults.
- `docs/DEPLOYMENT.md`: configuration, hosting, log server behind a proxy, smoke test, analysis.
- CI: analysis tests job.

## M6 — Polish

- Mobile walkthrough: a horizontal pan along the wall at a readable painting size (measured
  distance, starts once measured); reduced motion shows the wall still and scrollable.
- Dialogs (inspect, "Open your museum?") make the rest of the screen inert, so focus stays in
  the dialog; focus returns to the opener on close.
- Sound toggles use drawn SVG icons with `aria-pressed` and labels.
- e2e `a11y.spec.ts`: axe (WCAG 2.0/2.1 A + AA) on every screen in desktop and mobile
  emulation, reduced-motion check (no pan, plaques still shown) and Save image (a real PNG is
  downloaded, `save_image` logged).
- Not done here: the playtest with 5 people (needs humans; see OPEN_QUESTIONS.md).

## M5 — Mode B

- Rating phase styled as crates in the museum archive (lid slide, frame-sticker scale points)
  using the same `RatingSequence` and the same `config.ratingScale` as Mode A; then the museum
  flow identical to Mode C.
- The artwork is displayed with the same size formula in A and B (the crate frame sits outside).
- Property test (`modeB.no-dependency.test.tsx`): six rating vectors (all 1s, all 7s, random)
  give identical museum state, archive, customization options, auto-fill and museum-phase events.
- e2e: Mode B end to end on desktop and mobile; all three modes pass.

## M4 — Customization

- Customize panel: 4 wall colors, 3 lighting presets (P0), 3 frame styles for all frames (P1),
  bench / plant / rug toggles (P2). All available from the start; changes animate in ≤ 300 ms.
- Per-slot frame choice in the inspect view of a displayed artwork (`customize` with `slot`).
- Lighting layers sit behind the paintings (wall/floor overlays and per-slot spotlight cones), so
  artwork pixels are never tinted.
- e2e: every customize event logged and reflected in `museum_open.settings`.

## M3 — Museum core

- Museum store (zustand, per session): wall, favorites, settings, archive state, lock. Inputs are
  only the archive order and the logger. Every action logs exactly what happened.
- Auto-fill rule (§7.6) as a pure function: undisplayed favorites in archive order, then the rest
  in archive order; `autofill` + `slot_place {source:"auto"}` events; also applied on open.
- Illustrated room (plaster wall, cornice, baseboard, wooden floor, door), six slots with soft
  outlines and a first-slot shimmer until the first placement; framed paintings that keep their
  exact aspect ratio.
- Archive drawer (side panel / bottom sheet) with a glowing handle until first opened; identical
  thumbnails, neutral "on display" mark and heart; right-click favorites.
- Inspect view: full-resolution zoom/pan, favorite, place/move/take down, slot picker with tap and
  keyboard (arrows + Enter), prev/next in archive order, Escape.
- Drag and drop (dnd-kit, mouse + touch): archive → slot, slot ↔ slot, slot → archive.
- "Open your museum?" confirmation, opening with door and visitors on fixed paths (skippable),
  walkthrough pan with optional plaques, Save image, Keep decorating, Finish.
- Mode C flow; Mode B flow wired (rating phase in archive styling → museum).
- Tests: auto-fill property test, store tests, static + rendered mode gating, identical A/B scale;
  Playwright: Fill+Open in 3 interactions, drag/tap/keyboard sources, inspect navigation, reload
  without duplicates.

## M2 — Mode A

- App shell: config + manifest loading, `bootSession` (session start, device gate, consent gate),
  on-screen debug console (`?debug=1`), `Shift+L` NDJSON download when `logEndpoint` is empty.
- Consent (placeholder text, decline discards everything), intro, end screen with flush and
  completion redirect (`{pid}`, `{study}`, `{session}` placeholders).
- `ZoomableImage`: wheel, trackpad/touch pinch, +/− buttons (1×–4×), drag-to-pan; shared by
  rating screens and (later) the inspect view.
- `RatingSequence` + `RatingScale`: archive order, scale from `config.ratingScale` only, 300 ms
  auto-advance with change window, latency from image load, next 2 images preloaded.
- "Please play on a computer" screen when `allowedDevices` excludes the device.
- Playwright setup (dev server + log server, desktop + mobile emulation) and Mode A e2e tests.

## M1 — Measurement core

- `Logger`: one API for all events; zod validation at emit time (throws in dev/tests, drops with a
  warning in production); `seq` strictly increasing without gaps; append-only history.
- `ActivityTracker`: visible + focused + input within `idleThresholdMs`; `idle_start`/`idle_end`,
  `visibility_change`; `activeMsBetween(t0, t1)`; robust to throttled timers.
- `ViewingTracker`: `artwork_open`/`artwork_close` (wall-clock + active ms, max zoom), zoom
  debounced 250 ms, one `pan` per continuous pan.
- Seeded randomization (FNV-1a + mulberry32); archive order = rating order.
- `Transport`: consent-gated queue mirrored to `localStorage`, 5 s batches, exponential backoff,
  `sendBeacon` on pagehide/hidden (text/plain), recovery of queues from earlier page loads,
  console-only mode when `logEndpoint` is empty.
- Logging server (`server/`): Fastify `POST /events`, shared zod schema, NDJSON per study and day,
  idempotent on `(sessionId, seq)` across restarts, CORS allow-list, per-IP rate limit, storage
  adapter interface.

## M0 — Setup

- npm workspaces: `packages/schema` (zod schemas for events, config, manifest), `app`, `server`.
- TypeScript strict, ESLint (incl. `Math.random` ban in measurement-relevant code), Prettier,
  Vitest, Playwright, GitHub Actions CI.
- Research config loading with URL overrides (`mode`, `study`, `pid`, `debug`).
- 24 generated placeholder artworks (`npm run make-placeholders`) and `npm run validate-manifest`.
- `CLAUDE.md`, `GUARDRAILS.md`, `OPEN_QUESTIONS.md`, `PRD.md`.
