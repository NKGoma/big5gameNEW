# Wind Traveller: Photo Journey — Redesign Spec (v2.0)

**Version:** 2.0 · **Date:** 2026-12-10 · **Status:** Ready for implementation
**Audience:** Claude Code and the research team
**Replaces:** parts of `wind-traveller-PRD.md` v1.0 (§1, §4, §5.3, the caption texts in §6). **Everything this spec does not mention stays as built**: kite design, point-and-click flying, watching holds, weather station, the 12-event system with its windows and sequences, versions A/B, cursor sampler, Pause/Stop, the ethics rules (§12) and the banned words.
**Trait:** Neuroticism. One session, about 17 minutes.

---

## 0. Why the redesign

The researcher played the built game: nothing happens, there is nobody around, and nothing seems to be measured. The cause is that the weather events had nothing to act on. A cloud that might drift means little when the player has no goal. Neuroticism shows when something the player **cares about** might go mildly wrong.

Project rule (see Lantern Night spec §0): **a fun core with one clear goal and visible progress; only measured choices stay neutral.**

---

## 1. Summary

> "Your grandmother flew kites on this island as a girl. She'd love photos of its six wonders." (intro line, TO VERIFY)

The kite carries a small camera. The player flies it around three landscapes and photographs **two wonders in each** to fill an album for their grandmother. The island is alive: other people fly kites, walk, picnic. The weather sometimes threatens the photo the player is about to take (mist might hide the lighthouse) and sometimes briefly gets in the way. **Wonders always come back; nothing is lost.**

---

## 2. The goal: six wonders

| Landscape | Wonder 1 | Wonder 2 |
| --- | --- | --- |
| Meadow | The old windmill | The wild ponies |
| Coast | The lighthouse | The seal rocks |
| Summit | The stone arch | The mountain lake |

- **Album:** 6 wonder slots (required) plus 3 bonus slots per landscape (optional, §4). A small album icon shows "Wonders 0/6" filling up.
- The album ends the session: it is "sent" to the grandmother, and a short postcard reply appears, identical for every player (TO VERIFY): "Thank you for the pictures. The island looks just like I remember." It never comments on quality, speed or number of photos.

---

## 3. The camera (new core mechanic)

- While the kite flies, a **viewfinder** frame shows what the camera sees (a fixed rectangle beneath the kite).
- When a wonder is at least 60% inside the frame, a **"Snap"** button glows (it is always visible, in the same place, and simply does nothing when no subject is in frame).
- Snapping: shutter sound, the photo develops like a polaroid and flies into the album. This feedback is satisfying and **identical for every photo, at every moment, in every event window.**
- Retakes are allowed; the album keeps the latest photo of each wonder. Retakes are logged.
- Keyboard: S = Snap.
- **Cursor sampler:** Snap clicks are logged as a separate movement type (`movementType: "snap"`). The matched cursor windows keep using only kite target-choice movements.

---

## 4. A living island (fixes "nothing happens")

- **Ambient people** in every landscape: 3–5 other kite flyers with their own kites in the sky, walkers on paths, a picnic group. They loop on fixed animations.
- **Bonus subjects:** 3 per landscape, always present (e.g. a fish-shaped kite, a red sailboat, a dog chasing a ball). They can be photographed for the bonus slots at any time.
- **Hard rule: ambient life and bonus subjects are stationary over time.** Same density, same loops, at every moment of the session. They **never** synchronize with weather events, never react to them, never react to the player and never comment. Reason: if other people reacted to the mist (holding hats, running), they would act as social cues and change the player's reaction; if bonus subjects appeared after events, they would change recovery behavior.
- Wonders have gentle idle animation (windmill sails turn, ponies graze, the lighthouse lamp turns at dusk), also stationary.

---

## 5. Weather events tied to the goal

The event engine, counts, windows and sequences stay **exactly as built** (12 events: 4 NU, 4 SU of which 2 lead into announced interruptions, 2 unannounced interruptions; same windows; sequences S1/S2/R1/R2). Only **what the events target** and **the caption texts** change.

### 5.1 Targeting
- Each event targets one wonder of the current landscape: the wonder **not yet photographed** if there is one; otherwise the wonder nearest the camera. Log `target` and `targetPhotographed: boolean` (a covariate: an event is likely to matter more when the photo is still missing).

### 5.2 Captions (templates in `data/weather-events.json`, wording TO VERIFY)

