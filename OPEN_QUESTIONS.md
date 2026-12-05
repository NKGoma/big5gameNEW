# Open questions

Research decisions (`TO VERIFY` in the PRD) and implementation choices the research team should
confirm. Each is implemented as configuration or a documented default; none is final.

## Research decisions (PRD §18)

| #   | Question                                                                                  | Current default                                                                                                                  | Where                                                              |
| --- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 1   | Exact rating question, scale anchors and counter display (Chamorro-Premuzic et al., 2009) | "How much do you like this painting?"; 1 = "Dislike very much", 4 = "Neither like nor dislike", 7 = "Like very much"; counter on | `research.config.json` → `ratingScale`                             |
| 2   | Final 24 public-domain/CC0 artworks with consensual complexity pre-ratings                | 24 generated placeholders, `complexity: null`                                                                                    | `apps/museum/public/artworks/manifest.json`                        |
| 3   | Plaques (title/artist) in the walkthrough                                                 | on                                                                                                                               | `showPlaquesInWalkthrough`                                         |
| 4   | Idle threshold                                                                            | 15,000 ms                                                                                                                        | `idleThresholdMs`                                                  |
| 5   | Device policy for the pilot (PRD recommends desktop only)                                 | **Decided:** desktop only (`["desktop"]`); `?devices=all` allows phones in development builds                                    | `allowedDevices`                                                   |
| 6   | Consent text and debrief wording                                                          | placeholder text, `consentVersion: "TO_VERIFY"`, no debrief                                                                      | `apps/museum/public/consent.json`, `consentVersion`                |
| 7   | Recruitment platform and completion redirect URL                                          | none (`""`)                                                                                                                      | `completionRedirectUrl` (supports `{pid}`, `{study}`, `{session}`) |
| 8   | Hosting and data-retention rules for the logging server                                   | local NDJSON files under `server/data/`                                                                                          | `server/` (`DATA_DIR`)                                             |

## Implementation choices to confirm

- **Intro wording.** Mode A: "You will see 24 paintings, one at a time. For each one, choose how
  much you like it." Mode B: "Your museum is empty. Twenty-four artworks have arrived. Unpack the
  crates one at a time and choose how much you like each painting." Mode C: the PRD line only.
  The A/B rating instructions should be checked against the published procedure.

- **Placeholder artworks show id and style.** PRD §6.4 asks for this, but it conflicts with
  guardrail 9 if ever shown to participants. They are development-only; `validate-manifest`
  warns while they are present.
- **Logging before consent.** Events are recorded in memory from page load (so `session_start`
  and `device_info` exist), but nothing is sent or written to `localStorage` until consent is
  given. If consent is declined, everything is discarded. Exception: when the device is not
  allowed (`allowedDevices`), `session_start` + `device_info` are sent without consent, as
  PRD §11 asks ("log device_info only"). Ethics board to confirm.
- **Declining consent.** A "No, thanks" option shows a neutral "You can close this window"
  screen. No redirect. Does the platform need a separate decline URL?
- **Idle model.** An idle period starts `idleThresholdMs` after the last input (the threshold is
  a grace period, so looking at a painting without input counts as active up to the threshold).
  Regaining window focus counts as input. `idle_start`/`idle_end` are logged for every
  active ↔ inactive transition (input timeout, blur, or hidden tab); `visibility_change` is
  logged additionally when the tab is hidden/shown.
- **Seed.** `hash(studyId + ":" + participantId)` (FNV-1a → mulberry32). The separator avoids
  collisions such as `"ab"+"c"` vs `"a"+"bc"`. Without `?pid=` the participant id is
  `anon-<sessionId>`, so the order differs per load.
- **Rating latency** is measured from the image's `load` event to the **first** selection. A
  change within 300 ms sets `changedWithin300ms` and the final value is logged. The scale is
  disabled until the image has loaded.
- **Inspect on rating screens (Modes A and B).** `artwork_open` (source `thumb`) is logged when
  each rating screen's image is shown and `artwork_close` when it is rated, in both A and B,
  so viewing is comparable. Analysis must treat rating-phase opens as required, not voluntary.
- **`walkthrough_skip`** is logged when the player skips the opening animation (visitors). The
  walkthrough pan itself has no skip; its buttons are always available.
