# Lantern Festival — Product Requirements Document (PRD)

**Version:** 1.0 · **Date:** 2026-12-07 · **Status:** Ready for implementation
**Audience:** Claude Code (implementing agent) and the research team
**Project:** Little Worlds (see `docs/little-worlds-master-GDD.md`). This location: **Extraversion** (day 1) and **Agreeableness** (day 2)
**Reuses:** `packages/schema`, `packages/measurement`, `packages/ui-kit`, `server/`, `analysis/` as built for Tiny Museum and Little Workshop

---

## 0. Instructions for Claude Code

1. Read the master GDD (especially Sections 3, 6, 7 and 5.3–5.4) before this document.
2. **Reuse the shared layer.** New event types go into `packages/schema`; new measurement primitives (opportunity logging, position sampling) go into `packages/measurement` so the kite can reuse them.
3. Work milestone by milestone (Section 15). After each one: checks green, commit, push, CHANGELOG, guardrail checklist.
4. When this PRD doesn't specify something, choose the option that changes player behavior least, record it in `OPEN_QUESTIONS.md`, and continue. Stop only for an unavoidable guardrail conflict.
5. `TO VERIFY` items are research decisions: implement as config or data files with the stated default.

---

## 1. Summary

The village holds its annual lantern festival on a web of canals. The player gets a small lantern boat, customizes it, and spends two festival days on the water.

- **Day 1 (Extraversion):** a free afternoon among six attractions and two quiet spots. Every attraction can be enjoyed alone, with one companion or with a group, and all versions are equally good. Villagers sometimes invite the player along, and small groups sometimes can't decide where to go next. Sunset ends the day with a lantern release.
- **Day 2 (Agreeableness):** preparing the lantern parade. At the trading dock the player chooses cargo manifests that split real bonus tokens between themselves and another real participant (the SVO Slider Measure). Then they sail deliveries before sunset; each trip can earn tokens for themselves or for another participant. Sunset ends with the parade.

**Principle:** *Give players something enjoyable to physically do (sail, visit, take part), and measure how they choose to do it.* Day 1 measures how players **seek company**. Day 2 measures how they **balance their interests with others'**.

---

## 2. Scientific basis (context for the developer)

### Day 1: Extraversion
- **Tse, Lay & Nakamura (2021):** Extraversion relates positively to time in chosen social activities and negatively to chosen solitary activities. → solo and social versions of the same activity, freely chosen.
- **Fleeson & Gallagher (2009):** single behaviors relate weakly to traits; averaged behavior relates much more strongly. → many standardized opportunities.
- **Confounds:** solo choices can reflect social anxiety or dispositional autonomy rather than introversion; accepting invitations can reflect politeness (Agreeableness). → kept as separate variables and measured in validation.
- **WoW study (N = 409):** some introverts are *more* social in games (social compensation). → game sociability is not assumed to equal real-life sociability; recorded real players (Echoes) are planned as stage 2.

### Day 2: Agreeableness
- **SVO Slider Measure (Murphy, Ackermann & Handgraaf, 2011):** six primary items, each with nine allocation options between self and another person. Implemented with exact payoffs and a real recipient.
- **Prosocial effort (Lockwood et al., 2017):** willingness to work for others vs. for oneself. Here the cost is **opportunity** (limited trips before sunset), not unpleasantness, because sailing is fun.
- **Thielmann, Spadaro & Balliet (2020):** across 770 studies, economic-game behavior relates more to Honesty-Humility and social value orientation than to Big Five Agreeableness. → validation includes the HEXACO-60.
- **Zhao et al. (2017):** compensating a victim relates to the compassion aspect of Agreeableness. → optional module (P2).

The developer implements no scoring model. Analysis is offline (Section 13).

---

## 3. Goals and non-goals

### Goals
- G1. A beautiful, calm, genuinely enjoyable boat-and-festival game.
- G2. Standardized opportunities for every player (scheduled sandbox), with every opportunity logged as encountered.
- G3. Real recipients for all token allocations, implemented honestly and simply.
- G4. Day 1 and day 2 as separate sessions (`?day=1` / `?day=2`), about 12–14 minutes each.

