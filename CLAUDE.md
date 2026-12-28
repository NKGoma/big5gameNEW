# Little Worlds — notes for Claude Code

Read [`docs/little-worlds-master-GDD.md`](docs/little-worlds-master-GDD.md) first. It is the
reference above all location PRDs: research question, design principles, universal guardrails,
shared architecture and study design. Then read the PRD of the location you are working on.

| Location                         | Trait                                                | Spec                                                                                                                                                                                                                        | Code            | Status                   |
| -------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ------------------------ |
| Tiny Museum                      | Openness                                             | [`docs/tiny-museum-PRD.md`](docs/tiny-museum-PRD.md)                                                                                                                                                                        | `apps/museum`   | M0–M8 done               |
| Little Workshop                  | Conscientiousness                                    | [`docs/little-workshop-PRD.md`](docs/little-workshop-PRD.md)                                                                                                                                                                | `apps/workshop` | M0–M8 done               |
| Lantern Festival (Lantern Night) | Extraversion, Agreeableness                          | [`docs/lantern-festival-PRD.md`](docs/lantern-festival-PRD.md) + [`docs/lantern-night-redesign.md`](docs/lantern-night-redesign.md)                                                                                         | `apps/festival` | F0–F8, R-F1–R-F5 done    |
| Wind Traveller (Kite Island)     | Neuroticism                                          | [`docs/wind-traveller-PRD.md`](docs/wind-traveller-PRD.md) + [`docs/photo-journey-redesign.md`](docs/photo-journey-redesign.md)                                                                                             | `apps/kite`     | K0–K8, R-K1–R-K4 done    |
| First Shift (taxi)               | All five (v2; v1: Openness) + delegation (v3, Robin) | [`docs/first-shift-v3-robin-PRD.md`](docs/first-shift-v3-robin-PRD.md), on top of [`docs/first-shift-big5-PRD.md`](docs/first-shift-big5-PRD.md) and [`docs/first-shift-openness-PRD.md`](docs/first-shift-openness-PRD.md) | `apps/taxi`     | T0–T7, S0–S9, R0–R6 done |

When the GDD and a location PRD disagree, flag it rather than choosing silently.

## Hard rules

- **`GUARDRAILS.md` overrides everything else.** It holds the universal guardrails (GDD §6) and
  each location's own. If a request or idea conflicts with them, the guardrail wins: flag the
  conflict instead of working around it. Run the location's manual checklist before closing a
  milestone.
- Items marked `TO VERIFY` in a PRD or the GDD are research decisions. Implement them as config
  with the stated default and track them in `OPEN_QUESTIONS.md`. Never invent a final value.
- **One shared measurement layer** (`packages/measurement` + `packages/schema`). Apps extend it;
  they never fork it. New event types go into `packages/schema`, zod-validated.
- Measurement code is deterministic and tested. No `Math.random()` in `packages/measurement`,
  `packages/schema`, `server/src`, or an app's `src` (ESLint rule; `apps/museum/test/no-math-random.test.ts`
  also scans `apps/museum/src/{measurement,modes,museum,rating}` and `packages/measurement`;
  `apps/workshop/test/no-math-random.test.ts` scans all of `apps/workshop/src`).
  Use the seeded PRNG in `packages/measurement/src/rng.ts`.
- The measurement layer is separate from the game layer. Game components report interactions
  through the app's session (`useMeasurement()`), a subclass of the shared `MeasurementSession`:
  `session.logger.log(type, payload)`, `session.enterPhase()`, and app trackers such as the
  museum's `session.viewing.*`. They never compute or display scores.
- Log in event handlers, not in React effects (effects can run twice). `StrictMode` is off for
  this reason.
- When unsure, choose the option that changes the player's behavior least.

## Layout