- **Keyboard placement.** Enter on a thumbnail opens the inspect view (same as a click). "Place
  on wall" opens the slot picker; choosing a slot with the keyboard logs `source: "keyboard"`,
  with a pointer `source: "tap"`. Moving a displayed artwork to another slot (drag or picker)
  logs `slot_swap` (target may be empty).
- **Long-press to favorite** (P1) is not implemented on touch because it conflicts with
  touch-drag; right-click favorites on desktop. Favorites are always available in the inspect view.
- **Audio** is synthesized with the Web Audio API instead of Howler.js sound files (no
  third-party audio assets to license). Effects default on, ambient room tone default off.
- **Mobile e2e** runs in Chromium with mobile device emulation (Pixel 7), not WebKit: only
  Chromium is available in the build environment. Add WebKit in CI if needed.
- **Server file date** is the UTC date the server received the batch.
- **bfcache.** On `pagehide` the client logs `session_end {reason: "pagehide"}` and beacons the
  queue. If the page is restored from the back/forward cache, the same session continues (seq
  continues); analysis should use the last `session_end`.
- **Playtest with 5 people (M6 acceptance).** Not done: it needs human players. The build is
  ready for it; suggested script: each person plays Mode C once on a laptop and once on a phone,
  think-aloud, no hints; note confusion about drag vs. tap, the archive handle and "Fill for me".
  Record the outcome here and in the GUARDRAILS.md checklist record.
- **Mobile walkthrough.** On screens up to 760 px wide the walkthrough walks along the wall at a
  readable size (a 16 s horizontal pan) instead of shrinking all six paintings to fit; with
  reduced motion there is no pan and the wall scrolls by hand. The pan is the same for every
  museum. Desktop is unchanged.
- **Accessibility scope.** Automated axe checks (WCAG 2.0/2.1 A and AA) cover consent, intro,
  rating (A and B), museum, archive, inspect, customize, the open dialog and the walkthrough on
  desktop and mobile. Drag and drop has a full keyboard / tap alternative (inspect → Place on
  wall → slot picker). A screen-reader pass by a person is still recommended.

## Analysis definitions to confirm (M7)

`analysis/README.md` documents every variable. The choices below are the script's, not the PRD's:

- **High / low complexity split** for `mean_liking_high_complexity` / `_low_complexity`: default
  is the median of the manifest's 24 complexity values (works equal to the median are in neither
  group), overridable with `--complexity-split`. TO VERIFY with the pre-rating study.
- **Voluntary events** include zoom and pan on rating screens (rating does not require them) and
  a cancelled "Open your museum?"; `n_voluntary_events_museum` counts the museum phase only, for
  comparing Modes B and C.
- **Breadth and depth** use inspect views outside the rating phase only; in Mode A they are empty.
- **Revisit rate** = share of opened artworks opened at least twice (arrow navigation back to a
  work counts as a revisit).
- **Several sessions per participant** (reloads) are combined into one row; the last rating per
  artwork counts; `multiple_sessions` is flagged.
- **`active_ms_total`** (engagement) and **`active_ms`** (process) are the same quantity; the PRD
  lists it under both dimensions.
- **Quality flags** describe and never exclude; exclusion rules are the research team's.
- **Consent version check.** The game refuses to start when `consent.json` `version` differs from
  `consentVersion`, so the logged version always names the text shown.
- **Debrief** (`consent.json` `debrief`) is shown on the end screen after the session is saved.
  With a completion redirect it is visible for only 1.2 s, so a long debrief belongs on the
  platform. Ethics board to decide.

## Monorepo and the master GDD (Little Workshop M0)

Points found while merging the GDD's universal guardrails and moving to the monorepo, with the
research team's decisions. Guardrails 8 and 2 and the names are settled in the museum update; the UI kit,
the schema and per-app tooling are workshop M1 work.