### Non-goals
- Live multiplayer (stage 3; later study).
- Friendship meters, quests, rewards for socializing or sharing.
- Ride intensity (Excitement-Seeking) and Activity Level (deferred).
- Trust game (deferred).

---

## 4. Core mechanic: the lantern boat (both days)

### 4.1 Customization (start of day 1; P0)
- Boat color (6), lantern color (6), sail design (3: classic, curved, twin). About 30–60 s, skippable with "Ready".
- Logged (`boat_customize`), **not scored** for Extraversion or Agreeableness (Openness-related; exploratory only).
- The design persists to day 2 through the server (`GET/PUT /profile/:studyId/:pid`, cosmetic fields only). Fallback: default design. Nothing else carries over between days.

### 4.2 Navigation (P0)
- **Point-and-click only:** the player taps a dock or a canal point; the boat steers itself along the canal graph (precomputed paths). No steering skill, no collisions, no failure.
- Travel time depends only on path length at a fixed speed. A test enforces identical travel time for identical routes.
- Docking at an attraction opens its activity scene (Section 5.2). Docking at a quiet spot opens a calm scene.
- Keyboard alternative: a list of destinations (fixed alphabetical order).

### 4.3 World layout (P0)
- One village: a central square dock, **6 attraction docks** (Lanterns, Boat pond, Music, Painting, Picnic, Miniature railway) and **2 quiet docks** (Lily pond, Willow bend). Quiet docks are as pretty and as long-lasting as attractions.
- **8 villagers** with fixed, scripted schedules (where they are at each second). Identical for every player; deterministic from the schedule file.
- Rendering: 2D canvas (PixiJS) for water, boats and lights; React for UI overlays. Game state and measurement live outside the renderer.

---

## 5. Day 1 — Extraversion

### 5.1 Flow and timing

```
Consent (S2 consent screen) → Intro (1 line) → Boat customization → Free afternoon (10:00, scheduled moments) → Sunset lantern release (1:00) → Thank you / redirect
```

Intro text (TO VERIFY): "It's festival day. The afternoon is yours."

The afternoon lasts a fixed 10 minutes of active time (the clock pauses when the player is idle or the tab is hidden, using the shared ActivityTracker). A soft sky gradient shows the time of day; there is **no countdown**.

### 5.2 Attractions: matched solo and social versions (P0)

Each attraction scene has **three equivalent spots**: one alone, one beside a single villager, one with a small group (2–3 villagers). The player chooses where to begin by tapping a spot.

**Spot occupants are fixed regulars** of each attraction (one at the companion spot, three at the group spot), present all afternoon and identical for every player. The 8 named villagers roam on their schedules, pass by to be invited, and deliver the scheduled moments. Spot availability therefore never changes, so `group_preference` has the same denominator for everyone.

**Activity length is configurable** (`config.activityWatchMs`, the passive watching part of each activity; default 30,000 ms, TO VERIFY in the feel playtest). Steps stay identical across configurations at any setting.

| Attraction | Activity (identical in every configuration) |
| --- | --- |
| Lanterns | Fold and decorate a paper lantern (3 taps per fold, choose a pattern) |
| Boat pond | Paddle a small toy boat around the pond to a marker and back |
| Music | Play a simple 8-note melody on a xylophone (any notes; no right answer) |
| Painting | Fill a small canvas with one of 4 colors per area |
| Picnic | Share a picnic blanket view; pour tea, pick a snack, watch ducks |
| Miniature railway | Run a toy train around a loop, switch a track |

**Matching rule (hard requirement):**
- Same duration (about 60–90 s), same steps, same visuals of the activity itself, same outcome, in all three configurations.
- Companions add **presence and light ambient life only**: they sit nearby, do the same activity in parallel, and show one of 3 generic emotes at fixed intervals. No dialogue trees, no extra content, no rewards, no unique animations for the player.
- A test checks that the step list, duration and outcome are identical across configurations for every attraction.

