# Changelog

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
