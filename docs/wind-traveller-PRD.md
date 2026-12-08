# Wind Traveller (Kite Island) — Product Requirements Document (PRD)

**Version:** 1.0 · **Date:** 2026-12-08 · **Status:** Ready for implementation
**Audience:** Claude Code (implementing agent) and the research team
**Project:** Little Worlds (see `docs/little-worlds-master-GDD.md`). This location: **Neuroticism**
**Reuses:** `packages/schema`, `packages/measurement` (ActivityTracker with watching holds, active-time clock, opportunity tracker, seeded RNG, transport, frame-rate sampler), `packages/ui-kit`, `server/`, `analysis/`

---

## 0. Instructions for Claude Code

1. Read the master GDD (Sections 3, 5.5, 6, 7, 11) and this PRD fully.
2. Reuse the shared layer. The **cursor sampler** (Section 9) goes into `packages/measurement`.
3. Work milestone by milestone (Section 16) with the usual rules: checks green, commit, push, CHANGELOG, guardrail checklist, decisions in `OPEN_QUESTIONS.md`; stop only for an unavoidable guardrail conflict.
4. `TO VERIFY` items are research decisions: implement as config or data files with the stated defaults.
5. **This location carries the strictest ethics rules of the project (Section 12).** When in doubt, choose the milder option.

---

## 1. Summary

The player designs a kite and travels across a small island (meadow, coast, summit), flying it from beautiful spots and filling an illustrated travel journal. The kite is easy to fly: the player chooses where in the sky it should go, and it glides there. There is no failure and nothing can be lost.

The island's weather changes naturally. Some changes are pleasant, some uncertain, some briefly inconvenient: clouds gather, the wind shifts, mist rolls in, a short gust tangles the string. Every change is temporary and harmless, and the same for every player.

What we observe is how the player behaves **when something might go wrong** (checking the weather station, interrupting their flight), **when something briefly does** (repeated inputs, switching away), and **how quickly they return** to what they were enjoying.

**Principle:** *Mild ambiguity over deliberate frustration.* Neuroticism shows more reliably in weak, ambiguous situations than in clearly negative ones.

---

## 2. Scientific basis (context for the developer)

- **Wenzel et al. (2026, *European Journal of Personality*):** across five laboratory studies and a vignette study (N = 1,552), Neuroticism predicted affective reactivity more reliably in weak, ambiguous situations than in strong, clearly negative ones. (Confirmed from the abstract by the research team; full text TO VERIFY.)
- **Bolger & Schilling (1991):** reactivity to everyday stressors explains more of Neuroticism's link with distress than exposure does.
- **Intolerance of uncertainty and information seeking:** checking behavior relates to uncertainty intolerance, though behavioral checking is less consistent than reported urges. → Checking is compared **within person** between setback-related and neutral uncertainty, so curiosity cancels out.
- **Hibbeln et al. (2017, *MIS Quarterly*):** negative emotion increases cursor travel distance and reduces cursor speed; cursor features predicted negative emotion with out-of-sample R² = .17. → Exploratory cursor channel, compared within person in matched windows.
- **Lieberman et al. (2011):** putting feelings into words reduces reported distress. → Emotion check-ins exist only in version B, randomized between participants.
- **Enkavi et al. (2019):** behavioral tasks are less reliable than questionnaires. → 12 events per session, matched sequences, multilevel models.

The developer implements no scoring model. Analysis is offline (Section 14).

---

## 3. Goals and non-goals

### Goals
- G1. A calm, beautiful kite-flying journey people enjoy for its own sake.
- G2. A deterministic environmental event system with matched neutral and setback-related uncertainty, brief interruptions, and standardized baseline and recovery windows.
- G3. Within-person behavioral and cursor data around each event.
- G4. Versions A (pure game) and B (with check-ins), randomized between participants.
- G5. Runs as its own session (S4), about 15–17 minutes.

### Non-goals
- Failure states, scores, damage, timers, horror or startling effects.
- Social evaluation of any kind (the ambiguous organizer message was removed from the design).
- Measuring Depression or Immoderation.
- Personality feedback of any kind.

---

## 4. Flow