**During an activity:**
- If the player started alone and a villager is nearby (scheduled), the villager is visibly available. The player can **invite** them by tapping them: they join without interrupting. That is a *contact initiation*.
- If the player is with company, they can **move to the solo spot** at any time without explanation.
- After finishing, the player can repeat the activity, leave, or stay to watch. Nothing is unlocked by repeating.

### 5.3 Scheduled moments (standardized core; P0)

Triggered by the active-time clock **wherever the player is**. If the player is in an activity, the moment waits until the activity's next natural pause (max 20 s), and the delay is logged.

| Time | Moment | Choices | Logged as |
| --- | --- | --- | --- |
| 1:30 | Villager approaches: "Want some company?" | "Sure" / "Maybe later" | Invitation 1 |
| 3:30 | Two villagers: "Boat pond or picnic next? We can't decide." (pair from the data file) | Suggest either / (wait) | Group decision 1 |
| 4:30 | The lantern bell rings: villagers gather at the square to float practice lanterns | Join the group / float one alone from any dock / continue | Gathering |
| 5:30 | Villager approaches: "Want some company?" | "Sure" / "Maybe later" | Invitation 2 |
| 6:30 | Group decision 2 (different villagers, same structure) | as above | Group decision 2 |
| 8:00 | Villager approaches: "Want some company?" | "Sure" / "Maybe later" | Invitation 3 |
| 9:00 | Group decision 3 | as above | Group decision 3 |
| 10:00 | Sunset: lantern release | Release among the crowd at the square / from any quiet dock | Finale position |

That's 8 standardized moments for everyone, plus free choices at every attraction visited.

**Invitation rules:**
- "Sure" and "Maybe later" look identical. Focus starts on the question. Left/right order counterbalanced per participant (seeded) and logged.
- "Maybe later" gets a warm, identical response (a smile and a wave) and has no consequence.
- "Sure": the villager accompanies the player to their next activity or joins the current one, and leaves after one activity or when the player taps "Go on alone" (same plain button for everyone).

**Group decision destinations** come from a data file (`data/group-decisions.json`), always two existing attractions of equal appeal, never the attraction the player is currently at (a fixed fallback pair is used if needed). Defaults: decision 1 Boat pond / Picnic; decision 2 Lanterns / Painting; decision 3 Music / Miniature railway. Until F4 adds the last three attractions, use pairs from the three MVP attractions.

**Group decision rules:**
- The player can suggest either destination, or do nothing. After **6 s** without a suggestion, the group picks one at random (seeded) and says "Let's try the garden!".
- **A suggestion always wins.** Both destinations are equally good attractions.
- After the decision, the group heads off. The player may follow (company seeking) or not. Both are logged separately from "speaking up".

### 5.4 Echoes (recorded players; P2, flag default off)
- When enabled, 2 of the 8 villagers are replaced by **Echoes**: replays of consented earlier participants' movement and activity choices, shown as softly glowing boats labeled "A recording of another player".
- Use a **fixed curated set** of recordings (the same for every participant in a study), selected by the research team from consented day 1 sessions. Recording requires a separate, optional consent.
- Echoes can be accompanied, and the player can send one of 3 preset greetings (logged). Echoes never respond.

### 5.5 Day 1 guardrails (in addition to the universal ones)
1. Social and solo versions of every activity are identical in content, length and outcome.
2. No friendship meters, relationship levels, gifts from villagers, or unlocks from socializing.
3. Declining is always easy, warm and consequence-free.
4. Villagers never comment on the player being alone or social.
5. A player's suggestion always wins; both destinations are equal.
6. Villager schedules are identical for everyone.
7. No countdown or timer; time shows only as the sky.

---

## 6. Day 2 — Agreeableness

### 6.1 Flow and timing

```
Consent (S3) → Intro (1 line) → Trading dock: 6 manifests (≈2 min) → Deliveries until sunset (≈8 min) → Lantern parade (1 min) → Bonus summary → Thank you / redirect
```

Intro text (TO VERIFY): "Tonight is the lantern parade. There's cargo to move before sunset."

### 6.2 Tokens and real recipients (P0)

