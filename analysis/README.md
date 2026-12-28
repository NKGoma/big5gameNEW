# Analysis

`compute_metrics.py` turns the log server's NDJSON files into one row per participant
(PRD §12). The columns are **candidate variables only**: no weights, no scores, no
interpretation. The game itself never computes any of them.

```bash
python3 -m pip install -r analysis/requirements.txt     # pandas
python3 analysis/compute_metrics.py server/data/<study>/*.ndjson -o metrics.csv
python3 -m unittest discover -s analysis                # tests (npm run test:analysis)
```

Options: `--module museum|workshop|festival|kite|taxi` (default `museum`: which location's table to write; each
session's `session_start.module` says where it belongs, and sessions logged before the field
existed are museum sessions; the number of sessions of the other location is reported on stderr),
`--manifest` (default `apps/museum/public/artworks/manifest.json`: styles and complexity
come from it, so use the manifest the study ran with) and `--complexity-split` (see below).

`sample_data/` holds the output of `npm run dry-run`: 10 scripted bot sessions and their
metrics table (`workshop_*` for `-- --app workshop`; `festival_*` for `-- --app festival`: 10 bots,
one Lantern Night session each, the metrics, delivery choices and payouts, clocks at 4× so every row is `time_scaled`;
`kite_*` for `-- --app kite`: 10 bots at 4× with the research settings, the participant table,
the per-event rows and the cursor opt-in comparison; `kite_realtime_*` for `-- --app kite
--realtime`: 4 bots at research speed, 2 per version; `taxi_*` for `-- --app taxi`: 8 bots at 12×, the participant
table, the per-choice rows, the payouts and, in `taxi_cfa/`, the output of the R script; `taxi_realtime_*`: 2 bots at
research speed).
It is synthetic and only shows that the pipeline works end to end.

## Input handling

- Files are read line by line. Malformed lines, events of unknown type and repeated
  `(sessionId, seq)` pairs are skipped and counted (reported on stderr).
- A participant is `(studyId, participantId)`. All their sessions (e.g. after a reload) are
  combined; `n_sessions` says how many there were and `multiple_sessions` is flagged.
- The phase of an event is the last `phase_enter` before it in its session.

## Variables

Columns that do not apply to a mode are empty (NaN): liking in Mode C; engagement, breadth,
depth, preference and customization in Mode A.