```
Consent (S4) → Intro (1 line) → Kite design → Meadow → Coast → Summit → Journal → [Version B: final check-in] → Thank you / redirect
```

Intro text (TO VERIFY): "The island has wind to spare today. Take your kite wherever you like."

- The three landscapes are visited in a **fixed order** (needed to standardize events), each for a fixed share of active time (default 5 minutes each). Travel between them is a short, calm transition the player triggers when the landscape's time is up, signaled gently by the light changing ("The light is moving toward the coast." plus a "Travel on" button). No countdown.
- Within a landscape the player moves freely between 3 viewpoints (point-and-click), flies the kite, and can capture journal pictures.

---

## 5. Core mechanics

### 5.1 Kite design (P0)
- Shape (4), colors (8), tail (3), pattern (4). About 30–90 s, "Ready" always available.
- Logged (`kite_design`, `designActiveMs`); used only as a **covariate** (attachment to the kite; Openness-related). Never scored.
- The design is never altered, damaged or lost by any event.

### 5.2 Flying: point-and-click (P0)
- The player clicks a point in the sky; the kite glides there smoothly (fixed speed curve, fixed duration per distance). No continuous steering, no skill, no crashes.
- Kite flight between targets is a **watching phase** (ActivityTracker hold), so watching isn't marked idle. Idle is triggered only by hidden tab, lost focus, or no input for > 45 s while the kite is stationary (`config.kiteIdleMs`).
- Keyboard alternative: arrow keys move a target marker, Enter confirms.

### 5.3 Viewpoints and journal (P0)
- Each landscape has 3 viewpoints, equally beautiful, reachable by clicking.
- **Capture:** a "Picture" button frames the current view into the journal (one tap). Unlimited; logged; not scored (Openness-related, exploratory).
- The journal fills with one page per landscape regardless of what the player did; pictures are added if taken. The end journal is identical in structure for everyone.

### 5.4 Weather station (P0)
- A small, always-visible weather vane icon in a corner. Clicking opens a **weather card** with one short line about current conditions and a close button.
- The card's text changes only at scripted moments (Section 6). Between updates, it shows the same text, so repeated opening shows no new information. That is what makes "checking again" measurable.
- Opening costs nothing and pauses nothing; the kite keeps flying.
- Same position, size and look for the whole session and every player.

---

## 6. The environmental event system (P0)

### 6.1 Event types per session (12 events)

| Type | Count | What happens | Resolution |
| --- | --- | --- | --- |
| **Neutral uncertainty (NU)** | 4 | A visible change with an open, neutral outcome, e.g. clouds tint, "The sunset might turn a different color." | After 20 s: 2 resolve with a pleasant change (colors shift), 2 resolve with no change |
| **Setback uncertainty (SU)** | 4 | A visible change hinting at a possible brief inconvenience, e.g. the wind vane swings, "The wind might pause for a moment." | After 20 s: 2 resolve calmly ("The wind has settled."), 2 lead into a brief interruption (announced) |
| **Brief interruption (BI)** | 4 | The kite's string tangles or the wind pauses for **8 s**; the kite hangs gently, then recovers on its own | 2 announced (follow an SU), 2 unannounced |

**Why some SU events lead to interruptions:** if warnings never came true, players would quickly learn to ignore them and the ambiguity would vanish. With two of four coming true, the uncertainty stays real but mild.

**Matching rules (hard requirements):**
- NU and SU events in each landscape are presented in the same way: same visual size and duration of the change, same caption style and length (± 2 words), same weather-card update, same 20 s resolution time.
- Caption texts live in `data/weather-events.json` and are checked for matching length by a test (wording TO VERIFY by the research team).
- During a BI, a small calm indicator shows ("The wind will be back in a moment", the same text every time), communicating that inputs can't speed it up. All sky clicks during a BI are accepted and logged but do nothing.

### 6.2 Timing and windows

Every event sits inside a standardized window, in active time:

```
[ baseline 30 s ][ cue → resolution 20 s ][ (interruption 8 s) ][ recovery 45 s ]
```

- Events never overlap; at least 75 s between event onsets.
- With 12 events across 3 landscapes (4 per landscape), each landscape is about 5 minutes. Total play ≈ 15 min plus design and journal ≈ 17 min (TO VERIFY in the feasibility pilot).
- Event onsets are scheduled on the active-time clock. If the player is mid-transition, the event waits (max 10 s; delay logged).

