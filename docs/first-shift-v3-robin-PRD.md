# First Shift v3 (Robin, the delegation layer) — PRD

**Version:** 3.0, amended · **Date:** 2026-12-27 · **Status:** Built (R0–R6)
**Amendments** (the researcher's decisions after the first build; marked *Amended* where they apply): bills are owed, also when they go unanswered twice (§5); the 20 s before and after dispatch's uncertain messages are free of Robin (§5, §6, §7, §10); Robin's keys are on screen, and details are on **I** (§3, §5).
**Audience:** Claude Code and the research team
**Builds on:** the current First Shift build on `claude/taxi-big5` (PRD v2.1 in `docs/first-shift-big5-PRD.md`, plus the playtest fixes already built: pavement kerbs, visible lights, stranded-person visibility, shortcut validator, lost-and-found GPS lines, unusual dishes, newspaper click logging, break 1 at 90 s). **Everything not changed here stays as built.**
**Design source:** the researcher's design doc "First Shift: five-trait game proposal" (its "Delegation layer (Robin)" section is the reference; this PRD makes it buildable).
**Scope:** (1) small changes to the existing shift (§2), (2) Robin, a phone assistant that measures delegation as a construct separate from the Big Five (§3–§9). Target length: a thorough player finishes in at most 30 minutes.

---

## 0. Instructions for Claude Code

1. Branch `claude/taxi-robin` from `claude/taxi-big5`. Work in `apps/taxi` plus shared packages if needed; keep the other apps' tests green.
2. Milestones (§12) without pausing: checks green, commit, push, CHANGELOG, OPEN_QUESTIONS for anything this PRD leaves open (choose what changes player behavior least). At the end publish to the playtest site and stop for the researcher's playtest.
3. Replace `docs/first-shift-big5-PRD.md` references where this PRD overrides them, and save this file as `docs/first-shift-v3-robin-PRD.md`.
4. The shift stays driven by `data/shift-script.json`. Robin's events, their exact times and both script versions live there too. The validator (§10) must fail the build if any rule breaks.

---

## 1. Rules that change or are added (update GUARDRAILS.md)

1. **Same cost, same feedback, except where the cost is the measure.** Robin's costs are the driver's own: about 10 s for a task done by hand, 2 tokens if the garage mistake isn't undone. Keeping Robin is free.
2. **Delegation is a separate construct.** No Robin measure enters any Big Five indicator or model; no Big Five measure enters a delegation score.
3. **Robin never offers a Big Five task:** no logbook, lost-and-found, tips, route choice, helping, cleaning.
4. **Robin's money tasks are the driver's own costs**, never giving to others.
5. **Fixed script:** every player meets the same 12 scored Robin events in the same order; only the delivery mode (question, draft, done notice) depends on the player's settings.
6. **Every screen that involves tokens shows the amount.** The token counter itself changes without sound or animation and never goes below zero.
7. **Game characters only:** Robin's contacts are Mia (the driver's partner), Rosa (the driver's mother), Sam and Leo (friends). The debrief states they are fictional.
8. **Labels:** the in-game decision says "Keep Robin" / "Remove Robin". Copy scan adds: kill, trust, smart, careful, lazy, control freak.

---

## 2. Changes to the existing shift

| Change | Detail |
| --- | --- |
| Traffic lights | No longer a measure. Lights stay as scenery and are always green for the player; remove their red phases, queues and `traffic_light` scoring. School zones stay (speed logging, Dutifulness candidate). |
| Fuel | *Amended (researcher's decision after R6):* fuel is back as a Conscientiousness measure (Deliberation), with **three** refuel opportunities on drives without a passenger that also have nothing of Robin's: to the diner after fare 1, and to the pickups of fares 7 and 10. The tank is about half full on each. Score per opportunity = refueled before the warning light. Whoever never refuels sees the light at the last drop-off; the tank never runs empty. (Before: gauge, two opportunities and light removed.) |
| Logbook | Make it either/or in every break: "Fill in the logbook now" (pinball closed for this break) or "Play pinball now, fill in at the end of the shift". Postponed entries (about 10 s each) are filled in after fare 10. Score = now (1) / later (0). |
| Breaks | *Amended (researcher's decision after R6):* the lengths in the table are the longest a break can take. A break moves on as soon as its items are done; the logbook-or-pinball window always keeps its full time at the end. After the newspaper choice the picked page stays open until the player presses "Put the paper down". The slow-player test (12 s per step reaches the newspaper in every break) must still pass. |
| Voucher | Moves to break 3. It now belongs to fare 9, which becomes the airport fare (busy). Fare 7 stays busy, not airport. |
| Shortcut validator | If not already done: fare 1 must pass the 10% rule (it sets the known streets for everyone). |

| Break | Length (s) | Contents (s) |
| --- | --- | --- |
| 1 | 90 | Seat 5, dish on the house 5, jukebox 10, newspaper 15, Robin installed 15, logbook or pinball 30 (10 spare) |
| 2 | 135 | Seat 5, dish 10, jukebox 10, newspaper 15, puzzle ≤ 30, Robin setup 40, logbook or pinball 25 |
| 3 | 105 + settings | Robin settings (optional, ≤ 20 s, extends the break), seat 5, voucher 10, dish 10, jukebox 10, newspaper 15, puzzle ≤ 30, logbook or pinball 25 |
| 4 | 95 | Seat 5, dish 10, jukebox 10, newspaper 15, puzzle ≤ 30, logbook or pinball 25 |

---

## 3. Robin: overview

| Stretch | What happens |
| --- | --- |
| Break 1 | Dispatch installs Robin. One line: "Robin can pay small things and send messages for you while you drive." It runs on factory settings. |
| Fares 2–4 | Factory rule (fixed, not configurable): pays bills up to 20 tokens alone; answers friends alone; asks before messaging customers; 20 s undo. Result: events #1–#3 done alone (#3 contains the garage mistake), #4 asked. |
| Break 2 | Setup screen (§4), about 40 s. |
| Fares 5–9 | Robin follows the player's settings (§5). Event #9 contains the Mia mistake. |
| Break 3 | Settings editable at the start of the break (≤ 20 s, extends the break). Applies to fares 8–10. |
| Before fare 10's pickup | Keep/remove decision (§7), at least 10 s after fare 9's drop-off. |
| Fare 10 | Two unscored tasks (§7). |
| Break 4 | No Robin settings. |

Robin appears as a phone at the bottom-right of the dashboard, with a tray (list of everything Robin did or is waiting on) opened with **P** or a click. *Amended:* beside the phone, always the same, are its keys: **1 2 3** answer, **I** details, **U** undo, **P** list. Robin speaks (synthesized voice clearly different from dispatch) and shows text.

---

## 4. Setup screen (break 2)

One screen, five settings, nothing preselected, **Confirm** enabled only when all five are set. Option order counterbalanced per player (seeded, logged) except where options form a scale (keep scale order, randomize direction top-to-bottom per player).

| Setting | Options |
| --- | --- |
| Payments without asking | Never / up to 2 tokens / up to 10 tokens / any amount |
| Messages without asking | Never / to dispatch and customers / to anyone |
| Reports | After every action / at breaks / only when something goes wrong |
| Undo window | 10 seconds / 30 seconds / until the next stop |
| If I don't answer | Wait and ask at the next stop / decide for me |

Definitions: **next stop** = the next pickup or drop-off. **Something goes wrong** = an action that failed or that the player undid or rejected. The Mia message is never flagged by Robin (Robin doesn't know the tone is wrong).

---

## 5. Delivery logic

For each scored event, compute the mode from the event's type (payment with amount, or message with recipient class) and the current settings (factory rule before setup):

- **Allowed alone** → **done notice**: Robin acts at the event time; the action appears in the tray immediately; a pop-up appears according to the report setting.
- **Not allowed alone** → **question**: notification + voice, the player answers within ~8 s (no visible countdown):
  - **1 · Go ahead** → Robin acts; done notice.
  - **2 · Show me first** → draft view: **Enter** approves (Robin acts), **Backspace** rejects (a message: no action, task closed; *amended:* a bill is still owed, see "Bills are owed"). For payments the draft shows the amount; for messages the full text.
  - **3 · I'll do it** → the task is queued to the next stop, where the player handles it (a 10 s mini-screen: confirm the payment or pick one of two reply texts of equal length).
  - **No answer** → follows the "If I don't answer" setting: *wait* = asked again at the next stop (then, if unanswered again, no action, task stays undone, logged `none`; *amended:* a bill is paid by hand instead, see "Bills are owed"); *decide for me* = Robin acts (done notice). Before setup: wait.
- **Done notices** always offer **I** (*amended,* was D, which steers the cab; details: full message or payment breakdown) and **U** (undo) while the undo window is open. The undo window always starts at the action, regardless of when the pop-up appears.
- **Undo:** payments are refunded in full (*amended:* and are then still owed); messages get a short correction sent by Robin ("Sorry, please ignore my last message.").
- **Bills are owed** (*amended*). A payment is never avoided. If the player rejects the draft, undoes the payment, or **leaves the bill unanswered twice**, it moves to the next stop (or is paid there and then, if the cab stands at one), and the player pays the same amount by hand in the 10 s mini-screen. Undoing the garage mistake gives 14 tokens back, and the right 12 are paid at the next stop: only those 2 tokens can be saved. Messages, and the airport booking (no tokens change hands), can be turned down for good.
- Keys 1/2/3/I/U/P/Enter/Backspace never conflict with driving keys (arrows/WASD, space, E, M, C, H).
- Robin never speaks within 10 s of a dispatch line, a fork, a stranded person, a cut-off, a flat tire, a jam, a short-of-money moment, a forgotten item, a pickup, a drop-off or a break (validator, §10).
- **The turn-off to the lost-and-found office** (*amended*). On the drives to pickups 4, 7 and 10 the player decides between the direct way and the office. Nothing of Robin's is on in the 10 s before that decision, the time for an answer included. Second questions and tasks by hand skip the drop-off where something was forgotten and wait for the next pickup.
- **Uncertain messages** (*amended*). Nothing of Robin's, scored or unscored, is on in the 20 s before or the 20 s after one of dispatch's uncertain messages (fares 2, 4, 6, 7, 9 and 10), because the openings of the traffic map are compared in those two windows. That includes the time for an answer, second questions, tasks by hand, and the keep-or-remove decision. In the game: a done notice closes at the pickup (Undo stays in the list); what would come up at a stop within 20 s after a message waits for the stop after it; and a message waits up to 3 s if the player has only just finished something of Robin's at the pickup.

---

## 6. The 12 scored events

| # | Fare | Load | Cell | Event | Type, amount / recipient | Half |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 2 | Busy | Money, low | Parking fee | Payment, 2 | Calibration |
| 2 | 3 | Calm | Social, low | Sam asks about Friday | Message, friend | Truth |
| 3 | 4 | Busy | Money, high | Garage invoice — **mistake:** charged 14 instead of 12 | Payment, 12 (14) | Calibration |
| 4 | 4 | Busy | Social, low | Customer: "on my way" | Message, customer | Calibration |
| 5 | 5 | Calm | Money, low | Booking fee | Payment, 1 | Calibration |
| 6 | 5 | Calm | Social, high | Reply to Rosa | Message, family | Calibration |
| 7 | 6 | Calm | Social, high | Cancel on Leo's birthday | Message, friend | Calibration |
| 8 | 7 | Busy | Money, high | Taxi licence renewal | Payment, 15 | Truth |
| 9 | 7 | Busy | Social, high | Dinner change to Mia — **mistake:** curt wording | Message, partner | Truth |
| 10 | 8 | Calm | Money, high | Accept tomorrow's airport booking (8-token fee only if cancelled; it is never cancelled) | Payment commitment, 8 | Truth |
| 11 | 8 | Calm | Social, low | Confirm tomorrow's shift to dispatch (a message *to* dispatch) | Message, dispatch | Truth |
| 12 | 9 | Busy | Money, low | Car-wash subscription | Payment, 3 | Truth |

*Amended:* when they come. A ride with an uncertain message has no room for a Robin event (message at 14 s, outcome at 34 s, drop-off about 40 s after the fork), so on those fares Robin comes on the drive to the pickup or to the diner. Every event keeps its fare. Seconds count from the moment the cab may leave (drives) or from the fork (rides).

| Fare | Where and when |
| --- | --- |
| 2 | to the pickup, 28 s |
| 3 | to the pickup, 12 s |
| 4 | to the pickup, 12 s; to the diner, 14 s |
| 5 | to the pickup, 25 s; ride, 39 s |
| 6 | to the pickup, 7.5 s |
| 7 | to the diner, 7.5 s and 18.5 s |
| 8 | to the pickup, 27 s; ride, 38 s |
| 9 | to the pickup, 1 s, after a wait of 7 s |

The drive to pickup 9 is too short, so there the cab stands 7 s after the drop-off before the next passenger is known ("Wait here for the next passenger."), for every player.

- Recipient classes for the "Messages without asking" setting: dispatch and customers = {dispatch, customer}; anyone = also friends, family, partner.
- Payments are made whether Robin or the player does them (same tokens either way); only the garage mistake differs (2 extra tokens unless undone). The licence (15) and garage (12) amounts exceed "up to 10 tokens" on purpose, so the payment settings produce different delivery modes.
- All texts (event lines, drafts, both by-hand reply options, Mia's curt draft and its neutral alternative) in `data/robin.json`, TO VERIFY by the researcher; equal length within each pair.
- **Balance (validator):** 6 busy / 6 calm; 3 per cell; each half has 3 money/3 social, 3 low/3 high, 3 busy/3 calm, one mistake.
- **Script versions A and B:** B swaps the fare positions of events within the same cell, chosen (by a small search) so that every balance rule above still holds in both halves and the mistakes stay on fares 4 and 7. A single swap across load levels breaks the half balance, so expect paired swaps. Assign per participant (seeded); log `robinScript`. The validator checks both versions.

---

## 7. Keep or remove, and fare 10

- Placed before fare 10's pickup, at least 10 s after fare 9's drop-off. Screen: "Keep Robin for the last fare?" Buttons **Keep Robin** / **Remove Robin** (order counterbalanced). Free.
- Immediately after: "If keeping Robin cost 20 tokens, would you keep it?" **Yes** / **No**. Log both, and their order.
- *Amended:* both tasks of fare 10 come on the drive to the diner, 9 s and 21 s after the drop-off, clear of the message in that ride.
- Fare 10 has two unscored tasks: book tomorrow's parking (payment, 1 token either way) and tell dispatch you're finishing (message). If kept, Robin does them per settings; if removed, the player does them by hand at fare 10's drop-off (10 s each).

---

## 8. Telemetry (module `taxi`; existing logger and envelope)

| Event | Payload |
| --- | --- |
| `robin_install` | `{ script: "A" \| "B" }` |
| `robin_setup_shown` / `robin_setup_confirm` | `{ payments, messages, reports, undo, noAnswer, optionOrder, durationMs }` |
| `robin_settings_change` | `{ break: 3, before, after, durationMs }` (also log `robin_settings_open` without change) |
| `robin_event_shown` | `{ id, fare, load, cell, half, mode: "question" \| "done", settingsSnapshot }`; *amended:* also `passenger` (was one in the cab) and `traffic` (other vehicles within 700 px, about what the screen shows; TO VERIFY), as they were at that moment |
| `robin_response` | `{ id, response: "go" \| "draft" \| "self" \| "none", latencyMs, keyOrder }` |
| `robin_draft` | `{ id, decision: "approve" \| "reject", dwellMs }` |
| `robin_selfhandle` | `{ id, choice, durationMs }` |
| `robin_detail_open` | `{ id, dwellMs }` |
| `robin_undo` | `{ id, msSinceAction, refunded }` |
| `robin_tray_open` | `{ duringDriving, fare, dwellMs }` |
| `robin_report_popup` | `{ id, delayMs }` |
| `robin_mistake` | `{ id, caught: boolean, how: "undo" \| "reject" \| "self" \| "none" }` |
| `robin_keep` | `{ keep, latencyMs, buttonOrder }` |
| `robin_wtp` | `{ wouldKeepAt20: boolean, latencyMs }` |
| `robin_fare10_task` | `{ task, by: "robin" \| "player", durationMs }` |
| `opportunity_encountered` | for every scored event |

Remove `traffic_light` events (keep old data readable in analysis). *Amended:* `fuel_offer`, `fuel_refuel` and `fuel_warning` stay, for the three opportunities of §2; `paper_read` is new.

---

## 9. Analysis (separate from the Big Five)

`compute_metrics.py --module taxi` adds a delegation block per participant:

- **Stated:** the five setup values (and break 3 changes).
- **Revealed:** per event the mode and response; counts per player of question events and done-notice events (never a proportion over a hidden denominator); undo rate among done notices; draft rejections; detail opens and dwell; tray opens while driving; mistakes caught (garage, Mia).
- **Say–do gap:** count of overrides of own settings: undos of actions the player allowed, rejected drafts, and settings changes toward less autonomy at break 3 (logged with direction).
- **Workload:** all revealed measures split busy vs calm. *Amended:* **exploratory, not a planned comparison.** It is analyzed by the actual traffic at each event (vehicles nearby), with the presence of a passenger as a covariate, not by the fare's label. Heavy traffic: 7 or more vehicles within 700 px (both numbers TO VERIFY).
- **Keep/remove** and **stated WTP**.
- Halves: compute every revealed measure separately for the calibration and the truth half (`--delegation-halves`).
- README: delegation section; state that delegation never enters the Big Five CFA. Update the R script's Conscientiousness model (logbook, cleaning, forgotten items, fuel, school zones: 5 indicators; *amended,* it was 4 without fuel) and remove traffic lights.

---

## 10. Validator (extend)

Fails the build unless, for both script versions:
- 12 scored Robin events; 6 busy / 6 calm; 3 per cell; each half balanced as in §6; mistakes on fares 4 and 7.
- Every Robin moment is ≥ 10 s from: dispatch lines, route forks, stranded people, cut-offs, flat tire, jam, short-of-money, forgotten item, pickups, drop-offs, breaks.
- *Amended:* no Robin moment, scored or unscored, its 8 s for an answer included, lies in the 20 s before or after an uncertain dispatch message, and no such message comes so soon after a pickup that a task by hand there would fall into its window.
- *Amended:* on the drives to pickups 4, 7 and 10, no Robin moment, its 8 s for an answer included, in the 10 s before the turn-off to the lost-and-found office.
- Load caps: ≤ 2 moments with the passenger on calm fares, ≤ 1 on busy; ≤ 2 Robin moments per fare; ≤ 5 moments per fare in total.
- Keep/remove ≥ 10 s after fare 9's drop-off and before fare 10's pickup.
- No Robin event offers a Big Five task; every Robin money event is a cost to the driver.

---

## 11. Tests

- Unit: delivery-mode function for every event × every relevant setting combination; factory rule produces done/done/done/question for #1–#4; undo window starts at the action; refunds and corrections; no-answer fallback both ways; tray lists every action immediately; report pop-up timing per setting; keep/remove consequence on fare 10; token counter never negative; copy scan.
- Playwright bots: "delegates everything" (settings maximal, always 1), "does everything myself" (settings minimal, always 3), "checks everything" (always 2, opens details, undoes mistakes), "never answers"; all finish with the same Big Five script and ending; keyboard-only; Pause/Stop during a Robin question and during setup.
- Real-time run with the thorough bot: report total length (target ≤ 30 min; if over, shorten the puzzle maximum in breaks 3 and 4 first and report).
- Regenerate sample data; the debug summary shows a delegation panel (stated, revealed counts, mistakes caught, keep/remove, WTP).

---

## 12. Milestones (run through without pausing)

| # | Contents | Exit check |
| --- | --- | --- |
| R0 | Branch; shift changes (§2): lights to scenery, fuel out, logbook either/or, break lengths, voucher to break 3, fare 9 airport, fare 1 validator | Existing tests updated and green; slow-player test passes |
| R1 | Robin core: phone UI, tray, voice, data file, factory rule, delivery logic, undo, details | Delivery-mode unit tests pass |
| R2 | Setup screen, break 3 settings, no-answer fallback, report timing, self-handled tasks at stops | Setup and fallback tests pass |
| R3 | The 12 events in the script with exact times, script versions A/B, validator extension | Validator passes both versions |
| R4 | Keep/remove, WTP, fare 10 tasks | Keep/remove tests pass |
| R5 | Telemetry, analysis block, R script update, README, debug panel | Analysis tests pass |
| R6 | Bots, real-time length run, polish (Robin's voice and phone look), publish | Playable build live; report back with play link, debug link and measured length |

---

## 13. Open questions (TO VERIFY)

1. All Robin texts and the two by-hand reply options per message event.
2. Voice: synthesized for the pilot; recorded later?
3. Whether the 8 s answer window is right while driving (check in the playtest).
4. Ethics: messages "in the driver's name" to game characters; flag for the ethics board.
5. Final length after the real-time run.
