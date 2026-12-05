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
- **Shared UI kit.** The GDD's layout has `packages/ui-kit` (consent, debrief, cozy components).
  M0 did not create it (not in the M0 list); the consent screen still lives in `apps/museum`.
  Proposal: extract consent/debrief into it in workshop M1, when the second app needs them.
- **Schema for a second app.** `session_start.config` is still the museum's config and `mode`
  is `A | B | C`. Workshop M1 adds `mode: "W"`, the `module: "workshop"` field and the
  workshop config (workshop PRD §9–10) to `packages/schema`; `compute_metrics.py` will then
  select rows by `module`.
- **Names. Decided:** Little Worlds everywhere. The workshop PRD now says `little-worlds/` (the
  research team's corrected copy). Packages are `@little-worlds/*`; the git repository itself
  is unchanged.
- **Museum-only tooling at the root.** `scripts/` and `e2e/` still serve the museum only; the
  workshop will get its own e2e specs and dev-server entry in M1.