### 6.3 Sequences
- **Two matched main sequences (S1, S2):** same events, different orders, counterbalanced between participants (seeded) and logged. Each landscape contains 1–2 of each type.
- **Two retest sequences (R1, R2):** same structure with different captions and visuals, for the test–retest subsample.
- Sequences are data files (`data/sequences/*.json`). A test checks each has exactly 4 NU, 4 SU (2 resolving into BI), 2 unannounced BI, the window rules, and no overlaps.

---

## 7. Version A and version B

| | Version A (final game) | Version B (comparison) |
| --- | --- | --- |
| Game, events, sequences, logging, cursor | Identical | Identical |
| Emotion check-ins | None | Yes |
| Assignment | Random between participants (seeded), logged | |

**Version B check-ins:**
- One at the start (after kite design) as a baseline, one after the **recovery window** of every event (never during the cue, resolution or interruption), and one at the end.
- Two items, one screen: "Right now, how **worried** do you feel?" and "Right now, how **irritated** do you feel?", each on a 5-point scale ("not at all" to "very"). No preselection. Wording TO VERIFY.
- The check-in pauses the active-time clock; its duration is logged and excluded from windows.

---

## 8. What is measured (candidate variables)

| Variable | Definition | Target facet | Status |
| --- | --- | --- | --- |
| Checking under SU vs NU | Weather-card opens in the cue-to-resolution window, SU minus NU, modeled within person | Anxiety | Core candidate |
| Continued checking | Opens in the recovery window after resolution, SU vs NU | Anxiety | Candidate |
| Flight interruption | Pausing the kite (no new target) during the cue window, SU vs NU | Anxiety | Candidate |
| Inputs during interruption | Sky clicks and their rate during a BI | Anger | Experimental |
| Switching away during interruption | Opening the journal, changing viewpoint or the weather card during a BI | Anger / Vulnerability | Experimental |
| Recovery latency | Time from BI end to the next kite target | Vulnerability | Experimental |
| Recovery of pace | Target-choice rate and viewpoint changes in the recovery window vs the player's own baseline window | Vulnerability | Experimental |
| Cursor dynamics | Distance, speed, path efficiency and hesitation in matched target-choice windows, recovery vs baseline | Negative affect (state) | Exploratory |
| Check-in ratings (version B) | Worry and irritation per event | State criterion | Comparison only |

Never combined into one score in the game. All comparisons within person.

---

## 9. Cursor sampler (`packages/measurement`, P0)

- Samples pointer position at **30 Hz** while the game tab is visible and focused, only inside the game canvas. Stores `{ t, x, y }` normalized to the canvas size.
- Sent in compressed batches (delta-encoded, max one batch per 5 s) as `cursor_batch` events.
- **Matched windows:** the analysis compares only *target-choice movements* (from the end of one kite glide to the next click in the sky). The game must keep the click-target interface identical before, during and after events; nothing about an event changes what the player has to do with the mouse.
- Log `pointerType` and a trackpad heuristic (wheel `deltaMode` and pinch events) as covariates.
- Consent text mentions cursor tracking explicitly; if cursor consent is declined (separate checkbox), the sampler is off and the game runs normally.

---

## 10. Event types (add to `packages/schema`, `module: "kite"`)

| Type | Payload |
| --- | --- |
| `kite_design` | `{ shape, colors, tail, pattern, designActiveMs }` |
| `landscape_enter` / `landscape_leave` | `{ landscape: "meadow" \| "coast" \| "summit" }` |
| `viewpoint_move` | `{ from, to }` |
| `kite_target` | `{ x, y, glideMs }` |
| `picture_capture` | `{ landscape, viewpoint }` |
| `weather_card_open` / `weather_card_close` | `{ textId, openMs }` |
| `event_cue` | `{ eventId, type: "NU" \| "SU", landscape, sequence, delayMs }` |
| `event_resolve` | `{ eventId, outcome: "pleasant" \| "none" \| "calm" \| "interruption" }` |
| `interruption_start` / `interruption_end` | `{ eventId, announced: boolean }` |
| `interruption_input` | `{ eventId, count }` (debounced per second) |
| `window_mark` | `{ eventId, window: "baseline" \| "cue" \| "interruption" \| "recovery", edge: "start" \| "end" }` |
| `checkin_shown` / `checkin_response` (B) | `{ at: "start" \| eventId \| "end", worry, irritation, latencyMs }` |
| `cursor_batch` | `{ samples (delta-encoded) }` |
| `cursor_consent` | `{ given: boolean }` |
| `journal_view` | `{ pages, pictures }` |