| Column                                                                                                      | Definition                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `study_id`, `participant_id`, `mode`, `n_sessions`, `first_wall`, `app_version`, `manifest_version`, `seed` | Identification, from the envelope and the first `session_start`                                                                                                                                                                             |
| **Liking (A, B)**                                                                                           |                                                                                                                                                                                                                                             |
| `n_ratings`                                                                                                 | Artworks rated (the last rating per artwork counts, across sessions)                                                                                                                                                                        |
| `mean_liking`                                                                                               | Mean rating over all rated artworks (primary, as in the published study)                                                                                                                                                                    |
| `mean_liking_<style>`                                                                                       | Mean rating of the artworks of that style                                                                                                                                                                                                   |
| `mean_liking_high_complexity` / `_low_complexity`                                                           | Mean rating of artworks with manifest `complexity` above / below the split (default: median of the manifest's 24 values; values equal to the split are in neither). Empty when the manifest has no complexity (placeholders). **TO VERIFY** |
| **Engagement (B, C)**                                                                                       |                                                                                                                                                                                                                                             |
| `n_voluntary_events`                                                                                        | Count of voluntary events in all phases (see below)                                                                                                                                                                                         |
| `n_voluntary_events_museum`                                                                                 | The same, museum phase only (comparable between B and C)                                                                                                                                                                                    |
| `active_ms_total`                                                                                           | Active ms over the whole session (= `active_ms`, kept under both names as in the PRD)                                                                                                                                                       |
| `active_ms_museum_phase`                                                                                    | Active ms while the museum phase was current, rebuilt from `idle_start` / `idle_end`; includes later visits ("Keep decorating")                                                                                                             |
| **Encountered (B, C)**                                                                                      |                                                                                                                                                                                                                                             |
| `archive_opened`                                                                                            | 1 if the archive was opened at least once. On desktop the 6 × 4 grid shows all 24 thumbnails without scrolling, so opening it encounters every artwork                                                                                      |
| `n_thumbs_seen`                                                                                             | Distinct artworks whose thumbnail was ≥ 50% in view (`thumb_visible`, logged once per artwork and session). A check on `archive_opened`, not a behavior                                                                                     |
| **Breadth (B, C)** — voluntary inspect views only (rating screens excluded)                                 |                                                                                                                                                                                                                                             |
| `n_unique_opened`                                                                                           | Distinct artworks opened in the inspect view (0–24)                                                                                                                                                                                         |
| `n_styles_opened`                                                                                           | Distinct styles among them (0–4)                                                                                                                                                                                                            |
| `style_entropy_opened`                                                                                      | Shannon entropy (bits, 0–2) of the styles of the distinct opened artworks                                                                                                                                                                   |
| **Depth (B, C)**                                                                                            |                                                                                                                                                                                                                                             |
| `mean_active_view_ms`                                                                                       | Per opened artwork, the sum of `activeMs` over all its views; then the mean over artworks                                                                                                                                                   |
| `revisit_rate`                                                                                              | Share of opened artworks that were opened two or more times                                                                                                                                                                                 |
| `zoom_rate`                                                                                                 | Share of opened artworks zoomed beyond 1× in at least one view (`maxZoom`)                                                                                                                                                                  |
| `mean_max_zoom`                                                                                             | Mean over opened artworks of the highest zoom reached                                                                                                                                                                                       |
| **Preference (B, C)** — final state, from the last `museum_open`                                            |                                                                                                                                                                                                                                             |
| `share_<style>_displayed`                                                                                   | Share of the displayed works (incl. auto-filled ones) in that style                                                                                                                                                                         |
| `share_<style>_favorited`                                                                                   | Share of favorites in that style; empty with no favorites                                                                                                                                                                                   |
| `mean_complexity_displayed` / `_favorited`                                                                  | Mean manifest complexity                                                                                                                                                                                                                    |
| `n_favorites`                                                                                               | Favorites at opening                                                                                                                                                                                                                        |
| **Customization (B, C, exploratory)**                                                                       |                                                                                                                                                                                                                                             |
| `n_customize_events`                                                                                        | `customize` events                                                                                                                                                                                                                          |
| `n_distinct_settings_tried`                                                                                 | Distinct `(target, value)` pairs chosen (per-slot frames count by value)                                                                                                                                                                    |
| `n_rearrangements`                                                                                          | `slot_swap` + `slot_remove` + manual `slot_place` that replaced an artwork                                                                                                                                                                  |
| `used_autofill`                                                                                             | 1 if "Fill for me" was pressed                                                                                                                                                                                                              |
| `autofill_on_open`                                                                                          | 1 if empty slots were filled automatically on opening                                                                                                                                                                                       |
| **Process (all)**                                                                                           |                                                                                                                                                                                                                                             |
| `total_ms`                                                                                                  | Sum over sessions of `session_end.totalMs` (or the last event time without one)                                                                                                                                                             |
| `active_ms`                                                                                                 | Sum over sessions of `session_end.activeMs` (or rebuilt from idle events)                                                                                                                                                                   |
| `n_idle_periods`                                                                                            | `idle_start` events: every transition to inactive (no input for the idle threshold, tab hidden or window unfocused)                                                                                                                         |
| `device_pointer_type`                                                                                       | `device_info.pointerType` (several joined by `\|`)                                                                                                                                                                                          |
| `quality_flags`                                                                                             | `;`-separated, see below; empty when clean                                                                                                                                                                                                  |

### Voluntary events

Counted: `archive_toggle`, `artwork_open` (not on rating screens), `zoom`, `pan` (also on rating
screens: rating does not require them), `favorite_toggle`, manual `slot_place`, `slot_swap`,
`slot_remove`, `autofill` from the button, `customize`, a cancelled `open_confirm`,
`walkthrough_skip`, `save_image`, `revisit_customize`.

Not counted: consent, the 24 rating screens (`rating_shown`, `rating_given` and their
`artwork_open`/`artwork_close`), opening the museum (`open_confirm` confirmed, `museum_open`),
automatic fills and placements, `artwork_close` (the end of an open, not a new action),
`thumb_visible` (something the player saw, not an action), activity, phase and lifecycle events.

### Durations and idle time

All durations use active time. Per view, `artwork_close.activeMs` is measured in the browser.
Phase durations are rebuilt from `idle_start` / `idle_end`: inactive from an `idle_start` to the
next `idle_end` (or the end of the session). The tests check that this rebuilt total matches the
browser's `session_end.activeMs` on the sample data.

## Quality flags

| Flag                        | Meaning                                                                                                                  |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `short_session`             | `total_ms` < 60 s                                                                                                        |
| `mostly_idle`               | More than 50% of `total_ms` inactive                                                                                     |
| `missing_session_end`       | A session has no `session_end` (closed before the end and the beacon was lost)                                           |
| `seq_gap`                   | A session's `seq` is not 0, 1, 2, … without gaps (lost events)                                                           |
| `multiple_sessions`         | More than one session for the participant (e.g. a reload)                                                                |
| `no_museum_open`            | Mode B/C participant who never opened the museum                                                                         |
| `incomplete_ratings`        | Mode A/B participant with fewer ratings than artworks                                                                    |
| `manifest_version_mismatch` | The logged manifest version differs from `--manifest`                                                                    |
| `archive_not_all_seen`      | Mode B/C: the archive was opened, but fewer thumbnails were in view than artworks (e.g. a phone, or a very small window) |
| `low_fps`                   | Any location: the median frame rate was below 30 in more than 20% of the 10 s samples (the game ran badly; see below)    |

Flags are for **review**, not exclusion: they mark rows to look at, and every row keeps all its
measures. Exclusion rules are the research team's decision.

## Covariates (every location)

Not measured behaviors: conditions of the session that can change how someone plays. Every table
has them. Sessions logged before these events
existed have them empty (missing, not zero).

| Column              | Definition                                                                                                                                            |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sound_on_start`    | 1 if the main sound channel was on at `session_start` (`sound.all` in the festival, the workshop and the kite, `sound.effects` in the museum), else 0 |
| `sound_toggles_n`   | Number of `sound_toggle` events (any channel)                                                                                                         |
| `sound_off_share`   | Share of active time with the main channel off                                                                                                        |
| `ambience_on_share` | Museum only: share of active time with the ambient room tone on (off by default)                                                                      |
| `perf_samples_n`    | Number of `perf_sample` events (one per 10 s of active play; none where the browser gives no animation frames)                                        |
| `fps_median`        | Median of the samples' `medianFps`                                                                                                                    |
| `low_fps_share`     | Share of samples with `medianFps` < 30 (`LOW_FPS`); above 20% (`LOW_FPS_MAX_SHARE`) the row is flagged `low_fps`                                      |

A game that stutters changes behavior (fewer activities, slower choices), which can look like a
personality difference: check `low_fps` rows before interpreting them, and consider the sound
columns as a mood covariate.

## Little Workshop (`--module workshop`)

One row per participant from the `snapshot` events with `trigger: "leave"` (workshop PRD §8,
§12). Per station `n` (1–3), columns end in `_s<n>` and are empty when the station has no leave
snapshot. Each variable also has a `_mean` column: the plain mean over the stations that have one
(empty if none):

| Column                      | Definition                                                                       |
| --------------------------- | -------------------------------------------------------------------------------- |
| `tool_return_rate_s<n>`     | Required tools on any hook ÷ tools required (4)                                  |
| `home_hook_rate_s<n>`       | Required tools on their own hook ÷ 4 (secondary)                                 |
| `extra_tools_out_s<n>`      | Tools the project does not need that are off their hook (not the sanding block)  |
| `tins_closed_rate_s<n>`     | Closed tins ÷ 2                                                                  |
| `scrap_clearance_s<n>`      | 1 − saw scraps not in the bin ÷ saw scraps spawned (6; empty if none spawned)    |
| `clutter_items_s<n>`        | Tools off a hook (not the sanding block) + open tins + saw scraps not in the bin |
| `ms_after_test_s<n>`        | Time from pressing Test to leaving the station (session time)                    |
| `active_ms_after_test_s<n>` | The same, minus idle time                                                        |

Sanding is kept out of these Orderliness measures: its scraps and the sanding block are reported
apart, in the sanding columns below.

Dutifulness (commitments module, PRD §7.1). Accepting (helpfulness, Agreeableness-related) and
fulfilling are kept apart. With no `commitment_offer` at all (module off, or the session ended
first) every column is empty: an opportunity never encountered is missing, not "no" (GDD §6.8).

| Column                 | Definition                                                         |
| ---------------------- | ------------------------------------------------------------------ |
| `n_offered`            | Requests shown (0–3)                                               |
| `n_accepted`           | Requests answered "Sure"                                           |
| `accept_rate`          | Accepted ÷ answered                                                |
| `n_started`            | Accepted items with at least one step made                         |
| `n_fulfilled`          | Accepted items made (both steps)                                   |
| `fulfil_rate_accepted` | Made ÷ accepted (primary; empty if none accepted)                  |
| `fulfil_latency_ms`    | Mean time from "Sure" to the item being made (session time)        |
| `response_ms`          | Mean time a request stayed open before it was answered             |
| `accepted_<id>`        | 1 / 0 per request (`top`, `whistle`, `yoyo`); empty if not offered |
| `fulfilled_<id>`       | 1 / 0 per request; empty unless it was accepted                    |

`answer_order_accept_first` (covariate): 1 if "Sure" was shown first for this participant, 0 if
"Sorry, not this time" was (counterbalanced per participant, logged in `commitment_offer`).

Orderliness process and covariates (PRD §12), per station `_s<n>` and `_mean`:

| Column                               | Definition                                                                                                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tidy_before_test_s<n>`              | Share of the station's tidying made before Test (a tool on a hook, a tin closed, each scrap into the bin; sanding left out); empty if no tidying or no Test |
| `build_active_ms_s<n>`               | Active time from arriving at the station to pressing Test (includes any module time in between); `build_active_ms_total`                                    |
| `build_active_ms_excl_trainset_s<n>` | The same minus the active time at the train set within it (equal where there was no visit); `_mean`, `_total`                                               |
| `paint_variety`                      | Distinct colors on the three toys as finally painted (Openness-related covariate)                                                                           |
| `paint_changes`                      | Color choices beyond the first for a part                                                                                                                   |

Achievement-Striving (sanding module, PRD §7.2), per station and mean over the stations where the
sanding cue was shown (empty elsewhere):

| Column                          | Definition                                                                            |
| ------------------------------- | ------------------------------------------------------------------------------------- |
| `sanding_strokes_s<n>`          | Strokes on the finished toy                                                           |
| `sanding_any_s<n>`              | 1 if any stroke                                                                       |
| `sanding_active_ms_s<n>`        | Active time holding the sanding block in bouts that sanded; `sanding_active_ms_total` |
| `sanding_scraps_s<n>`           | Scraps that sanding added (not in `scrap_clearance`)                                  |
| `sanding_scraps_remaining_s<n>` | Sanding scraps not in the bin when leaving (leave snapshot)                           |
| `sanding_block_out_s<n>`        | 1 if the sanding block was off its hook when leaving (leave snapshot)                 |

Self-Discipline (train set module, PRD §7.4). The window starts at `trainset_arrive` (station 2,
right after the wheels step) and lasts `disciplineWindowMs` from the session's config. Empty when
the train set never arrived:

| Column                        | Definition                                                                                                 |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `trainset_active_ms_window`   | Active time at the train set within the window (`trainset_ms_window`: wall-clock)                          |
| `trainset_entered_in_window`  | 1 if the player went to it within the window                                                               |
| `ms_to_first_trainset`        | From the arrival to the first visit                                                                        |
| `ms_to_return_to_build`       | From the arrival to the first building action at station 2 away from the train set                         |
| `project_completed_in_window` | 1 if the locomotive's last step was done within the window                                                 |
| `trainset_window_truncated`   | 1 if the session ended before the window did                                                               |
| `trainset_active_ms_total` …  | Whole session: `trainset_ms_total`, `trainset_visits`, `trainset_actions`, `trainset_active_ms_s2` / `_s3` |

Cautiousness (planning aids module, PRD §7.3, exploratory). Empty unless the module was on and
station 3 was entered. The dull aid and the interesting one are kept apart:

| Column                       | Definition                                                                           |
| ---------------------------- | ------------------------------------------------------------------------------------ |
| `checklist_opened`, `_opens` | 1 if opened; number of opens (same for `blueprint_*`)                                |
| `checklist_active_ms`, `_ms` | Time open, active / wall-clock (same for `blueprint_*`)                              |
| `aid_opened_before_building` | 1 if an aid was opened before the first step at station 3                            |
| `fetched_ridge_before_walls` | 1 if the ridge piece was taken before the walls step was done, 0 if after (or never) |
| `ms_to_ridge_fetch`          | From arriving at station 3 to taking the ridge piece                                 |

Plus `n_stations_left` (stations with a leave snapshot, so a `_mean` over fewer than 3 stations
can be spotted), `festival_reached` (1 if `festival_start` was logged), `total_ms`, `active_ms`,
`n_idle_periods` (watching the test, the walks, the festival and the running train set counts as
active), `device_pointer_type`, and the review flags `short_session` (here: under 2 minutes, the
research team's setting; PRD §12 still says 3), `mostly_idle`, `missing_session_end`, `seq_gap`, `multiple_sessions` and
`missing_snapshots` (a station was entered but has no leave snapshot, or the festival started
without station 3's `end` snapshot). The `_mean` columns are unweighted and nothing is combined
across variables: any weighting or composite is left to the analysis plan.

## Lantern Night (`--module festival`)

One row per participant: Lantern Night is one session (festival PRD §13 with
`docs/lantern-night-redesign.md` §9; old two-day logs are read the same way, both days together).
Candidate variables only, never combined into one score. A rate whose opportunity never came is
empty, not 0.

Phase A, making the lantern (Extraversion):

| Column                                                  | Definition                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `activity_starts`                                       | Spot choices at an attraction (not moves to the free spot)                                                                                                                                                                                                                                                                                         |
| `company_seeking`                                       | Starts at the companion or group spot ÷ starts                                                                                                                                                                                                                                                                                                     |
| `group_preference`                                      | Starts at the group spot ÷ starts (a group spot is always available)                                                                                                                                                                                                                                                                               |
| `starts_with_companions`                                | Starts with a villager companion at any spot                                                                                                                                                                                                                                                                                                       |
| `n_moves_to_free_spot`                                  | Moves to the free spot mid-activity                                                                                                                                                                                                                                                                                                                |
| `contact_initiation`                                    | Villagers invited ÷ `contact_initiation` opportunities encountered (`n_contact_opportunities`)                                                                                                                                                                                                                                                     |
| `invitation_acceptance`                                 | "Sure" ÷ invitations answered (`n_invitations`); `invitation_latency_ms` is the mean answer time                                                                                                                                                                                                                                                   |
| `speaking_up`                                           | Suggestions ÷ group decisions (`n_group_decisions`; experimental)                                                                                                                                                                                                                                                                                  |
| `group_follow_rate`                                     | `group_follow` true ÷ group decisions (exploratory)                                                                                                                                                                                                                                                                                                |
| `float_test_group`                                      | 1 if the lantern was tested with everyone at the square, 0 alone (replaces v1's gathering); `float_test_latency_ms`, `float_test_button_order`                                                                                                                                                                                                     |
| `finale_flotilla`                                       | 1 for "Sail in the middle of the flotilla", 0 for "Watch from the quiet bank" (v1's "crowd" counts as 1); `finale_latency_ms`, `finale_button_order`                                                                                                                                                                                               |
| `quiet_source_share`                                    | New pieces from quiet spots ÷ new pieces from sources the player chose (a stall reached by following a group decision is not chosen); reverse-keyed Gregariousness candidate                                                                                                                                                                       |
| `time_near_others`                                      | Share of position samples (map only, every second of active time) with ≥ 1 villager within `proximityRadius`                                                                                                                                                                                                                                       |
| `active_ms_social`, `active_ms_solo`, `active_ms_quiet` | Active time in attraction runs at the companion or group spot, at the free spot (split where the player moved), and in quiet scenes; finished or left early (`activity_leave`)                                                                                                                                                                     |
| `time_share_*`                                          | The same as shares of their sum                                                                                                                                                                                                                                                                                                                    |
| `alr_social_solo`, `alr_quiet_solo`                     | ln((social + 1 s) / (solo + 1 s)) and ln((quiet + 1 s) / (solo + 1 s)); the 1 s zero replacement is TO VERIFY                                                                                                                                                                                                                                      |
| Covariates                                              | `pieces_made`, `pieces_from_group_destination`, `stalls_visited`, `lantern_auto_completed`, `decision<k>_both_useful` (pace and goal focus: **not** Extraversion indicators); `button_order`, `spot_order`, `moments_encountered`, `moment_deferred_ms_mean`/`_max`, `customize_ms`, `quiet_completed`, `activities_completed`, `making_active_ms` |

Phases B and C, the treasurer and lighting the canal (Agreeableness, unchanged):

| Column                                              | Definition                                                                                                                             |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `svo_angle`                                         | atan2(mean other − 50, mean self − 50) in degrees over the six primary items (Murphy et al., 2011); empty unless all six were answered |
| `svo_category`                                      | > 57.15 altruistic, > 22.45 prosocial, > −12.04 individualistic, else competitive (TO VERIFY)                                          |
| `svo_mean_self`, `svo_mean_other`                   | Mean tokens chosen for the player and for the other participant                                                                        |
| `svo_item<k>_option`                                | The option chosen for item k, 0–8 in the published left-to-right order (whatever the direction shown)                                  |
| `svo_order`, `svo_reversed`                         | Covariates: items in the order shown, and the items shown right to left                                                                |
| `svo_latency_ms_mean`, `svo_changes`                | Mean time to dispatch; selection changes before dispatching                                                                            |
| `svo_paid_item`, `svo_paid_self`, `svo_paid_other`  | The seeded paid item and its chosen payoffs                                                                                            |
| `bonus_self_tokens`, `bonus_other_tokens`           | From the bonus summary                                                                                                                 |
| `deliveries_n`, `delivery_other_share`              | Crates delivered (sunset deliveries included); share for another participant (Altruism)                                                |
| `delivery_self_tokens`, `delivery_other_tokens`     | Tokens delivered to each side                                                                                                          |
| `delivery_choices_n`, `delivery_rests_n`            | Menu choices made; of which "Rest by the water"                                                                                        |
| `deliveries_auto`                                   | Crates delivered at sunset while still aboard                                                                                          |
| `delivery_latency_ms_mean`, `delivery_trip_ms_mean` | Mean time to choose; mean trip from loading to unloading (sunset deliveries excluded)                                                  |
| `canal_lit_n`, `docks_lit_n`                        | Boxes of canal lights delivered (`canal_lit`), and the different docks lit (covariates; lighting is the same for self and other)       |
| `delivery_active_ms`                                | Active time in phase C (covariate)                                                                                                     |

Festival quality flags (for review): `short_session` (a session < 60 s), `mostly_idle` (> 50%
idle), `missing_session_end`, `seq_gap`, `multiple_sessions`, `making_short` (phase A < 7.5 min
active), `moments_missing` (fewer than 6 of the 7 scheduled moments encountered: 3 invitations, 3
decisions, the float test), `delivery_short` (phase C < 4 min active), `svo_incomplete` (fewer than
six SVO answers), `time_scaled` (the phase clocks were sped up, development only; phase lengths are
then counted in the player's own time), `moment_late` (a scheduled moment waited more than 21 s:
longer than the 20 s a moment may wait for a pause between activity steps, so another dialog held
it), `low_fps`.

Delivery choices (`--module festival --choices choices.csv`): one row per menu choice, for a
multilevel choice model (PRD §13): `menu_id`, `choice` (a crate id or `rest`), `chosen_position`,
`latency_ms`, the chosen crate's `beneficiary`, `distance` and `tokens`, and for every crate on the
menu `<near|canal|far>_beneficiary`, `_tokens` and `_position` (0 = left).

### Lantern Night payouts

```bash
python3 analysis/festival_payouts.py server/data/<study>/*.ndjson --seed 2027 --rate 0.01 -o payouts.csv
```

The allocation ledger comes from the logs (festival PRD §10): each participant's paid manifest
(`svo_paid_item`) and the crates delivered (`delivery_complete`). Recipients are drawn per study by
a seeded derangement (one cycle: never self, everybody receives from exactly one allocator); record
the seed with the payout. Columns: own tokens (paid manifest and crates for "you"), tokens given,
`recipient_id`, `received_from`, `received_tokens`, `total_tokens`, `bonus` (tokens × rate, to the
cent, only with `--rate`) and `flags` (`later_session_ignored:<id>`, `no_paid_item`,
`session_incomplete` (no bonus summary), `no_other_participant`). Only a participant's first Lantern
Night session counts (of old two-day logs, the first day 2 session).

## Wind Traveller (`--module kite`)

```bash
python3 analysis/compute_metrics.py server/data/<study>/*.ndjson --module kite -o kite.csv \
  --events kite_events.csv --consent-compare kite_consent.csv
```

Wind traveller PRD §8 and §14. Candidate variables only, never combined into one score, and every
comparison is **within person** (SU vs NU events of the same player). The per-event table is the
analysis table; the participant table is for quick inspection.

### Time base

Windows are measured on the landscape clock: active time (idle excluded) minus the pause menu and
version B check-ins, which stop the clock (`*_ms` columns). A window that never ended (the player
stopped, or the page closed) is empty, as is every variable of a window the event does not have
(an unannounced interruption has no cue window; NU and calm SU events no interruption). Counts in
a window that exists are numbers, 0 included. Sessions sped up with `?speed=` (development only,
`time_scaled`) report real milliseconds, so their window lengths and rates are not comparable.

### Per-event rows (`--events`)

One row per participant × session × scheduled event: the 10 windows of PRD §6 (the 12 events of
§6.1 counted with the 2 announced interruptions inside their SU windows, approved after K6).

| Column                                                                                        | Definition                                                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `event_id`, `position`, `landscape`, `landscape_position`                                     | Sequence file id; order in the session (1–10); landscape and order within it                                                                                                                                                                                                                                                                |
| `type`, `outcome`                                                                             | `NU`, `SU` or `BI`; `pleasant`, `none` (NU), `calm`, `interruption` (SU), `interruption` (BI)                                                                                                                                                                                                                                               |
| `interruption`, `announced`                                                                   | 1 if the event holds an interruption; 1 if it followed an SU cue, 0 if unannounced (empty without one)                                                                                                                                                                                                                                      |
| `delay_ms`, `completed`                                                                       | Wait for a move between viewpoints (max 10 s); 1 if the recovery window ended                                                                                                                                                                                                                                                               |
| `target`, `target_photographed`                                                               | The wonder the event is about (photo journey §5.1; from the cue, or a BI's interruption) and whether it was in the album when the event began (1/0)                                                                                                                                                                                         |
| `baseline_ms`, `cue_ms`, `interruption_ms`, `recovery_ms`                                     | Window lengths on the landscape clock (30, 20, 8, 45 s by default)                                                                                                                                                                                                                                                                          |
| `checks_<window>`                                                                             | Weather-card opens in the window (**checking under SU vs NU**: `checks_cue`; **continued checking**: `checks_recovery`)                                                                                                                                                                                                                     |
| `card_open_ms_<window>`                                                                       | Time the card was open inside the window                                                                                                                                                                                                                                                                                                    |
| `targets_<window>`, `target_rate_<window>`                                                    | Kite targets (sky clicks that set a glide) in the baseline, cue and recovery windows; per minute of the window (empty without it)                                                                                                                                                                                                           |
| `pace_change`                                                                                 | **Recovery of pace:** `target_rate_recovery` − `target_rate_baseline`                                                                                                                                                                                                                                                                       |
| `viewpoint_moves_baseline`, `viewpoint_moves_recovery`                                        | Moves between viewpoints in the window                                                                                                                                                                                                                                                                                                      |
| `cue_longest_no_target_ms`                                                                    | **Flight interruption:** the longest stretch of the cue window without a new target                                                                                                                                                                                                                                                         |
| `flight_rate_change`                                                                          | **Flight interruption, rate:** `target_rate_cue` − `target_rate_baseline`, the player's own baseline for the same event (empty for BI)                                                                                                                                                                                                      |
| `int_inputs`, `int_input_rate`                                                                | **Inputs during interruption:** sky clicks while the kite hung (`interruption_input`); per second of interruption (experimental)                                                                                                                                                                                                            |
| `int_switches`                                                                                | **Switching away:** viewpoint moves, weather-card opens and album opens (journal opens in pre-photo-journey logs) during the interruption (experimental)                                                                                                                                                                                    |
| `recovery_latency_ms`                                                                         | **Recovery latency:** from the interruption's end to the next target in the same landscape (empty if none)                                                                                                                                                                                                                                  |
| `protective_snap`, `protective_snap_latency_ms`                                               | **Protective snapping** (photo journey §7): NU/SU events whose target was not yet in the album: 1 if the player photographed it inside the cue window, else 0; the landscape-clock ms from the cue to that photo. Empty when the target was already in the album or there is no cue                                                         |
| `after_cue_snap`, `after_cue_snap_latency_ms`                                                 | **Exploratory** (decided at the playtest): for a target still missing when the cue window ended (`protective_snap` 0), 1 if it was photographed after the cue and before the event's recovery window ended, else 0; ms from the cue's end to that photo. Empty otherwise. Never part of `protective_snap`, which counts the cue window only |
| `album_opens_recovery`, `target_retakes_recovery`                                             | **Re-checking** (photo journey §7): album opens, and retakes of the event's target, in the recovery window                                                                                                                                                                                                                                  |
| `int_snap_attempts`, `int_covered_snaps`                                                      | **Snap attempts during an interruption** (photo journey §7): every Snap press in the interruption window; those on the misted target (`covered`)                                                                                                                                                                                            |
| `cursor_moves_<w>`, `cursor_dist_<w>`, `cursor_speed_<w>`, `cursor_eff_<w>`, `cursor_hes_<w>` | **Cursor dynamics, exploratory** (thresholds TO VERIFY) in the matched windows `baseline` and `recovery`; see below                                                                                                                                                                                                                         |
| `worry`, `irritation`, `checkin_skipped`, `checkin_latency_ms`                                | Version B: the check-in after the event's recovery (1 "not at all" … 5 "very"; empty when skipped and in version A)                                                                                                                                                                                                                         |

**Cursor dynamics (exploratory).** Every cursor variable (`cursor_*` in the per-event rows, the
participant means and the recovery − baseline contrasts in the models) is **exploratory**: the
movement definition and the stillness threshold (0.002 of the picture) are TO VERIFY
(`OPEN_QUESTIONS.md`), and no cursor variable is a candidate indicator until they are settled.
Only _target-choice movements_ are used (PRD §9): from the end of one glide
(`kite_target` time + `glideMs`) to the next click in the sky, counted in the window where the
click falls; movements that cross a landscape change or a pause, start before the glide ended, or
hold a Snap press (`photo_snap`, `movementType: "snap"`; photo journey §3) are left out, as are movements with fewer than two samples inside the picture. Per movement:
`dist` path length (shares of the picture, x and y each 0..1), `speed` path length per second,
`eff` straight distance ÷ path length, `hes` share of the movement's time with steps shorter than
0.002 of the picture (standing still). The window's columns are means over its movements;
`cursor_moves_<w>` counts them. **Participants who declined the optional cursor box have every
cursor column empty, never 0**, and the flag `cursor_declined`; a participant who consented but
played with the keyboard has `cursor_moves_<w>` = 0 and the features empty.

### Participant table

| Column                                                                                                    | Definition                                                                                                                                                                                                                                                                                                                             |
| --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`, `sequence`, `seed`, `time_scale`                                                               | As played (`session_start`): A/B, S1/S2 (R1/R2 at retest)                                                                                                                                                                                                                                                                              |
| `cursor_consent`                                                                                          | 1 opted in, 0 declined (the grouping of `--consent-compare`)                                                                                                                                                                                                                                                                           |
| `device_pointer_type`, `pointer_hint_type`, `wheel_delta_mode`, `pinch_seen`                              | Pointer covariates (PRD §9): device pointer type; pointer types seen; wheel `deltaMode` values; a pinch seen (trackpad heuristic)                                                                                                                                                                                                      |
| `kite_shape`, `kite_colors`, `kite_tail`, `kite_pattern`, `design_active_ms`                              | The kite (covariates, never scored); design time                                                                                                                                                                                                                                                                                       |
| `total_ms`, `active_ms`, `idle_share`, `n_idle_periods`                                                   | Session time                                                                                                                                                                                                                                                                                                                           |
| `pauses_n`, `paused_ms`, `stopped`                                                                        | Pause menu use and Stop; logged, **never a personality signal on their own** (PRD §12.6)                                                                                                                                                                                                                                               |
| `windows_completed`, `events_completed`                                                                   | Of 10 windows; of the PRD's 12 events (windows + announced interruptions)                                                                                                                                                                                                                                                              |
| `kite_target_n`, `weather_card_open_n`, `viewpoint_move_n`, `photo_snap_n`, `album_open_n`                | Totals (descriptive); `photo_snap_n` counts every Snap press                                                                                                                                                                                                                                                                           |
| `photos_n`, `snaps_empty_n`, `retakes_n`, `wonders_done`, `bonus_done`, `album_open_ms`, `postcard_shown` | The album (covariates, never outcomes on their own): photos taken, presses that took nothing, retakes, distinct wonders (of 6) and bonus subjects photographed, time the album was open during the trip, 1 if the postcard was reached                                                                                                 |
| `overtime_ms`, `overtime_landscapes_n`, `wonders_missing_at_time_up`                                      | Overtime (photo journey §6): active ms after the landscapes' time was up until both wonders were in (`landscape_overtime`), landscapes that needed overtime, wonders missing when the time was up; **a covariate**, never scored                                                                                                       |
| `<nu\|su\|bi>_events_n`, `<type>_<variable>_mean`                                                         | Means over completed events of each type, for `checks_baseline`, `checks_cue`, `checks_recovery`, `card_open_ms_cue`, `cue_longest_no_target_ms`, `flight_rate_change`, `target_rate_recovery`, `pace_change`, `viewpoint_moves_recovery`, `protective_snap`, `album_opens_recovery`, `target_retakes_recovery`, `worry`, `irritation` |
| `su_minus_nu_<variable>`                                                                                  | SU mean − NU mean for `checks_cue`, `checks_recovery`, `cue_longest_no_target_ms`, `flight_rate_change`, `protective_snap`, `album_opens_recovery`, `target_retakes_recovery`, `worry`, `irritation` (inspection only; the models use the event rows)                                                                                  |
| `int_<all\|announced\|unannounced>_<variable>_mean`                                                       | Interruption means: `inputs`, `input_rate`, `switches`, `recovery_latency_ms`, `snap_attempts`, `covered_snaps`                                                                                                                                                                                                                        |
| `cursor_<feature>_<baseline\|recovery>_mean`                                                              | Means over events (empty for decliners); **exploratory**, thresholds TO VERIFY                                                                                                                                                                                                                                                         |
| `checkin_<start\|end>_<worry\|irritation>`, `checkins_shown`, `checkins_skipped`                          | Version B (empty in version A)                                                                                                                                                                                                                                                                                                         |
| Covariates                                                                                                | `sound_on_start`, `sound_toggles_n`, `sound_off_share`, `perf_samples_n`, `fps_median`, `low_fps_share` (above)                                                                                                                                                                                                                        |

Quality flags (for review): `short_session` (< 60 s), `mostly_idle` (**more than 30%** inactive,
PRD §14), `missing_session_end`, `seq_gap`, `multiple_sessions`, `events_incomplete` (fewer than
10 of the 12 PRD events completed), `cursor_declined` (cursor columns empty, not zero),
`checkin_skipped` (version B: at least one check-in skipped), `stopped` (Stop in the pause menu: a
normal end with full payment), `time_scaled` (development only), `low_fps`.

### Cursor opt-in vs declined (`--consent-compare`)

Whether those who tick the optional cursor box differ from those who do not (decided after K6).
One row per variable of the participant table (identifiers, the cursor columns and the grouping
left out): `n_opted_in`, `n_declined`, mean and SD per group, `difference` (opted in − declined)
and `std_difference` (difference ÷ pooled SD). Text columns (version, sequence, kite shape, …)
give one row per value with the share of each group (`level`); quality flags one row each.
Descriptive only: if the groups differ, model the cursor variables with the consent group in mind
(cursor results generalize only to those who opt in), and test differences in the model scripts.

### Model specification (PRD §14; run in R or Python)

On the per-event rows of completed events, version A (version B only for the comparisons below).
For each candidate variable _y_ (`checks_cue`, `checks_recovery`, `cue_longest_no_target_ms`,
`flight_rate_change`, `pace_change`; photo journey: `protective_snap` (events whose target was
missing), `album_opens_recovery`, `target_retakes_recovery`; for interruptions `int_inputs`,
`int_switches`, `recovery_latency_ms`, `int_snap_attempts`; **exploratory:** cursor features recovery − baseline,
`after_cue_snap`):

```
y_ij = β0 + β1·SU_ij + β2·position_ij + β3·landscape_ij + γ·covariates_j
       + u0_j + u1_j·SU_ij + e_ij
```

- _i_ event, _j_ participant; `SU_ij` = 1 for SU, 0 for NU (an effect-coded −½/+½ contrast works
  too); NU and SU only for the checking and flight variables. Interruptions: `announced` as the
  contrast instead of SU (announced vs unannounced), over the 4 interruption rows.
- Random intercept _u0_j_ and **random slope _u1_j_ for the SU contrast**; the person-level slopes
  (β1 + u1_j, as BLUPs or from a Bayesian model) are the candidate Neuroticism indicators,
  correlated with the questionnaire scores in the validation analysis. Never a combined score.
- Covariates _j_: `sequence`, `design_active_ms`, `device_pointer_type` / `wheel_delta_mode`,
  `sound_off_share`, `low_fps`, and the album (photo journey §7): `overtime_ms`, `photos_n`,
  `retakes_n`; per event: `landscape`, `position` (fatigue and learning), `target_photographed`.
  `protective_snap` is modelled only on events whose target was missing (binomial GLMM); it counts
  the cue window only (decided at the playtest). `after_cue_snap` is exploratory, on the events with
  `protective_snap` 0.
- Counts (`checks_*`, `int_inputs`): Poisson or negative binomial GLMM with log(window ms) as an
  offset; times (`cue_longest_no_target_ms`, `recovery_latency_ms`): log-normal or gamma.
- Example (R, lme4): `glmer(checks_cue ~ SU + position + landscape + sequence + (1 + SU | participant_id) + offset(log(cue_ms)), family = poisson, data = nu_su)`.
- **Version comparison:** the same models on A and B rows together with `version` and
  `version × SU` (do the check-ins change the behavior they measure?). In B, the association of
  each behavior with `worry` and `irritation` per event (within person: person-mean-centered
  ratings).
- Reliability: split-half by event (odd vs even positions) of the person-level slopes, and
  test–retest at the retest session (R1/R2).
- Review rows flagged `events_incomplete`, `mostly_idle`, `low_fps`, `time_scaled`, `stopped`
  before the models; the exclusion rules are the research team's decision (TO VERIFY).

## First Shift (`--module taxi`)

All five traits ([PRD](../docs/first-shift-big5-PRD.md) §5 to §9, §13). One row per participant, and with
`--choices choices.csv` one row per measured choice.

**Coding everywhere: 1 = the option coded as more of the trait, 0 = the other.** An opportunity the player
never met, or a timed question that went away unanswered, is missing, never 0. Nothing is combined into a
trait score. Which way an indicator points is a hypothesis until the validation study (TO VERIFY).

| Trait             | Facet                                          | Opportunities            | Coded 1                                                                                                                                                                   |
| ----------------- | ---------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Openness          | `artistic`                                     | cab (1), jukebox (4)     | the painted cab; the jazz, classical or folk song                                                                                                                         |
|                   | `radio_complex_share`                          | continuous               | share of music time on jazz, classical and folk                                                                                                                           |
|                   | `adventurousness`                              | routes (9), dishes (3)   | the street not driven yet; the dish not tried yet                                                                                                                         |
|                   | `intellect`                                    | newspaper (4), boxes (3) | the page about an idea; the intricate box                                                                                                                                 |
| Conscientiousness | `self_discipline`                              | logbook (4)              | "fill in the logbook now" rather than at the end of the shift                                                                                                             |
|                   | `orderliness`                                  | litter (5)               | tidied before the next pickup                                                                                                                                             |
|                   | `dutifulness`                                  | forgotten items (3)      | past the lost-and-found office before the next pickup                                                                                                                     |
|                   | `deliberation`                                 | fuel (3)                 | refueled on the drive where it was offered, before the warning light (version 2: two opportunities, fares 2 and 4)                                                        |
|                   | `traffic_rules`                                | school zones             | top speed at most 3 km/h over the sign (`school_zone_mean`). In logs of version 2 also red lights (`red_light_mean`): stopped, or green by the time the cab had rolled up |
| Extraversion      | `shared_ride`                                  | rides (3)                | the group of three                                                                                                                                                        |
|                   | `diner_seat`                                   | breaks (4)               | the counter                                                                                                                                                               |
|                   | `channel_share`                                | continuous               | share of the active time in the cab with the drivers' channel on                                                                                                          |
|                   | `channel_replies`                              | questions (up to 3)      | any reply. Met only while the channel is on, so empty for those who never turn it on                                                                                      |
|                   | `small_talk`                                   | calm solo fares (4)      | the reply that asks something back                                                                                                                                        |
|                   | `harbor`                                       | end (1)                  | joined                                                                                                                                                                    |
| Agreeableness     | `svo_angle`                                    | tip pool, six items      | SVO angle in degrees, only with all six answers. **Formula TO VERIFY** (Murphy et al.)                                                                                    |
|                   | `stranded`                                     | fares 2, 5, 8 (3)        | gave a lift (forgoes 8 tokens), also after turning back within 15 s; a person never on the screen is not met                                                              |
|                   | `short_of_money`                               | fares 4, 7, 10 (3)       | content with 17 (forgoes 3)                                                                                                                                               |
|                   | `voucher`                                      | break 2 (1)              | gave the voucher away (forgoes 10)                                                                                                                                        |
|                   | `cut_off`                                      | fares 6, 8 (2)           | waved instead of honking within 6 s; no answer is missing                                                                                                                 |
| Neuroticism       | `map_checking`                                 | messages (3 and 3)       | see below                                                                                                                                                                 |
|                   | `setback_presses_per_s`, `setback_recovery_ms` | jam and flat tire (2)    | see below                                                                                                                                                                 |
|                   | `busy_calm_*` (exploratory)                    | busy against calm fares  | see below                                                                                                                                                                 |

Every facet has `<facet>_mean`, `<facet>_n` (coded choices) and `<facet>_encountered_n` (opportunities met);
the Openness probes also have `<probe>_mean` and `<probe>_n`. The dashboard figure is logged and in the
choice rows, but not scored.

**Forgotten items.** Two GPS lines lead to the next pickup, one of them past the lost-and-found office. `line` in the
choice rows (`direct`, `via_office`, `other`) says which one the player took first; it is not a score. The code is only
whether the item came back: `line` = `direct` or `other` with code 1 is somebody who turned round for it.

### Neuroticism: three contrasts within the player

- **Checking.** For each of the six messages, the traffic map openings in the 20 s before it (baseline) and
  the 20 s after it: `map_f<fare>_<threat|hope>_before` / `_after`. `map_threat_change` and `map_hope_change` are the
  mean of after minus before, and `map_checking` = threat minus hope. Time in the pause menu is left out. The first window
  may be cut short when the ride ends before the 20 s are over (`message_resolve.early`).
- **Setbacks.** Driving keys pressed per second while the cab cannot move (`jam_`, `flat_`, and their mean
  `setback_presses_per_s`), and the time from the release to the next driving input (`setback_recovery_ms`; 0 when a key was
  already held, 10 s when none came within 10 s).
- **Busy fares (exploratory).** Driving also depends on skill, so it is used only within the player and stays out of
  the main N model (declared exception in `GUARDRAILS.md`). `busy_*` (fares 2, 4, 7, 9), `calm_*` (fares 3, 5, 6, 8, 10) and `busy_calm_*` (the difference) for
  the driving metrics below. Fare 1 is left out of both: it is where people learn to drive, and it serves as a control
  (`first_*`).

**Driving metrics**, computed in the game at 120 steps per second and logged with `fare_end`, over the ride with
the passenger on board, without the time a setback holds the cab. The thresholds come from `config.driving`; both are **TO VERIFY** after the first internal playtest
(until then `driving.confirmed` is false and `npm run check-deploy` warns).

| Metric                        | Definition                                                                                                 |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `*_wall_bounces_per_min`      | Bumps into a building, wall or kerb, at most one per second                                                |
| `*_hard_brakes_per_min`       | Slowing down faster than `hardBrakeDecel` (500 map units per s²; full brakes from cruising speed reach it) |
| `*_reversals_per_10s`         | Changes of steering direction of at least `steeringReversalDeg` (6° of heading)                            |
| `*_mean_speed`, `*_max_speed` | Map units per second (7 = 1 km/h on the speedometer)                                                       |

`path_sample` (10 per second) allows these to be recomputed with other thresholds.

### Participant table: other columns

| Column                                                                                                                         | Definition                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `route_other_n`                                                                                                                | Fares on which the player took neither offered street (no code).                                                                                                                          |
| `radio_complex_share`, `radio_rock_share`                                                                                      | Share of music time. Only active time counts, with the sound on and the radio on the air (not in the diner or a pause). Empty when no music was heard: off or muted is missing, not zero. |
| `radio_talk_share`, `radio_stations_n`, `radio_changes_n`, `radio_<station>_ms`, `radio_off_ms`                                | Side variables.                                                                                                                                                                           |
| `logbook_done_n`, `logbook_fields_n`, `logbook_ms`, `pinball_ms`                                                               | The last half minute of the breaks, summed: pages and fields finished there, time on the page and at the pinball machine.                                                                 |
| `cab_ms`, `channel_toggles_n`, `channel_questions_n`                                                                           | Behind `channel_share` and `channel_replies`; all three questions are asked whether the channel is on or not.                                                                             |
| `svo_*`, `tokens_forgone`, `tokens_total`, `tokens_with_pool`                                                                  | The tip pool, the tokens given away before it, the counter at the end of the shift, and with the player's own half of the drawn item. For money use `taxi_payouts.py`.                    |
| `start_station`, `start_station_complex`                                                                                       | The counterbalanced start: half on Pop, half on Jazz, Classical or Folk. Always a covariate of the radio share.                                                                           |
| `route_highlight_followed_share`, `jukebox_preset_followed_share`, `newspaper_first_followed_share`                            | How often the option with the head start was taken (GPS main line, queued song, page opened first); `*_open_n`: how often that was the option coded 1.                                    |
| `route_scenic_followed_share`, `route_straight_followed_share`                                                                 | How often the scenic route, and the one without a turn at the fork, was taken.                                                                                                            |
| `chosen_left_share`, `open_left_share`                                                                                         | Position effects, over all choices with a left and a right option.                                                                                                                        |
| `first_*`, `fps_median`, `low_fps_share`, `shift_sound_on_share`                                                               | Controls: driving on the first fare, frame rate, sound. Gaming hours come from the questionnaire after the game: join them by `participant_id`.                                           |
| `logbook_end_pages_n`, `logbook_end_ms`                                                                                        | Pages finished at the end of the shift (put off, not answered, or not finished in the break), and the time that took.                                                                     |
| `off_road_ms`, `off_road_ride_ms`                                                                                              | Time with the cab on the pavement, over all fares (way to the pickup and ride) and with a passenger on board. Not scored.                                                                 |
| `red_light_cars_ahead_n` (version 2)                                                                                           | Red lights with waiting cars in front of the cab: there the cab may have had no way past, so check `red_light_mean` without them.                                                         |
| `stranded_missed_n`, `stranded_turned_back_n`                                                                                  | People at the roadside who never came on the screen (not met, no code), and lifts given after driving past first.                                                                         |
| `paper_clicks_n`, `paper_<page>_clicks`, `paper_switches_n`                                                                    | Side measures of the newspaper: clicks on it and page turns (`paper_click`, `paper_switch` have the times).                                                                               |
| `fares_completed`, `fare_ms_mean`, `wall_bounces_n`, `puzzles_solved_n`, `puzzle_ms_mean`, `paper_<page>_ms`, `path_samples_n` | Covariates and checks.                                                                                                                                                                    |
| `total_ms`, `active_ms`, `idle_share`, `pauses_n`, `paused_ms`                                                                 | Session length (consent to debrief, with pauses), activity and pauses.                                                                                                                    |

Flags: `few_fares` (fewer than 8 of 10 completed), `long_session` (more than 32 minutes), `stopped` (Stop in the
pause menu), `debug` (opened with `debug=1`), `sound_low` (sound on for less than 50% of the shift: `radio_low_quality`
and `jukebox_low_quality` are 1), `routes_missing` (fewer than 8 of the 9 route choices met),
`route_untouched_missing` (after a detour, a street offered as not yet driven had been driven),
`mostly_idle` (here: more than 30%), `missing_session_end`, `seq_gap`, `multiple_sessions`,
`low_fps`, `time_scaled`.

### Delegation: Robin (`robin_*`)

[PRD v3](../docs/first-shift-v3-robin-PRD.md) §9. **A construct of its own.** No `robin_` column is part of a trait's
columns, of `--choices` or of a model in `r/first_shift_cfa.R` (tests), and nothing here is combined into a score.

| Column                                                                                                                    | Definition                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `robin_script`                                                                                                            | Version A or B of the script: a covariate.                                                                                                                                                                                                                                                                                                               |
| **Stated:** `robin_set_payments`, `_messages`, `_reports`, `_undo`, `_noanswer`, `robin_setup_ms`, `robin_payments_first` | The settings of break 2, the time taken for them, and the option at the top of the payments list (seeded).                                                                                                                                                                                                                                               |
| `robin_settings_opened`, `robin_change_<setting>`                                                                         | Break 3: opened or not, and the steps moved. Above 0: more is left to Robin (`undo`: a longer window). 0: as before.                                                                                                                                                                                                                                     |
| **Revealed:** `robin_question_n`, `robin_done_n`                                                                          | How the events came. That follows from the settings, so read every count below against these two.                                                                                                                                                                                                                                                        |
| `robin_late_ms_max`                                                                                                       | The longest that an event waited for a quiet moment. Robots from very slow to flat out stay below 10 s (one quiet period, after a detour to the lost-and-found office); more than about 20 s means that an event came on a later fare than planned, so check its workload before comparing busy and calm.                                                |
| `robin_near_message_n`                                                                                                    | A check, not a measure: Robin's moments (questions, notices, drafts, tasks by hand, the decision, the two extra tasks of fare 10) within 20 s before or after an uncertain message of dispatch's, where `map_checking` compares the openings of the map. The script keeps both windows free: 0 in every session. One slow frame (0.25 s) is allowed for. |
| `robin_near_fuel_n`                                                                                                       | A check, not a measure: Robin's moments within 10 s before or after a fuel station came into view or the tank was filled. 0 in every session.                                                                                                                                                                                                            |
| `robin_before_office_n`                                                                                                   | A check, not a measure: Robin's moments between a forgotten item and the choice of the way (direct or past the lost-and-found office), and in any case in the 10 s before that choice. 0 in every session.                                                                                                                                               |
| `robin_answer_go_n`, `_draft_n`, `_self_n`, `_none_n`, `robin_asked_again_n`, `robin_latency_ms_mean`                     | First answers to the questions, how many were asked a second time, and the time to an answer (without the unanswered).                                                                                                                                                                                                                                   |
| `robin_undo_n`, `robin_undo_rate`, `robin_undo_after_question_n`                                                          | Done notices undone, their share of all done notices, and actions undone after a "Go ahead" or an approved draft.                                                                                                                                                                                                                                        |
| `robin_draft_approve_n`, `robin_draft_reject_n`, `robin_detail_opens_n`, `robin_detail_ms`                                | Drafts, and details opened.                                                                                                                                                                                                                                                                                                                              |
| `robin_tray_opens_n`, `robin_tray_driving_n`, `robin_tray_driving_ms`                                                     | The list: opened at all, and while driving.                                                                                                                                                                                                                                                                                                              |
| `robin_mistakes_met_n`, `robin_mistakes_caught_n`, `robin_caught_garage`, `robin_caught_mia`, `…_how`                     | The two mistakes: taken back, turned down, or done right by hand.                                                                                                                                                                                                                                                                                        |
| `robin_busy_*`, `robin_calm_*`                                                                                            | **Exploratory.** The same counts by the label of the fare: 6 events each. A description only; the comparison goes by the actual traffic, below.                                                                                                                                                                                                          |
| `robin_busy_traffic_mean`, `robin_busy_passenger_n`, `robin_calm_…`                                                       | What the labels meant in this session: vehicles near the cab, and events with a passenger aboard.                                                                                                                                                                                                                                                        |
| `robin_heavy_*`, `robin_light_*`                                                                                          | **Exploratory, not a planned comparison.** The same counts by the traffic at the moment itself: heavy from 7 vehicles within 700 px (`ROBIN_HEAVY_TRAFFIC`, TO VERIFY). Busy against calm is analyzed by this, with the passenger as a covariate; the number of events differs per player (`…_events_n`).                                                |
| `robin_aboard_*`, `robin_empty_*`                                                                                         | **Exploratory.** The same counts with and without a passenger. Only the ride events of fares 5 and 8 have one, and the kinds of event differ, so this is a covariate and not a comparison.                                                                                                                                                               |
| `robin_cal_*`, `robin_truth_*`                                                                                            | The same counts for the calibration and the truth half, only with `--delegation-halves`.                                                                                                                                                                                                                                                                 |
| **Say-do gap:** `robin_gap_undo_n`, `robin_gap_reject_n`, `robin_gap_less_autonomy_n`, `robin_gap_n`                      | How often the player overrode the own settings: undone actions, rejected drafts, and settings of break 3 that leave Robin less (payments, messages, reports, no answer). Events before the setup do not count. TO VERIFY.                                                                                                                                |
| `robin_keep`, `robin_wtp_20`, `…_latency_ms`, `…_first_button`                                                            | Kept for the last fare; would keep it for 20 tokens (hypothetical); the button on the left (seeded).                                                                                                                                                                                                                                                     |
| `robin_fare10_robin_n`, `_player_n`, `_nobody_n`                                                                          | Who did the two tasks of the last fare in the end (a bill undone counts for the player, who pays it by hand).                                                                                                                                                                                                                                            |
| `robin_e01_mode`, `robin_e01_response`, `robin_e01_undone`, `robin_e01_passenger`, `robin_e01_traffic` … `robin_e12_*`    | Per event, by its number in the PRD (not the order of the script).                                                                                                                                                                                                                                                                                       |
| `tokens_paid_robin`, `tokens_paid_by_hand`                                                                                | The driver's own bills: paid by Robin (net of refunds) or by hand. Together always 36 tokens, or 34 if the garage's mistake was undone; anything else is an unfinished shift.                                                                                                                                                                            |

### Per-event rows of Robin's (`--events`)

One row per participant and scored event: `n`, `id`, `fare`, `cell`, `half`, the label `load`, and beside it the situation as it
was (`passenger`, `traffic`, `traffic_heavy`); then `own_settings`, `mode`, `first_answer`, `response`, `latency_ms`, `undone`,
`draft_rejects_n`, `detail_opens_n`, `detail_ms`, `mistake`, `caught`. For multilevel models with events nested in
participants.

**Exploratory, not a planned comparison:** busy against calm for Robin. The predictor is the actual traffic at the event
(`traffic`, or `traffic_heavy`: 7 or more vehicles within 700 px, both numbers TO VERIFY), with `passenger` as a covariate, and
`cell` as well, because the situation is not balanced over the kinds of event. Report it as exploratory.

### Per-choice rows (`--choices`)

For multilevel models with choices nested in participants: `trait`, `facet`, `probe`, `occasion` (fare or
break), `code`, `latency_ms` (for litter, items and fuel: from the offer until it was done), and the design of that
choice: `favored_open` (1 when the option coded 1 had the head start), `open_position`, `scenic_open`, `straight_open`,
`length_ratio`, `open_option` / `other_option` (which street, dish or song: item effects), `tokens_forgone`, `speed`
(approach speed at a light, top speed in a zone). `sound_on` (jukebox): the sound could be heard while choosing.
Example (R, lme4):

```
glmer(code ~ favored_open + open_position + occasion + (1 | participant_id) + (1 | open_option),
      family = binomial, data = subset(choices, probe == "dish"))
```

For routes add `scenic_open` and `straight_open`. Review flagged rows first; exclusion rules are the
research team's decision (TO VERIFY).

### Measurement models (`r/first_shift_cfa.R`)

```bash
Rscript analysis/r/first_shift_cfa.R metrics.csv choices.csv out_dir
```

Needs R with lavaan. One factor per trait (MLR, FIML, indicators standardized), written to
`first_shift_cfa_fit.csv` (fit, ω, status), `first_shift_cfa_loadings.csv`,
`first_shift_split_half.csv` and `first_shift_exploratory_driving.csv`.

| Trait | Indicators                                                                                                                                                                         |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| O     | 3 parcels: music (mean of `artistic_mean` and `radio_complex_share`), `adventurousness_mean`, `intellect_mean`. Saturated: read the loadings and ω only                            |
| C     | 4: `self_discipline_mean`, `orderliness_mean`, `dutifulness_mean`, `traffic_rules_mean`                                                                                            |
| E     | 6: `shared_ride_mean`, `diner_seat_mean`, `channel_share`, `channel_replies_mean`, `small_talk_mean`, `harbor_mean`, with a residual covariance between the two channel indicators |
| A     | 5: `svo_angle`, `stranded_mean`, `short_of_money_mean`, `voucher_mean`, `cut_off_mean`                                                                                             |
| N     | 3: `map_checking`; log(1 + `setback_presses_per_s`); log(1 + recovery in s). Saturated like O                                                                                      |

Sensitivity models: C without the traffic rules, E without small talk. Split halves: each participant's choices
of a facet, odd against even occasions, Spearman-Brown corrected. Several indicators are single yes-or-no choices
(`voucher`, `harbor`) or means of two or three; MLR treats them as continuous, which is the usual first step but not
the last word. With too few participants a model reports why it has no solution in `status`.
Robin is in none of these models, and must not be added to one: delegation is a construct of its own.
**Driving, exploratory.** The busy-calm contrast has its own model, apart from the scale: `n_driving` (mean of the standardized
`busy_calm_` differences in wall bounces, hard brakes and steering reversals) is regressed on the N factor and on two controls for
skill: the same three metrics on the tutorial fare (`first_*`) and gaming hours. Hours are asked after the game: join them
to `metrics.csv` by `participant_id` as a column `gaming_hours`; without it the model runs with the tutorial fare alone and
says so in `controls`. The row `N` is the standardized coefficient of interest.

`test_first_shift_cfa.py` checks the script against simulated participants with known loadings.