- **Universal guardrail 8 vs. the museum (opportunities encountered). Decided: both.** On
  desktop the archive is a 6 × 4 grid with all 24 thumbnails visible without scrolling, so
  opening the archive counts as encountering all 24 (e2e-tested at 1024×700, 1280×720 and
  1280×800). In addition, `thumb_visible {artworkId}` is logged the first time each thumbnail is
  ≥ 50% in view (IntersectionObserver; logging only). The analysis adds `archive_opened`,
  `n_thumbs_seen` and the flag `archive_not_all_seen`. Notes: visibility is geometric (inside
  the viewport and the grid's scroll area), so a thumbnail under the inspect view still counts;
  on a phone the grid scrolls, which is one reason research mode is desktop only. The archive
  is wider than before (`clamp(440px, 42vw, 680px)` instead of 380 px), and the wall slots may
  shrink to 60 px on narrow desktops so they stay beside the open archive.
- **Universal guardrail 2 vs. the museum's "n / 24" counter. Decided:** not a conflict; kept.
  GUARDRAILS universal rule 2 now says it applies to voluntary measured behaviors, not to
  progress through required tasks that are identical across modes.
- **Shared UI kit. Done (workshop M1).** `packages/ui-kit` holds the consent, declined, end
  (debrief), device and error screens, the debug console, the dialog, config helpers and the
  session start/finish flow. The museum uses it with unchanged behavior and logs.
- **Schema for a second app. Done (workshop M1).** `mode: "W"`, `session_start.module`
  (`"museum"` added to the museum's, additive, still `v: 1`), `WorkshopConfigSchema` (PRD §10)
  and the workshop events of PRD §9 that M1 uses. A schema check refuses events whose type, mode,
  module and phase belong to different locations. `compute_metrics.py` splits by module
  (`--module museum|workshop`; sessions without `module` are museum sessions).
- **Names. Decided:** Little Worlds everywhere. The workshop PRD now says `little-worlds/` (the
  research team's corrected copy). Packages are `@little-worlds/*`; the git repository itself
  is unchanged.
- **Per-app tooling. Done (workshop M1).** e2e specs live in `apps/museum/e2e` and
  `apps/workshop/e2e` (shared helpers in `scripts/e2e`); `npm run test:e2e -- --app museum|workshop`,
  `npm run check-deploy -- --app workshop`. `validate-manifest` and `dry-run` are museum only and
  refuse `--app workshop` (the workshop dry run is M8).

## Little Workshop M1 (station core)

Implementation choices made inside the workshop PRD for station 1. Each is a single place in the
code (`apps/workshop/src/projects/projects.ts` or `stations/`) and easy to change.

| Point                         | Choice in M1                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Why / to confirm                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Step → tool                   | Sailboat: saw → hammer → clamp → brush. Locomotive: saw → screwdriver → hammer → brush. Birdhouse: saw → clamp → hammer → brush.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | **Decided** (research team, after M1): approved, matches PRD §5.5. One tool per step keeps "exactly 4 of 6" (unit-tested).                                                                                                                                                                                                                                                            |
| Which step needs which tin    | The fastener step (hammer for nails, screwdriver for screws) needs the fasteners tin open; the paint step needs the paint tin. Sawing and the clamp step need none.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | PRD: "each project requires opening both tins once".                                                                                                                                                                                                                                                                                                                                  |
| Tin must be open at step time | Dropping the right tool on the toy while the needed tin is closed does nothing; the tin then pulses softly.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | **Decided** (after M1): approved on three conditions, all unit-tested in `StationScreen.test.tsx`: the same visual cue as the other next-step cues (the same `is-pulsing` class as the first-tool pulse), it stops the moment the tin opens, and it never appears for closing (a tin pulses only while closed and only while the current step needs it; never after the toy is done). |
| Step badge on the toy         | A small badge on the toy shows the current step's tool icon, and the tin icon while that tin is closed. No text.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Tells the player what to do next without words. Same for every player.                                                                                                                                                                                                                                                                                                                |
| `tool_pickup.from`            | Adds `"other"` to PRD §9's `hook / bench / floor / toy`, for a tool left on the shelf or elsewhere in the scene.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Schema is additive.                                                                                                                                                                                                                                                                                                                                                                   |
| Drops outside the four places | A tool dropped on the bin lands on the floor in front of it. A tool let go over the wall (not on the pegboard, bench, toy, floor or bin) falls onto what is below it: the shelf if it is above the shelf (`"other"`), else the bench if it is over the bench, else the floor. Snapshot counts `other` as out (not stored).                                                                                                                                                                                                                                                                                                                                          | "Dropping it anywhere leaves it there" (PRD §5.2). **Changed after M1:** in M1 every wall drop went to the shelf, even under the bench; now it falls.                                                                                                                                                                                                                                 |
| Dropping on an occupied hook  | The tool goes to the nearest free hook (by position on the wall).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | A hook holds one tool. `home_hook` stays false unless the free hook is its own.                                                                                                                                                                                                                                                                                                       |
| Where put-down items settle   | A tool comes to rest where it is dropped unless that would cover another tool's grab area (a 4 % × 2.4 % patch in its middle), put its own grab area under a tool or scrap (or a spot where sawing will put scraps), cover a tin lid, or leave any tool more than half covered by other tools (summed). Then it slides to the nearest spot on the same surface that keeps all that, or, if the surface is full, falls to the one below: shelf (holds about four) → bench or floor, toy → bench, bench → floor. Scraps lie on top of tools and keep off tools' grab areas the same way. `settle.ts`, unit-tested (incl. 300 seeded random sequences) and e2e-tested. | Required after M1: a messy bench must never make building slower (PRD §5.2). Sawing still puts its scraps on the fixed spots: tools keep their grab areas off those spots until the saw step is done. A tool used on a full toy completes the step and rests on the bench.                                                                                                            |
| Keyboard play                 | A click or Enter on a tool or scrap opens a menu of destinations in alphabetical order: Bench, Floor, Hook n (free hooks), Shelf, Toy; scraps: Bench, Bin, Floor. Every destination is one action away.                                                                                                                                                                                                                                                                                                                                                                                                                                                             | **Decided** (after M1): "Hook 1–6" approved, numbers only, in the menu only, never on the pegboard (guardrail 6).                                                                                                                                                                                                                                                                     |
| Test                          | One Test per station; the button disappears after it is pressed. "Next project" appears after the animation (6.5 s; 2.5 s with reduced motion).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | PRD §5.6. The `snapshot` `test_pressed` is taken at the press.                                                                                                                                                                                                                                                                                                                        |
| "Next project" in M1          | Ends the session (thank-you screen), since stations 2–3 come in M2.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Temporary.                                                                                                                                                                                                                                                                                                                                                                            |
| Intro text                    | "The village festival is in three days. Your workshop is ready. Let's make some toys." and a "Begin" button.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | **Decided** (after M1): approved (PRD open question 2, intro part; request wording comes in M3).                                                                                                                                                                                                                                                                                      |
| Audio                         | None yet. Sound comes in M7 (polish), with one plain placement sound for every drop.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | PRD §5.7, §16.                                                                                                                                                                                                                                                                                                                                                                        |
| Sweep gesture                 | Pressing on an empty spot of the bench or floor and dragging sends every scrap the pointer passes within about 2.6 % × 4.2 % of the scene into the bin; one `scrap_clear {method: "sweep"}` per stroke.                                                                                                                                                                                                                                                                                                                                                                                                                                                             | PRD §5.4 gives no radius. Pilot whether it is too strict or too loose.                                                                                                                                                                                                                                                                                                                |
| `msSinceTestPressed`          | Session time (`logger.now()`), including idle time.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Active time after the test is in the analysis (`active_ms_after_test`).                                                                                                                                                                                                                                                                                                               |
| Toys at stations 2–3          | Placeholder drawing until M2.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | M2.                                                                                                                                                                                                                                                                                                                                                                                   |

### Workshop PRD §17 open questions

| #   | Question                                           | Where it lives now                                                                                               |
| --- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 1   | Self-Discipline observation window                 | `disciplineWindowMs`, default 180000; `check-deploy --app workshop` warns while it is the default. Used from M5. |
| 2   | Wording of villager requests and the intro line    | Intro line **decided** (`INTRO_TEXT` in `flow/WorkshopFlow.tsx`); request wording in M3.                         |
| 3   | Sanding glow cue strength                          | M4.                                                                                                              |
| 4   | Real-world criterion (paid follow-up task)         | Outside the game.                                                                                                |
| 5   | Careful-responding indicators in the questionnaire | Outside the game.                                                                                                |
| 6   | Retest interval                                    | Study design; `seedPolicy: "participant"` keeps the station identical on retest.                                 |
| 7   | Consent and debrief text                           | `apps/workshop/public/consent.json` (placeholder; `check-deploy` refuses it).                                    |