```
docs/                    master GDD + location PRDs (verbatim; not formatted by Prettier), deployment guides
packages/schema          zod schemas + types shared by apps, server and scripts (events, config, manifest);
                         README.md: event reference (shared and kite events)
packages/measurement     shared measurement layer: Logger, ActivityTracker, ActiveClock, OpportunityTracker, PerfSampler,
                         CursorSampler, seeded rng, Transport,
                         device info, MeasurementSession (base class); ./testing has FakeTime / FakePlatform
packages/ui-kit          shared screens (consent, declined, end/debrief, device, error), debug console,
                         dialog, config helpers, startSession/finishSession; ./testing/jsdom-setup
apps/museum/             Tiny Museum (Vite + React 18)
  src/measurement        MuseumSession (archive order) + ViewingTracker (artwork open/zoom/pan)
  src/modes              Mode A / B / C flows, consent, intro, end, device gate
  src/museum             room, wall slots, archive, inspect view, customize, opening, walkthrough, store
  src/rating             rating screen shared by Modes A and B
  src/ui                 museum components (zoomable image, sound toggle, audio)
  src/config             research.config.json / consent.json loading and URL overrides
  public/                research.config.json, consent.json, artworks/manifest.json + images
  e2e/                   Playwright tests (desktop + mobile emulation)
apps/workshop/           Little Workshop (Vite + React 18, dnd-kit, zustand)
  src/measurement        WorkshopSession (module "workshop", snapshot once per station and trigger)
  src/projects           the three toys: steps, tools, tins, paint colors
  src/stations           station store (actions -> events), layout, settle rules, interaction profile,
                         StationScreen (live and frozen scenes)
  src/modules            optional modules (PRD §7): commitments (requests, store, request shelf,
                         offer dialog), sanding (stroke counter, keyboard sanding), trainset (store,
                         railway view), planning (aids store, checklist and blueprint view)
  src/snapshot           pure snapshot builder (PRD §8)
  src/art                SVG tools, props and toys
  src/ui                 synthesized sounds (cues: building vs one plain drop) and the sound toggle
  src/flow               consent -> intro [-> request] -> 3 stations with walks (WalkScreen) -> festival
                         (FestivalScreen) -> end
  e2e/                   Playwright tests (desktop)
  deploy/                production research.config.json + consent.json (TO_VERIFY until filled in)
apps/festival/           Lantern Festival (Vite + React 18, PixiJS 8, zustand)
  src/measurement        FestivalSession (module "festival"), counterbalancing, useOpportunityRef
  src/config             research.config.json loading (?speed=)
  src/boat               customization and boat art
  src/canals             canal graph (equidistant docks, routes, fixed speed), boat store, docks
  src/map                PixiJS stage and canal map (MapView: docks as buttons over the canvas)
  src/villagers          the 8 villagers and their fixed schedules
  src/activities         attraction steps (same at every spot), activity runs, scenes and art
  src/lantern            lantern pieces (8 sources), the HUD, the float-test scene
  src/making             phase A store (clock, moments, companions, samples), dialogs for invitations,
                         group decisions (data/group-decisions.json), the float test, the treasurer's bell
  src/evening            phases B and C: SVO plan (data/svo-primary.json), treasurer screens, disclosure,
                         delivery menus (data/delivery-menus.json), canal lights, the parade finale, summary
  src/ui                 synthesized music and cues (the same everywhere), the sound toggle
  src/flow               one session: consent -> intro -> customize -> making (phase A) -> treasurer (B)
                         -> delivery (C) -> parade -> summary -> end
  e2e/                   Playwright tests (desktop)
  deploy/                production research.config.json + consent.json (TO_VERIFY until filled in)
apps/kite/               Wind Traveller (Vite + React 18, PixiJS 8, zustand)
  src/measurement        KiteSession (module "kite", version A/B, sequence S1/S2), seeded assignment
  src/config             research.config.json loading (?speed=, ?version=, ?sequence=, hash words; debug only)
  src/weather            event engine (windows, cues, interruptions, each event's target wonder, the card's line)
  src/flight             point-and-click and keyboard flying, viewpoints (sky.ts: sky constants, no measurement import)
  src/camera             photo journey: viewfinder geometry, the six wonders and bonus subjects, Snap and the album
                         (album.ts logs photo_snap / album_open / album_close), event targeting and caption templates
  src/trip               the journey (one active-time clock per landscape, overtime until both wonders are in),
                         LandscapeView (Snap, album, overtime line), weather vane
  src/landscape          PixiJS scene (sky, landscapes, kite, clouds, subjects, viewfinder, mist); ambient.ts: other
                         people and the wonders' idle loops (pure functions of the time); never logs
  src/design, checkin    kite design, version B check-in
  src/flow               consent (+ cursor box) -> intro -> design -> [B check-in] -> meadow -> coast -> summit
                         -> grandma's postcard -> [B check-in] -> end; Pause/Stop on every screen
  data/                  weather-events.json (caption and card templates naming {wonder}), sequences/S1, S2 (main),
                         R1, R2 (retest; TO VERIFY)
  e2e/                   Playwright tests (desktop); helpers.ts drives the dry-run bots too
  deploy/                production research.config.json + consent.json (version randomized; TO_VERIFY)
apps/taxi/               First Shift (Vite + React 18, PixiJS 8, zustand): five traits, and delegation (Robin)
  src/measurement        TaxiSession (module "taxi"), seeded counterbalancing (assign.ts)
  src/script             the shift script (data/shift-script.json) and its validator (scheduling rules of the v2 PRD)
  src/city               the street plan (matched route pairs), geometry, coast, buildings, rerouting, pavements (bollards,
                         planters), the map validator (validate.ts: no short cut on any fork)
  src/sim                the cab, traffic, pedestrians: fixed steps of 1/120 s, no renderer
  src/render             PixiJS scene (ground, buildings with height, actors, camera); reads the sim, never logs
  src/shift              fares, passengers, route offers and choices, breaks, tokens (shift.ts); testing.ts: a whole
                         shift without a screen for the unit tests
  src/moments            what the script puts along the way, one system each (stranded, money, cutoff, messages, setbacks, path, backseat,
                         rules, fuel, rides, talk, channel); prompts.ts: questions with J/K/L; schedule.ts: `atS`
  src/robin              Robin, the delegation layer (separate from the Big Five): rules.ts (question or done), robin.ts (events, list, undo,
                         by hand, keep/remove), quiet.ts and pace.ts (ten quiet seconds), validate.ts (PRD v3 §6, §10 for scripts A and B),
                         versions.ts (search for script B), Phone.tsx, Setup.tsx
  src/end                tip pool (SVO logic and items imported from apps/festival), harbor
  src/hud                stage, HUD, minimap, dashboard with the radio, driving keys
  src/audio, src/ui      radio, jukebox and synthesized car sounds; sound state log; the two-option Choice screen
  src/lib                pauseClock.ts: game time and timers that stand still in a pause
  src/lot, src/diner     car lot; diner break (one table of waiting times for all options: feedback.ts), logbook (break and shift end)
  src/debug              only with debug=1, not in participant builds: codes of all five traits, researcher summary, robot driver
  data/                  fares, diner, newspaper, radio, robin, audio loudness (all TO VERIFY)
  e2e/                   Playwright tests (desktop); helpers.ts drives the dry-run bots too
  deploy/                production research.config.json + consent.json (TO_VERIFY until filled in)
server/                  Fastify POST /events -> data/<studyId>/<YYYY-MM-DD>.ndjson (all apps)
analysis/                compute_metrics.py (pandas; --module kite with --events, --consent-compare; --module taxi with --choices, --events), festival_payouts.py
                         and taxi_payouts.py (token ledger -> payout CSV), r/first_shift_cfa.R (lavaan models per trait) + sample data
scripts/                 shared tooling with --app museum|workshop|festival|kite|taxi: e2e runner + helpers (scripts/e2e),
                         check-deploy, dry-run (dry-run-lib, dry-run-workshop, dry-run-festival, dry-run-kite, dry-run-taxi),
                         build-research (workshop, festival, kite); museum only: validate-manifest, make-placeholders; festival only:
                         festival-data; scripts/music renders the taxi's music and voices (Python)
```

