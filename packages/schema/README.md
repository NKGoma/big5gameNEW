# @little-worlds/schema

Zod schemas and types shared by the apps, the log server, the scripts and (by name) the analysis:
the event envelope and every event payload (`src/events.ts`), the research configuration of each
location (`src/config.ts`, `src/festival.ts`, `src/kite.ts`), the artwork manifest
(`src/manifest.ts`) and the festival and kite data files.

Every event is one NDJSON line with the envelope `{ v, studyId, participantId, sessionId, mode, seq,
t, wall, type, payload }`; `t` is session time in ms, `seq` counts from 0 per session. The server
validates each line with `EventSchema` and refuses anything else. Payloads are `.strict()`: a field
that is not listed here is refused, not ignored.

Adding an event type: add its payload to `PayloadSchemas`, its name to the module's list
(`SHARED_EVENT_TYPES`, `WORKSHOP_EVENT_TYPES`, `FESTIVAL_EVENT_TYPES`, `KITE_EVENT_TYPES`; museum
events are the rest), a test in `src/events.test.ts`, the type to `KNOWN_TYPES` in
`analysis/compute_metrics.py`, and, for the kite, a row below (a unit test checks that every kite
event type has one).

## Shared events (every location)

| Type                      | Payload                                                                                                                                |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `session_start`           | `{ module, seed, appVersion, config, sound? }` plus per module: kite `version` ("A" \| "B", as played) and `sequence` (S1, S2, R1, R2) |
| `device_info`             | `{ userAgent, viewportW, viewportH, devicePixelRatio, pointerType }`                                                                   |
| `consent_given`           | `{ consentVersion }`                                                                                                                   |
| `phase_enter`             | `{ phase }`; `phase_exit` the same                                                                                                     |
| `idle_start` / `idle_end` | `{}`                                                                                                                                   |
| `visibility_change`       | `{ visible }`                                                                                                                          |
| `opportunity_encountered` | `{ opportunityId, kind, context }` (the kite: `kind: "weather_event"`, context `{ type, landscape, sequence }`)                        |
| `position_sample`         | `{ x, y, nearestVillagerDist, villagersWithinR }` (festival: every 1 s on the canal map)                                               |
| `sound_toggle`            | `{ channel, on }` (covariate)                                                                                                          |
| `perf_sample`             | `{ medianFps, frames, windowMs }` (covariate; one per 10 s of active play)                                                             |
| `session_end`             | `{ reason: "finish" \| "pagehide" \| "stopped", totalMs, activeMs }`                                                                   |

The museum, workshop and festival events are documented next to their schemas in `src/events.ts`
and in each location's PRD. The festival's Lantern Night events (one session, no `day`):
`phase_start { phase, spotOrder? }` (replaces `day_start`), `lantern_piece`, `lantern_complete
{ pieces, autoCompleted }`, `making_end`, `float_test_offer` / `float_test_response`, `canal_lit
{ dockId, crateId }`, `finale_position { position, latencyMs, buttonOrder }` and the group
decisions' `bothUseful` ([`docs/lantern-night-redesign.md`](../../docs/lantern-night-redesign.md) §8).

## Wind Traveller (`module: "kite"`)

Wind traveller PRD §10, with the additions approved after K6 (marked **added**) and the photo
journey redesign ([`docs/photo-journey-redesign.md`](../../docs/photo-journey-redesign.md) §8; marked
**photo journey**). Times are ms;
`eventId` is the sequence file's id (`e01` …); sky points are 0..1 across and down the sky.