Plus shared: `session_start` (with `module: "kite"`, `version`, `sequence`), `sound_toggle`, `perf_sample`, idle, visibility, `session_end`.

---

## 11. Configuration

```json
{
  "mode": "K",
  "studyId": "dev",
  "version": "A",
  "sequencePolicy": "counterbalanced",
  "retest": false,
  "consentVersion": "TO_VERIFY",
  "showConsent": true,
  "idleThresholdMs": 15000,
  "kiteIdleMs": 45000,
  "landscapeMs": 300000,
  "baselineMs": 30000,
  "resolutionMs": 20000,
  "interruptionMs": 8000,
  "recoveryMs": 45000,
  "cursorHz": 30,
  "allowedDevices": ["desktop"],
  "logEndpoint": "",
  "allowedOrigins": [],
  "completionRedirectUrl": ""
}
```

URL/hash parameters as in the other apps (`pid`, `study`, `debug`, `speed`). Participant builds ignore demo switches.

---

## 12. Ethics and wellbeing rules (hard)

1. Every setback is minor (≤ 8 s), temporary and automatically reversed.
2. Nothing the player created (kite, journal) is ever damaged, altered or lost.
3. No startling effects: no sudden loud sounds, flashes, shaking or jump scares. Wind sounds rise and fall gently.
4. No escalation: events never become more frequent or stronger in response to the player's behavior. Sequences are fixed in advance.
5. No social evaluation, no judgments about the player, no fabricated performance feedback.
6. A **Pause** button is always visible; pausing stops the active-time clock and all events. A **Stop** option in the pause menu ends the session with full base payment. Pausing and stopping are logged but never treated as a personality signal on their own.
7. The debrief explains that the weather events were scripted and identical for everyone, and that no individual personality feedback is given.
8. No mental-health language anywhere in the game or the debrief.

---

## 13. Guardrails

Universal guardrails (GDD Section 6) plus Section 12, plus:
1. NU and SU events are matched in presentation; only the meaning of the caption differs.
2. The weather card never offers advice ("You should…"), reassurance tied to the player's behavior, or praise for calm.
3. No counters of events, no "storm warnings", no danger language ("danger", "risk", "lose", "broken", "crash", "hurry" are banned words; add them to the copy scan).
4. Journal and ending identical in structure for every player.
5. Version B check-ins never appear in version A, never during an event's cue, resolution or interruption.

Add to `GUARDRAILS.md` under "Wind Traveller" with a checklist per milestone.

---

## 14. Analysis support (`analysis/compute_metrics.py --module kite`)

- **Per-event rows** (`--events`): one row per participant × event with: type, outcome, sequence position, landscape, baseline and recovery behavior, checks per window, interruption inputs, recovery latency, cursor features (matched windows), version B ratings.
- **Per-participant summaries** for quick inspection only (means by event type).
- **Primary models (documented in the analysis README, run in R or Python):** multilevel models with events nested in participants; SU vs NU as a within-person contrast; random slopes for the contrast; person-level slopes as candidate Neuroticism indicators; covariates: sequence, landscape, kite design time, pointer type, sound on/off, frame-rate flag.
- **Version comparison:** A vs B on behavioral variables (do check-ins change behavior?), and in B, associations between behavior and ratings.
- Quality flags: < 10 of 12 events completed, > 30% idle, `low_fps`, cursor consent declined (cursor columns empty, not zero), check-in skipped.

---

## 15. Acceptance criteria and tests