| Type | Template | Resolution after 20 s |
| --- | --- | --- |
| NU | "Clouds are drifting toward {wonder}. The light might change." | 2 × golden light on the wonder; 2 × no change |
| SU | "Mist is gathering near {wonder}. It might hide it for a moment." | 2 × "The mist has thinned."; 2 × announced interruption |
| BI | (indicator, same text every time) "The wind will be back in a moment." | 8 s, then automatic recovery |

- Matching test: NU and SU templates match in length ± 2 words **with the longest wonder name filled in**; same caption style, position and duration.
- **During an interruption (BI):** the wind pauses, the kite hangs gently, sky clicks are accepted, logged and do nothing (as built), and **a soft mist covers the target wonder**, so it cannot be photographed for those 8 s (Snap does nothing). It reappears at once when the interruption ends.
- The weather card shows the forecast for the targeted wonder in the same style ("Lighthouse: mist gathering."). It changes only at scripted moments, as built.

### 5.3 Ethics (unchanged, restated)
- Interruptions stay ≤ 8 s; nothing is lost; no danger language (the existing banned words stay, including "hurry"; add "quick" and "before it's too late").
- There is no timer on photos. The landscape's time limit only controls when events stop (§6).

---

## 6. Landscape timing and "Travel on"

- Each landscape keeps its 5 minutes of active time (events scheduled as built).
- When the time is up, **events stop**. "Travel on" appears once **both wonders are photographed**. If one is missing, a gentle line appears instead (TO VERIFY): "One more wonder to photograph here." The player finishes it without events. Logged as `overtimeMs` (covariate).
- Expected: nearly everyone photographs both wonders well within 5 minutes; the remaining time is spent on bonus subjects, retakes and flying.

---

## 7. New measures (added to v1 §8, all within person)

| Variable | Definition | Target facet | Status |
| --- | --- | --- | --- |
| Protective snapping | First photo of the target wonder taken inside the cue window, SU vs NU (only events with `targetPhotographed: false`) | Anxiety | Candidate |
| Re-checking photos | Album opens and retakes of the target wonder in the recovery window, SU vs NU | Anxiety | Exploratory (Conscientiousness cross-loading declared: perfectionism) |
| Snap attempts during BI | Snap presses while the wonder is covered | Anger | Experimental (added to "inputs during interruption") |

All v1 §8 variables stay. Bonus photos and retakes outside windows are exploratory (Openness), never Neuroticism indicators.

---

## 8. Event changes (`packages/schema`, module `kite`)

| Type | Payload | Status |
| --- | --- | --- |
| `photo_snap` | `{ subjectId, subjectType: "wonder" \| "bonus" \| "none", landscape, inFramePct, isRetake, windowContext }` | New (replaces `picture_capture`) |
| `album_open` / `album_close` | `{ openMs, wondersDone }` | New (replaces `journal_view`) |
| `event_cue` | add `target`, `targetPhotographed` | Changed |
| `landscape_overtime` | `{ landscape, overtimeMs, missing }` | New |
| `postcard_shown` | `{}` | New |

---

## 9. Removed

- The travel journal and the "Picture" button (replaced by camera and album).
- v1 intro line and the journal ending.

---

## 10. Tests (update)

- Unit: Snap works only with a subject ≥ 60% in frame; identical snap feedback in every window; event targeting rule; BI covers the target and blocks Snap for exactly `interruptionMs`; NU/SU template length test with the longest name; ambient life and bonus subjects identical across windows (render-state test at matched offsets); overtime path.
- Playwright: full session per sequence and version; a "snaps immediately" bot and a "waits until the end" bot both reach the same postcard; keyboard-only session; accessibility scan of album and viewfinder.
- Copy scan: banned words plus the additions in §5.3.

---

## 11. Milestones

| # | Contents | Exit check |
| --- | --- | --- |
| R-K1 | Camera, viewfinder, Snap, album, postcard ending, story intro | Snap and album tests pass |
| R-K2 | Six wonders, event targeting, new captions, mist on target during BI, overtime | Event tests pass with targeting |
| R-K3 | Ambient people, bonus subjects, wonder idle animations (stationary) | Stationarity test passes |
| R-K4 | Analysis (new measures, covariates), docs, CHANGELOG, OPEN_QUESTIONS | Analysis tests pass; playable build published |

**Pause after R-K4** for the researcher's own playtest: is the goal clear at once? Is framing a photo fun? Does mist near an unphotographed wonder feel like mild suspense, never stress? Does the island feel alive?

---

## 12. Open questions (TO VERIFY)

1. Intro, captions, overtime line, postcard text.
2. Wonder and bonus-subject art; whether the 60% frame threshold feels fair.
3. Whether ethics approval needs updating for goal-related setbacks (still ≤ 8 s, nothing lost).