| Type                                   | Payload                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kite_design`                          | `{ shape, colors: [main, accent], tail, pattern, designActiveMs }`                                                                                                                                                                                                                                                                                                                           |
| `landscape_enter` / `landscape_leave`  | `{ landscape: "meadow" \| "coast" \| "summit" }`                                                                                                                                                                                                                                                                                                                                             |
| `landscape_overtime`                   | `{ landscape, overtimeMs, missing }` (R-K2): the landscape's time was up and Travel on appeared once its two wonders were in the album; `overtimeMs` of active time after the time was up (0 when both were in), `missing` wonders at that moment. Once per landscape                                                                                                                        |
| `viewpoint_move`                       | `{ from, to }` (viewpoints 0, 1, 2)                                                                                                                                                                                                                                                                                                                                                          |
| `kite_target`                          | `{ x, y, glideMs }`: the point chosen in the sky and the glide's duration (900 ms + 2.2 s per sky width)                                                                                                                                                                                                                                                                                     |
| `photo_snap`                           | **Photo journey:** `{ subjectId, subjectType: "wonder" \| "bonus" \| "none", landscape, inFramePct, isRetake, windowContext, covered, movementType: "snap" }`. A photo when a subject is ≥ 60% in the viewfinder, else `none` (nothing taken); `covered`: the subject was under the interruption's mist. Replaces `picture_capture`                                                          |
| `weather_card_open`                    | `{ textId }`: the line shown. **Added:** the PRD's `openMs` is only known at close                                                                                                                                                                                                                                                                                                           |
| `weather_card_close`                   | `{ textId, openMs }`: the line at close and how long the card was open                                                                                                                                                                                                                                                                                                                       |
| `event_cue`                            | `{ eventId, type: "NU" \| "SU", landscape, sequence, delayMs, target, targetPhotographed }`: `delayMs` > 0 when the cue waited for a move between viewpoints (max 10 s). **Photo journey (R-K2):** `target` is the wonder the event is about (one of the six; the landscape's unphotographed one, else the one nearest the camera), `targetPhotographed` whether it was already in the album |
| `event_resolve`                        | `{ eventId, outcome: "pleasant" \| "none" \| "calm" \| "interruption" }`                                                                                                                                                                                                                                                                                                                     |
| `interruption_start`                   | `{ eventId, announced, delayMs, target, targetPhotographed }`. **Added:** `delayMs`, since an unannounced interruption can wait for a move too (0 when announced); `target` (R-K2): the wonder the mist covers until `interruption_end`; `targetPhotographed` as of this moment                                                                                                              |
| `interruption_end`                     | `{ eventId, announced }`                                                                                                                                                                                                                                                                                                                                                                     |
| `interruption_input`                   | `{ eventId, count }`: sky clicks while the kite hangs, at most one event per second                                                                                                                                                                                                                                                                                                          |
| `window_mark`                          | `{ eventId, window: "baseline" \| "cue" \| "interruption" \| "recovery", edge: "start" \| "end" }`                                                                                                                                                                                                                                                                                           |
| `checkin_shown`                        | `{ at: "start" \| eventId \| "end" }` (version B only)                                                                                                                                                                                                                                                                                                                                       |
| `checkin_response`                     | `{ at, worry, irritation, skipped, latencyMs }` (version B only). **Added:** `skipped`; with Skip both ratings are `null`. Ratings 1 ("not at all") … 5 ("very")                                                                                                                                                                                                                             |
| `cursor_batch`                         | `{ t0, hz, dt, x, y }`: samples inside the game picture; `t0` session time of the first sample; `dt` ms since the previous sample (first 0); `x`, `y` first absolute, then differences, in 1/10 000 of the picture                                                                                                                                                                           |
| `cursor_consent`                       | `{ given }`: the optional cursor box on the consent screen (unchecked by default)                                                                                                                                                                                                                                                                                                            |
| `pointer_hint`                         | **Added** (PRD §9 covariates): `{ pointerType?, wheelDeltaMode?, pinch? }`, each value logged once when first seen (trackpad heuristic)                                                                                                                                                                                                                                                      |
| `album_open` / `album_close`           | **Photo journey:** `{ wondersDone }` / `{ openMs, wondersDone }`: the album opened and closed during the trip. Replaces `journal_view`                                                                                                                                                                                                                                                       |
| `postcard_shown`                       | **Photo journey:** `{}`: the album is sent and grandma's postcard appears (the same for everyone)                                                                                                                                                                                                                                                                                            |
| `pause_open` / `pause_close`           | **Added** (PRD §12.6): `{}` / `{ pausedMs }`. Never a personality signal on its own                                                                                                                                                                                                                                                                                                          |
| `session_end` with `reason: "stopped"` | **Added:** Stop in the pause menu, a normal end with full base payment                                                                                                                                                                                                                                                                                                                       |

Window order per event, in landscape clock time (active time, paused during the pause menu and
check-ins): `baseline` → `cue` (cue to resolution; NU and SU) → `interruption` (SU into an
interruption, or an unannounced interruption on its own) → `recovery`. The 12 events of PRD §6.1
are 10 windows: the 2 announced interruptions sit inside their SU windows (approved after K6).