### Measurement (unit, before visuals)
- Sequences: exact event counts, window rules, no overlaps, 2 of 4 SU lead to BI, 2 unannounced BI (test per sequence file).
- Event schedule is deterministic from sequence + active-time clock; pausing stops it.
- NU and SU captions match in length (± 2 words) and presentation parameters (test on the data file and render config).
- During a BI, sky clicks change nothing and are logged; the BI lasts exactly `interruptionMs` of active time.
- Weather card text changes only at scripted moments.
- Kite glide is a watching hold: no idle during glides; idle after 45 s without input while stationary, or immediately on hidden tab or lost focus.
- Cursor sampler: 30 Hz ± 10%, only while visible and focused, only inside the canvas, off when consent declined.
- Version B check-ins never fall inside cue, resolution or interruption windows (test over both sequences).
- Copy scan: banned words from Section 13 plus the universal list.

### Gameplay (Playwright)
- Full session in each sequence and version, mouse and keyboard; identical journal structure and ending.
- A "checks constantly" bot and a "never checks" bot both complete identically.
- Pause and Stop work at every phase; Stop yields a normal end with a `session_end { reason: "stopped" }`.
- Accessibility scans of design, landscapes, weather card, pause menu, check-ins.
- One real-time dry run (2 bots per version) in addition to the accelerated runs.

---

## 16. Milestones

| # | Milestone | Contents | Exit check |
| --- | --- | --- | --- |
| K0 | Scaffold | `apps/kite`, renderer (PixiJS), config, ui-kit consent with cursor checkbox, schema stubs | App boots |
| K1 | Flying core | Kite design, point-and-click and keyboard flying, viewpoints, journal capture, watching holds | Flying unit tests pass |
| K2 | Weather station and events | Weather card, event engine, sequences S1/S2 from data files, windows, interruptions | Sequence and window tests pass |
| K3 | Cursor sampler | Shared sampler, matched-window markers, consent switch | Sampler tests pass |
| K4 | Landscapes | Meadow, coast, summit, transitions, journal ending | Full session e2e passes |
| K5 | Version B | Check-ins at allowed moments only, final check-in | Version tests pass |
| K6 | Polish | Gentle wind and weather visuals, soft audio, reduced motion, accessibility | **Feel playtest with 5 people** (pause here) |
| K7 | Analysis | Per-event rows, summaries, quality flags, README with model specification | Analysis tests pass |
| K8 | Research deployment | Production config, check-deploy, build:research, accelerated and real-time dry runs, retest sequences R1/R2 | Clean dry-run tables |

**Pause after K6** for a feel playtest: does the island feel calm and enjoyable? Do weather changes feel like part of the world rather than tests? Does anything feel stressful beyond "mild"? Adjust before K7.

---

## 17. Open questions (TO VERIFY)

1. Caption wording for all NU and SU events (matched pairs), the interruption indicator text and the intro line.
2. Window lengths (baseline 30 s, resolution 20 s, interruption 8 s, recovery 45 s) and landscape length (5 min) after the feasibility pilot.
3. Check-in wording and scale for version B.
4. Ethics approval for scripted weather events and cursor tracking; cursor consent text.
5. Whether the retest uses R1/R2 or a different location.
6. Full text of Wenzel et al. (2026) for exact methods.

---

## 18. References

- Bolger, N., & Schilling, E. A. (1991). Personality and the problems of everyday life: The role of neuroticism in exposure and reactivity to daily stressors. *Journal of Personality, 59*(3), 355–386.
- Enkavi, A. Z., et al. (2019). Large-scale analysis of test–retest reliabilities of self-regulation measures. *PNAS, 116*(12), 5472–5477.
- Hibbeln, M., Jenkins, J. L., Schneider, C., Valacich, J. S., & Weinmann, M. (2017). How is your user feeling? Inferring emotion through human–computer interaction devices. *MIS Quarterly, 41*(1), 1–21.
- Lieberman, M. D., Inagaki, T. K., Tabibnia, G., & Crockett, M. J. (2011). Subjective responses to emotional stimuli during labeling, reappraisal, and distraction. *Emotion, 11*(3), 468–480.
- Wenzel, M., et al. (2026). Research on individual differences in affective reactivity should use weak, ambiguous situations. *European Journal of Personality.* (Published online 23 Dec 2025; verify full reference.)