## Commands

```bash
npm install
npm run dev               # museum at http://localhost:5173/?mode=C&debug=1
npm run dev:workshop      # workshop at http://localhost:5175/?debug=1
npm run dev:festival      # festival at http://localhost:5177/?debug=1 (&speed=10 for fast phases A and C)
npm run dev:kite          # wind traveller at http://localhost:5183/#debug+speed10 (+B for version B, +S2 for a sequence)
npm run dev:taxi          # first shift at http://localhost:5187/?debug=1 (&speed=4, &station=jazz, &robin=B)
npm run dev:server        # log server at http://127.0.0.1:8787/events
npm run check             # typecheck + lint + validate-manifest + unit tests (all workspaces)
npm run test:e2e          # Playwright, all apps; -- --app museum|workshop for one
                          # CI: one job per app; festival and kite one worker, the kite's trips at 2× (E2E_SPEEDUP)
npm run validate-manifest
npm run test:analysis     # python3 -m unittest discover -s analysis
npm run dry-run           # 10 museum bot sessions -> analysis/sample_data/{dryrun.ndjson,metrics.csv}
                          # -- --app workshop: 10 workshop bots -> workshop_{dryrun.ndjson,metrics.csv}
                          # -- --app festival [--speed 4] [--parallel 3]: 10 bots, one session each ->
                          #    festival_{dryrun.ndjson,metrics.csv,choices.csv,payouts.csv}
                          # -- --app kite [--realtime]: 10 bots at 4x (4 at 1x, 2 per version) ->
                          #    kite[_realtime]_{dryrun.ndjson,metrics.csv,events.csv,consent.csv}
                          # -- --app taxi [--realtime]: 8 bots at 12x (2 at 1x) -> taxi[_realtime]_{dryrun.ndjson,metrics.csv,choices.csv,payouts.csv}, taxi_cfa/
npm run festival-data     # regenerate apps/festival/data (SVO items, delivery menus); -- --check to verify
npm run check-deploy      # production readiness of apps/museum/public (-- --app workshop; -- --app festival: apps/festival/deploy;
                          # -- --app kite: apps/kite/deploy)
npm run build             # both apps -> apps/*/dist (development settings)
npm run build:research -- --app workshop   # check-deploy on apps/workshop/deploy, then the participant build
npm run build:research -- --app festival   # apps/festival/deploy checked, then apps/festival/dist
npm run build:research -- --app kite       # apps/kite/deploy checked, then apps/kite/dist
npm run build:research -- --app taxi       # apps/taxi/deploy checked, then apps/taxi/dist
./scripts/build-pages.sh  # playtest site (all five games + start page, dev settings) -> _site/;
                          # .github/workflows/pages.yml deploys it to GitHub Pages
python3 analysis/compute_metrics.py server/data/<study>/*.ndjson -o metrics.csv   # --module workshop|festival|taxi [--choices c.csv] [--events e.csv, taxi: Robin] [--delegation-halves]
                          # --module kite [--events e.csv] [--consent-compare c.csv]
python3 analysis/festival_payouts.py server/data/<study>/*.ndjson --seed N [--rate R] -o payouts.csv
```

## Definition of done (per milestone)

Tests pass (unit, e2e, analysis), `validate-manifest` passes, the location's guardrail checklist
ticked, `OPEN_QUESTIONS.md` updated, `CHANGELOG.md` entry.
