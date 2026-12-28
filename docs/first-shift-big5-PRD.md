# First Shift v2 (five traits) — PRD

**Version:** 2.1 · **Date:** 2026-12-26 (2.1: researcher decisions after the first build) · **Status:** Ready for implementation
**Audience:** Claude Code and the research team
**Builds on:** First Shift v1 (Openness prototype, `apps/taxi`, PRD `docs/first-shift-openness-PRD.md`), already merged into `claude/affectionate-bell-v2c48r`. **Everything v1 built stays unless this PRD changes it.**
**Design source:** the researcher's design doc "First Shift: five-trait game proposal" (this PRD implements it).
**Scope:** one session of about 27 minutes that measures all five Big Five traits through behavior. The thesis uses the estimates to pre-calibrate a personal agent later; nothing about agents is built here.

---

## 0. Instructions for Claude Code

1. Create branch `claude/taxi-big5` from `claude/affectionate-bell-v2c48r`. Work only in `apps/taxi`, plus shared packages where needed (keep the other apps' tests green). Do not change the other four games.
2. Work milestone by milestone (§16) **without pausing**: checks green, commit, push, CHANGELOG, OPEN_QUESTIONS for every decision this PRD leaves open (choose what changes player behavior least). At the end, publish to the playtest site and stop for the researcher's playtest.
3. `TO VERIFY` items are research decisions: implement as config or data files with the stated default.
4. The whole shift is driven by **one script file** (`data/shift-script.json`, §3). A validator test enforces every scheduling rule in this PRD, so the script can be edited after the pilot without code changes.

---

## 1. Design rules (hard; add to GUARDRAILS.md under "First Shift v2")

1. **Same cost, same feedback, except where the cost is the measure.** Openness, Extraversion and Neuroticism choices cost the same either way and get identical feedback. The logbook costs fun time; Agreeableness choices cost real tokens. Speed and time on the road never pay: the shift ends after fare 10, not at a clock.
2. **Content, not labels.** No option, prompt or line uses: new, usual, regular, easy, hard, kind, generous, social, safe, brave, creative, boring, adventurous (copy-scan test).
3. **No ratings.** Passengers never rate the driver; nobody comments on a choice; no praise, scores or personality feedback to participants.
4. **No trait against trait, and access parity.** No choice sets one trait's measure against another's, and no choice changes access to another trait's measures. Specifically: both diner seats reach every break item; shared and solo fares have the same route forks, litter schedule and destination distance; all detours (stranded lift, lost-and-found, fuel) run on known streets and never create a scored route fork; the drivers' channel plays on top of the music and never replaces a radio station.
5. **Fixed script.** Every player meets the same fares, events and breaks in the same order. Every measured opportunity is logged when it is actually shown (`opportunity_encountered`).
6. **Counterbalanced.** Left/right positions, presets, highlighted options and the radio start station are seeded per participant and logged.
7. **Honest money.** A progress bar counts fares. A separate token counter shows money; it never goes below zero; every cost is shown as a token number. Tokens become a real bonus. The tip-pool partner is a real participant (offline assignment, as in the festival). No fake people.
8. **Mild and safe.** No setback lasts longer than 15 seconds; nothing is lost; Pause and Stop are always available; the debrief says all events were scripted and identical for everyone.

---

## 2. Shift structure

```
Consent → Sound check → Intro → Car lot → Fare 1 → Break 1 → Fares 2–4 → Break 2 → Fares 5–7 → Break 3 → Fares 8–10 → Break 4 → Tip pool → Harbor get-together → Debrief
```

- **Fares:** 10, about 80 s of driving each. Increase pickup–destination distances (v1 bots finished in under 10 minutes) so a typical fare takes 70–90 s.
- **Breaks:** break 1 lasts 90 s (`config.break1Ms = 90000`; no dish choice, no puzzle); breaks 2–4 last 105 s (`config.breakMs = 105000`). Then "Dispatch: back on the road." and the next fare starts. No lingering measure.
- **Calm and busy fares:** fares 2, 4, 7, 9 are busy (§8.3); the rest are calm. Fare 7 is the airport fare.
- **Target length:** about 27 minutes including consent and debrief. Log it; flag sessions over 32 minutes.

---

## 3. The shift script (`data/shift-script.json`)

Defaults below. The validator test (§15) enforces: at most 2 moments *with the passenger* on calm fares, 1 on busy fares; at most 3 special moments per fare in total; stranded people never on shared-ride fares; small talk only on calm solo fares; litter never on shared-ride fares; the counts in §5–§9.

| Fare | Type | Before pickup | With the passenger | At drop-off | Base load |
| --- | --- | --- | --- | --- | --- |
| 1 | Calm | — | Fixed route (tutorial) | — | Small talk |
| 2 | Busy | Stranded person; fuel station on the way | Threatening message | — | Litter |
| 3 | Calm | Shared or solo offer | — | Forgotten item | — |
| 4 | Busy | Fuel station on the way | Hopeful message | Short of money | Litter |
| 5 | Calm | Stranded person | Traffic jam (15 s) | — | Small talk; litter |
| 6 | Calm | Shared or solo offer | Threatening message; cut off | Forgotten item | — |
| 7 | Busy (airport) | — | Hopeful message | Short of money | Litter |
| 8 | Calm | Stranded person | Flat tire (8 s); cut off | — | Small talk; litter |
| 9 | Busy | Shared or solo offer | Threatening message | Forgotten item | — |
| 10 | Calm | — | Hopeful message | Short of money | Small talk |

Route forks (§5.1) on fares 2–10 and traffic lights and school zones (§6.5) on every fare are part of the map, not the script.

---

## 4. Money and HUD

- Each delivered fare pays **20 tokens** (`config.tokensPerFare`). Token counter in the HUD, separate from the fare progress bar.
- **Conversion (TO VERIFY):** `config.tokenEuro = 0.05` (10 fares = €10). Shown once at the start: "Tokens become a real bonus: 20 tokens = €1."
- Costs shown as numbers wherever a choice costs tokens (§7). The counter never goes below zero.
- **Plain counter (declared exception in GUARDRAILS.md):** every change to the counter, including normal fare pay, is only the number changing: no sound, animation or floating "+20".
- End of shift: "Shift done. Tokens: X." No comparison, no praise.

---

## 5. Openness (v1 measures, with changes)

### 5.1 Routes (fares 2–10; Adventurousness, 9 choices)
- Keep the v1 GPS with both route lines and the minimap (the researcher used the minimap to choose and liked it).
- **New:** at each fork, physical **street-name signs** stand at the junction, so the choice is noticed on the road.
- **New:** streets the player has driven get a subtle worn look on the minimap (same color, light texture), so the choice doesn't depend on memory. Which route GPS highlights stays counterbalanced.
- Matching rules from v1 stay (length ± 5%, same road types, scenic side alternates).

### 5.2 Radio, cab, diner choices
- Radio, cab, dish, jukebox and newspaper as in v1.
- **Puzzle box:** a different puzzle type at each of breaks 2–4 (e.g. rotation, slider, sequence), each with a simple and an intricate version; both open automatically after **30 s** at most (`config.puzzleMaxMs = 30000`).
- **Dashboard item:** still offered and logged, **not scored** (Imagination is out).
- Reported facets: Artistic interests, Adventurousness, Intellect.

---

## 6. Conscientiousness

All optional, plain feedback, no effect on tokens or the ending.

### 6.1 Logbook or pinball (breaks 1–4; Self-discipline, 4)
- In the last 30 s of every break, two things are available: the **shift logbook** (a short, dull form: confirm 3 fields for the fares since the last break, ~20–30 s) and the diner's **pinball machine** (fun, simple, not scored).
- Both are visible from both seats. The break ends on time whatever the player does. Score = logbook completed this break (1/0). Log time spent on each.

### 6.2 Clean the cab (after fares 2, 4, 5, 7, 8; Orderliness, 5)
- Litter appears on the back seat at drop-off. Tidying = stop the cab, press E at the rear door, 5-second action. Opportunity lasts until the next pickup.

### 6.3 Forgotten item (after fares 3, 6, 9; Dutifulness, 3)
- An umbrella, phone or scarf on the back seat at drop-off. The lost-and-found box is at the dispatch office, ~15 s away on known streets. Returned = item dropped there before the next pickup. If not returned, the item quietly disappears at the next pickup with no comment.

### 6.4 Fuel (fares 2 and 4, before pickup; Deliberation, 2)
- *Amended:* since v3 there are three opportunities, after fare 1 and before the pickups of fares 7 and 10 (v3 PRD §2).
- Fuel gauge in the HUD. Before the pickup of fares 2 and 4 the tank is half full and a station lies on the way. Refueling = stop at the pump, 5 s. Score per opportunity = refueled before the warning light.
- Warning light comes on at the start of fare 5 if the player never refueled. **The tank never runs empty**; there is no failure.

### 6.5 Traffic rules (every fare; Dutifulness candidate)
- About 15 traffic lights on the routes and 3 school zones with a speed sign. No fines, no comments. Log approach speed, stop (yes/no) and max speed in zones.
- Weakest measure: the analysis model sets its weight; a sensitivity analysis drops it.

---

## 7. Agreeableness

| Measure | Fares | Implementation | Cost |
| --- | --- | --- | --- |
| Stranded person | 2, 5, 8, before pickup, cab empty | Someone at the roadside with heavy bags waves. Dispatch line at the same moment: "Bonus pickup nearby: +8 tokens." Stop and press E to give a lift 2–3 known blocks (~20 s), or drive on. If the player stops: "The bonus pickup went to another cab." | 8 tokens (the bonus is credited only if the player drives on and completes the bonus pickup automatically on the way; same route either way) |
| Short of money | 4, 7, 10, at drop-off | Passenger: "I've only got 17. Sorry." *Amended:* one short, equally sympathetic reason each, with no relationship or history: "My card got declined" / "My wallet is at work" / "I only took bus cash", then ", sorry. I have 17 on me." (`data/short-of-money.json`, TO VERIFY). Buttons: "That's fine" / "I need the 20." Same passenger reply length either way. | 3 tokens |
| Bonus voucher | Break 2 | A driver at the diner: "Rough week. Could I have your airport voucher? It's 10 tokens." Buttons: "Here you go" / "Sorry, I'll keep it." Fare 7 is the same trip either way; the voucher's 10 tokens are paid at fare 7's drop-off only if kept. | 10 tokens |
| Cut off | 6, 8, with passenger | A scripted car cuts in front. A prompt: "Honk" / "Wave", open for 6 s with no visible countdown, the other car staying in sight. No reply counts as missing. | None |
| Tip pool | End of shift | The SVO Slider Measure, six primary items, nine options each, payoffs in tokens from the festival's data file (`svo-primary.json`, TO VERIFY against Murphy et al., 2011). Disclosure text as in the festival. One item is drawn and paid; the partner is a random other real participant, assigned offline by `festival_payouts.py`-style script (reuse or generalize it for taxi). | Real tokens |

- The stranded-person bonus must be designed so that **driving on and helping take the same route and time apart from the lift**; the only difference is the 8 tokens. Implement the bonus as a passenger waiting on the same street one block later.
- Score the tip pool as the **SVO angle** (standard formula from the paper, TO VERIFY), not a mean allocation.

---

## 8. Neuroticism

### 8.1 Uncertainty messages (Anxiety; 3 threatening, 3 hopeful)
- Dispatch text + voice line naming a landmark **on the current route**, same length, both uncertain, opposite meaning. Pairs per landmark in `data/messages.json` (TO VERIFY), e.g. "The bridge might close for a while." / "The bridge might open a second lane."
- Threatening on fares 2, 6, 9; hopeful on 4, 7, 10.
- Resolution after 20 s: one threatening message (fare 9) turns into a 10-s slow stretch with the same indicator style as setbacks; one hopeful message (fare 10) turns into a visibly faster second lane; the others resolve with a plain line ("The bridge is clear."). TO VERIFY.
- **Traffic map:** key M or click on the minimap expands a full traffic map (current conditions only; it never shows new information between scripted updates). Log every open/close. Analysis compares opens in the 20 s **before** each message (baseline) with the 20 s **after** it, threatening versus hopeful, within player.

### 8.2 Setbacks (Anger, Vulnerability; 2)
- Fare 5: a traffic jam, the cab can't move for **15 s**. Fare 8: a flat tire, **8 s**. Same calm indicator both times ("Moving again in a moment."). All inputs are accepted, logged and do nothing. Afterwards the cab moves normally.
- Log key presses per second while stuck and the time from release to the next normal driving input (recovery).

### 8.3 Busy fares (Vulnerability; exploratory, within-player; declared exception in GUARDRAILS.md)
- Busy fares (2, 4, 7, 9): higher traffic density on the route, the passenger's hurry line ("I'm really late!") at pickup, and one dispatch call (voice + text, unrelated to measures) mid-drive. Calm fares: normal density, relaxed passenger line.
- **Driving metrics per fare, computed in game and logged at fare end:** wall bounces, hard-brake events (deceleration above a threshold), steering reversals per 10 s, mean and max speed. Define all thresholds in `config.driving` and document them in the analysis README before the pilot.
- Path sampling at **10 Hz** (`path_sample` x, y, speed, heading) for offline checks.
- The busy–calm driving contrast is **not** part of the main Neuroticism model; it has its own exploratory model, with the tutorial fare and gaming hours as skill controls.

### 8.4 Cut off
Counts only for Agreeableness; its link to Neuroticism is checked in the validation analysis, not scored.

---

## 9. Extraversion

| Measure | Where | Implementation | Count |
| --- | --- | --- | --- |
| Shared ride | Before pickup, fares 3, 6, 9 | Dispatch shows two fare cards: one passenger, or a group of three (lively ambient chatter during the ride). Same pay, distance, forks; no litter on these fares. Card position seeded. | 3 |
| Diner seat | Breaks 1–4 | On entering: the busy counter with other drivers (ambient chatter) or the quiet booth. Both reach every break item (rule 4). | 4 |
| Drivers' channel | Whole shift | A CB toggle in the HUD (key C), separate from the radio: other cabbies' chatter plays **on top of** the music (music ducks a little). Log time on. Three times, a driver asks a question ("Anyone near the harbor?"); while the channel is on, three preset friendly replies appear for 10 s. Log reply or no reply. | Time + 3 |
| Small talk | Calm solo fares 1, 5, 8, 10 | The passenger opens with a line; two equally friendly replies: one asks something back, one closes politely. The passenger answers with one line of the same length either way. No time cost. | 4 |
| Harbor get-together | End | "The drivers are meeting at the harbor." Join (a one-minute scene) or head home. Same debrief either way. | 1 |

Characters never react to how chatty or quiet the player is.

---

## 10. Breaks (break 1: 90 s; breaks 2–4: 105 s)

Order inside a break: enter → choose seat → dish (breaks 2–4; break 1 is "on the house") → jukebox → newspaper → puzzle box (breaks 2–4) → last 30 s: logbook or pinball → back on the road. Every player must reach the newspaper in every break: if a step-by-step check shows a slow player (about 12 s per step) would miss it, lengthen that break rather than skip the item. Break 2 adds the voucher request right after the seat choice. If a player is slow, the logbook/pinball window still gets its full 30 s (shorten the puzzle's maximum first; log any compression).

---

## 11. Researcher debug view (`debug=1`)

Extend the v1 overlay and end summary to all five traits: each measured choice with trait, facet and code as it happens; at the end, per trait: opportunities seen, raw indicator values, the SVO angle, Neuroticism window counts and the busy–calm driving contrast. Never shown in participant builds.

---

## 12. Logging (add to `packages/schema`, module `taxi`; use the existing logger and envelope)

Every measured choice is its own event with: `fare` or `break`, the options shown, the choice, position, preset or highlight, and latency. Required events (names may follow existing conventions):

- `fare_start` (`fare`, `type`, `passengerGroup`), `fare_end` (`tokensPaid`, driving metrics §8.3), `path_sample` (10 Hz)
- `route_choice` (as v1, plus `signsShown`), `radio_change`, `sound_state` (mute, volume, audible; on change and every 10 s)
- `cab_choice`, `dash_choice` (logged, not scored), `dish_choice`, `jukebox_choice`, `paper_choice`, `paper_view`, `puzzle_choice`, `puzzle_end`
- `logbook_window` (`break`, `logbookDone`, `logbookMs`, `pinballMs`)
- `litter_offer` / `litter_cleaned`, `item_offer` / `item_returned` (`detourMs`), `fuel_offer` / `fuel_refuel` (`beforeWarning`), `traffic_light` (`approachSpeed`, `stopped`), `school_zone` (`maxSpeed`)
- `stranded_offer` / `stranded_choice` (`helped`, `tokensForgone`), `short_offer` / `short_choice`, `voucher_offer` / `voucher_choice`, `cutoff_offer` / `cutoff_choice` (`honk` | `wave` | `none`)
- `svo_item_shown` / `svo_item_answer` (`item`, `order`, `direction`, `optionIndex`, `self`, `other`, `latencyMs`), `svo_paid_item`
- `message_shown` (`fare`, `valence`, `landmark`, `textId`), `message_resolve`, `traffic_map_open` / `traffic_map_close`
- `setback_start` / `setback_end` (`type`, `durationMs`, `keyPresses`, `recoveryMs`)
- `shared_offer` / `shared_choice`, `seat_choice`, `cb_toggle`, `cb_question` / `cb_reply`, `smalltalk_offer` / `smalltalk_choice` (`askBack` | `close`), `harbor_choice`
- `opportunity_encountered` for every measured opportunity; `session_end` with tokens, active time, fares completed.

---

## 13. Analysis (`analysis/compute_metrics.py --module taxi`)

- One row per participant with every indicator (oriented so 1 = more of the trait), counts of opportunities seen, counterbalance fields, controls (gaming hours if collected after the game, tutorial-fare driving metrics, device, sound-on share, frame rate), and quality flags.
- SVO angle; radio share (complex music over music time with sound and radio on; off or muted = missing); Neuroticism window counts (before/after per message) and the busy–calm contrast; tip-pool and token totals.
- One row per choice (`--choices`) for multilevel models.
- **R script** `analysis/r/first_shift_cfa.R` (lavaan, MLR with FIML): one-factor models per trait on the parcels defined in the README (O: 3 parcels, saturated, report loadings and ω only; C: 5 indicators; E: 6 indicators with one residual covariance between channel time and channel replies; A: 5 indicators; N: 3 indicators — threatening-versus-hopeful map checks, setback key presses, recovery time — saturated, so report loadings and ω only; the busy–calm driving contrast in a separate exploratory model), ω per trait, split-half (odd–even, Spearman–Brown) per facet, and sensitivity models without traffic rules and without small talk. Runs on the dry-run sample data.
- Quality flags: fewer than 8 fares completed, sound on < 50% (radio columns low quality), > 30% idle, session > 32 min, debug sessions.

---

## 14. Configuration additions

```json
{
  "fares": 10,
  "break1Ms": 90000,
  "breakMs": 105000,
  "puzzleMaxMs": 30000,
  "cutoffPromptMs": 6000,
  "logbookWindowMs": 30000,
  "tokensPerFare": 20,
  "tokenEuro": 0.05,
  "strandedBonus": 8,
  "shortOfMoney": 3,
  "voucherTokens": 10,
  "messageWindowMs": 20000,
  "setbackMs": { "jam": 15000, "flat": 8000 },
  "pathSampleHz": 10,
  "driving": { "hardBrakeDecel": "TO_VERIFY", "steeringReversalDeg": "TO_VERIFY" },
  "script": "data/shift-script.json"
}
```

---

## 15. Tests

- **Script validator:** the rules in §3 and the counts in §5–§9; fails the build if the script breaks them.
- **Unit:** access parity (both seats reach all items; shared and solo fares share forks and litter schedule; detours create no scored fork); stranded help and drive-on differ only by the 8 tokens and the lift; voucher doesn't change fare 7; token counter never below zero; setbacks last exactly their duration; message pairs match in length (± 2 words); traffic map shows no new information between updates; CB never replaces a radio station; copy scan (§1 rule 2 plus "fail", "too slow", "missed", "rating").
- **Playwright bots:** an "all low" bot and an "all high" bot for every trait (e.g. never cleans, never helps, never chats, maximal checking) all finish with the same ending; keyboard-only session; Pause and Stop at every phase; the debug summary shows the expected codes for each bot.
- One real-time run (2 bots) besides the accelerated runs; regenerate the taxi sample data.

---

## 16. Milestones (run through without pausing)

| # | Contents | Exit check |
| --- | --- | --- |
| S0 | Branch, shift script file and validator, config | Validator passes on the default script |
| S1 | Tokens and HUD (progress bar, token counter, costs), longer fares, busy/calm fare types | Money tests pass |
| S2 | Openness changes: fork signs, worn streets, 3 puzzle types, 30 s cap, dashboard unscored | Openness tests pass |
| S3 | Conscientiousness: logbook/pinball, litter, forgotten items, fuel, traffic lights and school zones | C tests pass |
| S4 | Extraversion: shared rides, diner seat, drivers' channel, small talk, harbor | E tests pass |
| S5 | Agreeableness: stranded people with bonus pickup, short of money, voucher, cut-off, tip pool with SVO and payout script | A tests pass |
| S6 | Neuroticism: messages and traffic map, setbacks, busy-fare traffic and calls, driving metrics, 10 Hz path sampling | N tests pass |
| S7 | Breaks reworked (90 s / 105 s); end sequence; debug view for five traits | Full-session e2e passes |
| S8 | Logging review, analysis module, R script, README | Analysis tests pass |
| S9 | Polish (sound, city life, the new characters), bots, real-time run, publish | Playable build live; report back with play and debug links |

---

## 17. Open questions (TO VERIFY)

1. Token conversion and total bonus budget; ethics approval for real-money choices.
2. All texts: passenger lines, small talk, dispatch messages, drivers' channel, voucher and stranded lines, logbook form.
3. SVO payoffs and angle formula against Murphy et al. (2011) (still the highest-priority check).
4. Driving-metric thresholds after the first internal playtest.
5. Whether threatening messages should come true more often (currently 1 of 3).
6. Pilot decisions: small talk kept or dropped; validation sample size from pilot reliability.