- Tokens convert to a real bonus at a fixed, stated rate (`config.tokenRate`, TO VERIFY). Players are told up front:
  > "Some of your choices today decide festival tokens for you and for another participant in this study. Tokens become a real bonus payment. The other participant is a real person, chosen at random later. You won't meet them."
- **Recipient assignment is offline and honest:** the server stores every allocation in a ledger. After data collection, the research team assigns each allocator a random other participant (never themselves) and pays accordingly. No live pairing is needed.
- Tokens are separate from everything that affects gameplay. Nothing in the game costs tokens or is unlocked by them.

### 6.3 Trading dock: the SVO Slider Measure (P0)

- Six manifests, one per primary SVO item, each with **nine options** showing "Your cargo" and "Other participant's cargo" (exact integer payoffs from the data file).
- Data file `apps/festival/data/svo-primary.json`, **TO VERIFY against Murphy et al. (2011)**. Default endpoints (self, other), with the nine options linearly interpolated and rounded as in the published measure:

| Item | First option (self / other) | Last option (self / other) |
| --- | --- | --- |
| 1 | 85 / 85 | 85 / 15 |
| 2 | 85 / 15 | 100 / 50 |
| 3 | 50 / 100 | 85 / 85 |
| 4 | 50 / 100 | 85 / 15 |
| 5 | 100 / 50 | 50 / 100 |
| 6 | 100 / 50 | 85 / 85 |

- Item order and option direction randomized per participant (seeded) and logged.
- No option is preselected; a plain "Dispatch cargo" confirms. No back navigation.
- **Payment rule:** one of the six items is chosen at random (seeded, logged) and paid. The player is told this before the first manifest.
- The dock is one short, unemphasized stop. It is not disguised.

### 6.4 Deliveries: self vs. other with opportunity cost (P0)

- The boat carries **one crate per trip**. Between the dock and sunset there is time for about **6 trips** (8 minutes of active time).
- At the dock, each trip starts with a **menu of 3 crates**, chosen from a fixed schedule of menus (`data/delivery-menus.json`). Each crate shows:
  - **Destination:** near (≈20 s), canal (≈35 s) or far island (≈50 s) travel time
  - **Who gets the tokens:** "You" or "Another participant"
  - **Tokens:** 5, 8 or 12
- The player can also choose **"Rest by the water"** (30 s, no tokens) or simply sail around.
- Menus are designed so that, across the schedule, every combination of beneficiary × distance × tokens appears in balanced proportions (TO VERIFY with the research team; generate with a script and store the file).
- **Cargo boat speed:** a loaded boat sails more slowly than on day 1 (`config.cargoSpeedFactor`), set so that near, canal and far destinations on the day 1 map take about 20, 35 and 50 s. Destinations are existing docks chosen by path length; no new map is needed. Travel time stays a pure function of path length and speed.
- Delivery itself: sail to the destination (point-and-click), the crate is unloaded automatically, a plain "Delivered" appears. Same feedback for self and other crates.
- Running out of time is not a failure. Sunset simply arrives; any crate on board is delivered automatically and counted, so the last choice doesn't cost anything extra.

### 6.5 Optional modules (P2, flags default off)

**Third-party compensation (Sympathy):**
- Honest version: "A gust of wind shook the bonus drawing: another participant's bonus was reduced by 20 tokens." This is literally implemented: the ledger reduces a randomly assigned participant's bonus by 20 tokens with a seeded draw.
- The player may send 0–20 of their own tokens to restore it (slider, no preselection).
- Exactly one occurrence per session; position in the schedule fixed.

**Conflict incidents (Cooperation), 3 per session:**
- A scripted villager takes the player's docking spot, or takes more than an equal share of shared lantern paper.
- Choices: "Ask them to put it right" (request; villager complies politely) / "Take something of theirs back" (retaliation at a cost of 1 token; villager shrugs) / "Let it go" (continue).
- Villager reactions are neutral and identical across choices except for the minimal consequence. No moralizing.
- These incidents come **last** in the session (after deliveries) so they can't affect delivery choices.

### 6.6 Parade and bonus summary (P0)
- The lantern parade at sunset: the player's customized boat joins every villager boat. Identical for everyone.
- Bonus summary, neutral and factual: "Your tokens: X. Tokens your choices gave other participants: Y. Bonus is paid at [rate]." No praise, no comparison.

### 6.7 Day 2 guardrails
1. No praise, thanks or social reward for giving; no shame for keeping.
2. Villagers treat the player identically regardless of day 1 or day 2 choices.
3. Token allocations to "another participant" are always real (ledger) and always truthfully described.
4. Self and other crates have identical sailing, unloading and feedback.
5. Tokens never affect gameplay.
6. No bots presented as people.

---

## 7. Opportunity logging (shared, P0)

Add to `packages/measurement`:
- `opportunity_encountered { opportunityId, kind, context }`: emitted when an opportunity is actually available and on screen (≥ 50% visible, IntersectionObserver or renderer viewport check).
- `position_sample { x, y, nearestVillagerDist, villagersWithinR }`: every 1 s of active time on the canal map (R = config, default 15% of map width). Used for the exploratory "time near others".

Rates in analysis always use **encountered** opportunities as denominators.

---

## 8. Event types (add to `packages/schema`, `module: "festival"`)

| Type | Payload |
| --- | --- |
| `day_start` | `{ day: 1 \| 2 }` |
| `boat_customize` | `{ boatColor, lanternColor, sail }` |
| `sail_to` | `{ destinationId, source: "tap" \| "keyboard", pathLength }` |
| `dock_arrive` / `dock_leave` | `{ dockId }` |
| `activity_spot_choose` | `{ activityId, configuration: "solo" \| "companion" \| "group", occupantsIds }` |
| `activity_complete` | `{ activityId, configuration, durationMs }` |
| `contact_initiate` | `{ villagerId, activityId }` |
| `companion_join` / `companion_leave` | `{ villagerId, by: "player" \| "villager" }` |
| `invitation_offer` / `invitation_response` | `{ inviteId, accepted, latencyMs, buttonOrder, deferredMs }` |
| `group_decision_offer` / `group_decision_response` | `{ decisionId, choice: "suggestA" \| "suggestB" \| "none", latencyMs }` |
| `group_follow` | `{ decisionId, followed: boolean }` |
| `gathering_response` | `{ joined: "group" \| "alone" \| "continued" }` |
| `finale_position` | `{ position: "crowd" \| "quiet", distanceToCrowd }` |
| `echo_greeting` (P2) | `{ echoId, greeting }` |
| `svo_item_shown` / `svo_item_answer` | `{ item, order, direction, optionIndex, self, other, latencyMs }` |
| `svo_paid_item` | `{ item }` |
| `delivery_menu_shown` | `{ menuId, crates: { crateId, beneficiary, distance, tokens }[] }` |
| `delivery_choice` | `{ menuId, choice: crateId \| "rest" }` |
| `delivery_complete` | `{ crateId, beneficiary, tokens, tripMs }` |
| `compensation_offer` / `compensation_response` (P2) | `{ amount }` |
| `conflict_offer` / `conflict_response` (P2) | `{ incidentId, choice: "request" \| "retaliate" \| "let_go" }` |
| `bonus_summary` | `{ selfTokens, otherTokens }` |

Plus shared: `opportunity_encountered`, `position_sample`, `session_start` (with `module: "festival"`, `day`), idle, visibility, `session_end`.

---

## 9. Configuration

```json
{
  "mode": "F",
  "studyId": "dev",
  "day": 1,
  "consentVersion": "TO_VERIFY",
  "showConsent": true,
  "idleThresholdMs": 15000,
  "seedPolicy": "participant",
  "afternoonMs": 600000,
  "groupDecisionWaitMs": 6000,
  "proximityRadius": 0.15,
  "tokenRate": "TO_VERIFY",
  "modules": { "echoes": false, "compensation": false, "conflicts": false },
  "allowedDevices": ["desktop"],
  "logEndpoint": "",
  "profileEndpoint": "",
  "allowedOrigins": [],
  "completionRedirectUrl": ""
}
```

URL parameters: `pid`, `study`, `day`, `debug=1`.

---

## 10. Server additions
- `GET/PUT /profile/:studyId/:pid`: cosmetic boat design only.
- **Allocation ledger:** derived from logs (`svo_paid_item`, `delivery_complete`, `compensation_response`), not a separate write path. Provide `analysis/festival_payouts.py`: assigns each allocator a random other participant (seeded, never self), computes each participant's bonus (own tokens + tokens received + compensation effects), outputs a payout CSV for the recruitment platform.

---

## 11. Visual, audio, accessibility
- Warm evening palette; water reflections; paper lanterns; soft music that is the same everywhere (activities add no extra music for social versions).
- Social and solo spots are equally inviting: same lighting, same framing, same distance from the dock.
- Respect `prefers-reduced-motion`. Full keyboard support: destination list, spot selection, dialog buttons. Same counterbalancing for keyboard order.
- Minimal text; villagers use short lines only in the scheduled moments.

---

## 12. Guardrails
Universal guardrails (GDD Section 6) plus Sections 5.5 and 6.7. Add both to `GUARDRAILS.md` under "Lantern Festival", with a checklist per milestone.

---

## 13. Analysis support (`analysis/compute_metrics.py --module festival`)

### Day 1 (candidate variables; never combined into one score)

| Variable | Definition | Target |
| --- | --- | --- |
| `company_seeking` | social spot starts / activity starts | Gregariousness |
| `group_preference` | group-spot starts / starts where a group spot was available | Gregariousness |
| `contact_initiation` | contacts initiated / initiation opportunities encountered | Friendliness (N cross-loading declared) |
| `invitation_acceptance` | accepted / invitations | Friendliness (A cross-loading declared) |
| `speaking_up` | suggestions / group decisions | Assertiveness (experimental) |
| `group_follow_rate` | followed / group decisions | Gregariousness (exploratory) |
| `gathering_choice`, `finale_crowd` | categorical | Gregariousness |
| `time_near_others` | share of position samples with ≥1 villager within R | Exploratory |
| `time_share_social` vs `solo` vs `quiet` | log-ratio transformed | Gregariousness |
| Covariates | `button_order`, deferred-moment delays, activities visited, customization time | — |

### Day 2

| Variable | Definition | Target |
| --- | --- | --- |
| `svo_angle` | standard SVO angle from the six primary items (formula and category cut-offs TO VERIFY against Murphy et al., 2011) | Altruism / Honesty-Humility |
| `delivery_other_share` | other crates / crates delivered | Altruism |
| Delivery model inputs | one row per menu choice: beneficiary, distance, tokens of chosen and unchosen crates, for a multilevel choice model | Altruism |
| `compensation_amount` (P2) | tokens sent | Sympathy |
| `conflict_*` (P2) | counts of request / retaliate / let go | Cooperation (experimental) |
| Covariates | SVO item order, menu positions | — |

Quality flags: afternoon under 8 min active, > 50% idle, fewer than 6 of 8 scheduled moments encountered, missing `session_end`, sequence gaps.

---

## 14. Acceptance criteria and tests

### Measurement (unit, before world polish)
- Villager schedules are deterministic: same seed + same time → same positions.
- Every scheduled moment fires for every session, wherever the player is; deferral ≤ 20 s and logged.
- Activity configurations are identical in steps, duration (± 5%) and outcome (test per attraction).
- A suggestion in a group decision always determines the destination; no suggestion → seeded random choice after 6 s.
- Invitation and dialog button order counterbalanced and logged; focus starts on the question.
- Opportunity events fire only when the opportunity is on screen; rates use them as denominators.
- SVO payoffs match the data file exactly; paid item chosen by seeded RNG; options never preselected.
- Delivery menus follow the schedule file; self and other crates have identical sailing and feedback (test on the delivery config).
- Day 2 behavior never depends on day 1 data except the cosmetic boat design.
- Modules off → no module UI, no module events.
- Copy scan: no praise words tied to sharing or socializing ("kind", "generous", "friendly", "thank you for helping", "lonely", "alone again"), plus the universal banned-word list.

### Gameplay (Playwright)
- Day 1: a fully solo session (decline all, never initiate, quiet docks) and a fully social session both complete with identical sunset scenes.
- Day 2: a "keep everything" session and a "give everything" session both complete with identical parades; the payout script computes correct bonuses for both.
- Keyboard-only sessions for both days; accessibility scans of map, activity scenes, dialogs, dock.

### Definition of done
As in the other PRDs: tests pass, guardrail checklist, OPEN_QUESTIONS, CHANGELOG.

---

## 15. Milestones

| # | Milestone | Contents | Exit check |
| --- | --- | --- | --- |
| F0 | Scaffold | `apps/festival`, PixiJS + React shell, config, ui-kit consent/debrief, schema stubs, `day` parameter | App boots for both days |
| F1 | Boat and canals | Customization, profile persistence, canal graph, point-and-click and keyboard sailing, docks | Travel-time test passes |
| F2 | Day 1 core (MVP) | Villager schedules, **3 attractions** (Lanterns, Boat pond, Picnic) with matched configurations, invitations, contact initiation, opportunity and position logging | Matching tests pass; playable MVP for feel playtests |
| F3 | Day 1 moments | Group decisions, gathering, sunset finale, quality flags | Day 1 solo and social e2e sessions pass |
| F4 | Day 1 complete | Music, Painting, Railway; 2 quiet docks; analysis day 1 | All day 1 tests pass |
| F5 | Day 2 dock | Token disclosure, SVO manifests from data file, paid-item draw, bonus summary | SVO tests pass |
| F6 | Day 2 deliveries | Menu schedule, trips, rest option, sunset auto-delivery, payout script | Day 2 e2e sessions pass |
| F7 | Polish | Lanterns, water, music, reduced motion, accessibility | Playtest with 5 people per day |
| F8 | Research deployment | Production configs, dry run (10 sessions per day), analysis | Clean metrics tables and payout CSV |
| F9 | P2 modules | Echoes, compensation, conflicts (flags off by default) | Module tests pass |

**Note:** after F2, pause for a short feel playtest (does being alone feel enjoyable? does company feel enjoyable? do players switch naturally?). The MVP's ≈ 6 opportunities are for testing fun, not for scoring.

---

## 16. Open questions (TO VERIFY)
1. Exact SVO primary item payoffs, angle formula and cut-offs (Murphy et al., 2011).
2. Token exchange rate and bonus caps; total budget.
3. Delivery menu schedule (balanced design) and token values.
4. Intro lines for both days; villager lines at scheduled moments.
5. Whether Echoes enter the main study or a later one; recording consent text.
6. Ethics approval for real-money allocations, the honest chance-loss compensation module and recordings.
7. Afternoon length (10 min) and number of scheduled moments after the feasibility pilot.

---

## 17. References
- Fleeson, W., & Gallagher, P. (2009). *Journal of Personality and Social Psychology, 97*(6), 1097–1114.
- Lockwood, P. L., et al. (2017). Prosocial apathy for helping others when effort is required. *Nature Human Behaviour, 1*, 0131.
- Murphy, R. O., Ackermann, K. A., & Handgraaf, M. J. J. (2011). Measuring social value orientation. *Judgment and Decision Making, 6*(8), 771–781.
- Thielmann, I., Spadaro, G., & Balliet, D. (2020). Personality and prosocial behavior: A theoretical framework and meta-analysis. *Psychological Bulletin, 146*(1), 30–90.
- Tse, D. C. K., Lay, J. C., & Nakamura, J. (2021). Autonomy matters. *Social Psychological and Personality Science, 13*, 946–956.
- Zhao, K., Ferguson, E., & Smillie, L. D. (2017). Politeness and compassion differentially predict adherence to fairness norms and interventions against fairness violations in economic games. *Scientific Reports, 7.* (Verify volume and article number.)
- World of Warcraft introversion/extraversion and social compensation study (N = 409), PubMed 28170308.
