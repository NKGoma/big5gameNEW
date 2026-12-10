# Lantern Night — Redesign Spec (Lantern Festival v2.0)

**Version:** 2.0 · **Date:** 2026-12-10 · **Status:** Ready for implementation
**Audience:** Claude Code and the research team
**Replaces:** the two-day flow of `lantern-festival-PRD.md` v1.0. **Everything this spec does not mention stays as built** (canal map, sailing, attraction scenes with solo/companion/group spots, villager schedules, invitations, group decisions, opportunity and position logging, SVO data file, payout script, Echoes and P2 modules).
**Traits:** Extraversion (phase A) and Agreeableness (phases B and C), in **one session of about 19 minutes**.

---

## 0. Why the redesign

The researcher played the built game. Findings: the two days made no sense, there was no goal, and it was not enjoyable. Removing every fun element also removed the reason to make choices, so the measured choices carried little signal.

**New project rule (add to `GUARDRAILS.md` and the GDD design principles):**
1. Every game has a **fun core: one clear goal and visible progress** toward it.
2. Only the **measured choices** stay neutral: their options give equal progress, equal time cost and **identical feedback**.
3. Progress feedback may be satisfying, as long as it never differs between the options of a measured choice.

---

## 1. Summary

> "Tonight is the lantern parade. Make your lantern, then help light the canal." (intro line, TO VERIFY)

| Phase | Active time | What the player does | Measures |
| --- | --- | --- | --- |
| Boat customization | ≈ 0:30 | As built | Covariate only |
| **A. Make your lantern** | 9:00 | Visit stalls and quiet spots to collect lantern pieces | Extraversion |
| **B. Treasurer's boat** | ≈ 2:00 | Register the lantern; six token choices | SVO (Altruism / Honesty-Humility) |
| **C. Light the canal** | 5:00 | Deliver boxes of canal lights; each box pays tokens to you or to another participant | Altruism (prosocial effort) |
| Parade + bonus summary | ≈ 1:30 | Choose where to sail in the parade; see the bonus | Extraversion (finale) |

Total with consent and debrief: about 19 minutes.

---

## 2. Phase A — Make your lantern (Extraversion)

### 2.1 The goal
- The lantern needs **4 pieces** to float and glow. A lantern HUD (bottom corner) shows it growing: an empty frame, then each piece appearing in place. After 4 pieces it is complete; **pieces 5 to 8 add decorations** (more glow, ribbons).
- Receiving a piece has satisfying feedback (a short glow and chime as it flies into the HUD). **This feedback is identical for every source and every spot configuration.**

### 2.2 Where pieces come from (8 sources)

| Source | Type | Piece | Configurations |
| --- | --- | --- | --- |
| Lanterns stall | Attraction | Paper shade | solo / companion / group |
| Painting stall | Attraction | Painted pattern | solo / companion / group |
| Music stall | Attraction | Little bell | solo / companion / group |
| Boat pond | Attraction | Float base | solo / companion / group |
| Miniature railway | Attraction | Bamboo frame | solo / companion / group |
| Picnic | Attraction | Tea-light candle | solo / companion / group |
| Lily pond | **Quiet spot** | Lotus petal | solo only |
| Willow bend | **Quiet spot** | Willow ribbon | solo only |

- Each source gives its piece **once**, on completing its activity. Repeating an activity is allowed; it gives no second piece (plain line: "You already have this piece.").
- **Quiet spots get a real activity** (e.g. pick and press a lotus petal: 3 taps plus a watching part). Its duration must equal the **median attraction activity duration ± 10%** (test). Before the redesign, quiet spots gave nothing, so choosing them would now cost progress and measure goal focus instead of sociability. With a piece, quiet spots are an equal-payoff solitary option.
- Spot configurations, matching rules and contact initiation stay exactly as built (v1 §5.2).

### 2.3 Scheduled moments (retimed for 9:00; same rules as v1 §5.3)

| Active time | Moment | Choices | Logged as |
| --- | --- | --- | --- |
| 1:00 | Villager: "Want some company?" | "Sure" / "Maybe later" | Invitation 1 |
| 2:00 | Two villagers can't decide between two stalls | Suggest either / (wait 6 s) | Group decision 1 |
| 3:15 | **Float test** (replaces the gathering): the lantern bell rings; everyone tests their lantern on the water | "Test it with everyone at the square" / "Test it on my own at a quiet spot" | Float test |
| 4:15 | Villager: "Want some company?" | as above | Invitation 2 |
| 5:15 | Group decision 2 | as above | Group decision 2 |
| 6:30 | Villager: "Want some company?" | as above | Invitation 3 |
| 7:30 | Group decision 3 | as above | Group decision 3 |
| Parade | Finale position (§5) | Middle of the flotilla / the quiet bank | Finale |

**Float test rules:** both options take the same time (30 s, watching hold), give the same "Lantern floats" stamp in the HUD, and need no travel (the scene opens in place: the square crowd, or the nearest quiet spot). There is **no "continue" option**, because continuing would save time and turn the choice into a goal-focus measure. Button order counterbalanced and logged, as for invitations.

**Group decisions:** both suggested stalls must be **stalls whose piece the player does not have yet** and never the current stall (priority order from `data/group-decisions.json`). If fewer than two such stalls exist, use the fixed fallback pair and log `bothUseful: false`. Following the group therefore never costs progress.

### 2.4 End of phase A
- At 9:00 active time, a bell rings from the treasurer's boat; the current activity finishes at its next natural pause (≤ 20 s, logged), then the player sails there automatically.
- **No failure:** if the lantern has fewer than 4 pieces, the line "The lantern makers help you finish." appears and the missing pieces are added. Logged as `autoCompleted: n`.

---

## 3. Phase B — The treasurer's boat (SVO)

- The SVO Slider Measure **as built** (v1 §6.3: six items, nine options, exact payoffs from `data/svo-primary.json`, seeded order and direction, no preselection, one paid item drawn and announced beforehand).
- Framing: registering the lantern for the parade. The token disclosure from v1 §6.2 is shown here, at its first use, word for word (TO VERIFY). The consent screen at the start states only that a bonus is possible.
- UI title "Parade tokens"; the confirm button stays plain ("Confirm").

---

## 4. Phase C — Light the canal (Agreeableness)

- The deliveries **as built** (v1 §6.4: one crate per trip, 3-crate menus from a schedule file, near/canal/far ≈ 20/35/50 s, tokens 5/8/12, beneficiary "You" or "Another participant", "Rest by the water", automatic delivery of a crate on board at the end), with these changes:
  - Each crate is **a box of canal lights**. Delivering it lights a string of lanterns at that dock. **The lighting is identical for self and other crates and does not depend on tokens or distance.**
  - The lit docks glow on the map, so the player sees the canal brightening (visible progress).
  - Phase length **5:00 active time** (`config.deliveryMs`). **Regenerate the menu schedule** for this length (about 6–8 trips) with the same balance rules (every beneficiary × distance × token combination in balanced proportions) and store it in the data file.
- At 5:00 the villagers light all remaining docks, so **the parade route looks identical for every player**.
- Intro line for the phase (TO VERIFY): "The canal still needs its lights."

---

## 5. Parade and bonus summary

- Parade start: the finale position choice moves here: **"Sail in the middle of the flotilla"** / **"Watch from the quiet bank"** (same look, counterbalanced, logged as `finale_position`). The parade itself is identical for both; the player's own lantern floats in it.
- Bonus summary as built (neutral, factual, no praise).

---

## 6. What to remove

- The `day` parameter, the two-day flow, day intros and the separate day 2 consent (one consent for the session).
- Cross-day profile persistence (keep in-session customization; the endpoint can stay, unused).
- `day_start` events (replaced by `phase_start`).
- The v1 gathering at 4:30 and the sunset lantern release (replaced by the float test and the parade finale).

---

## 7. Configuration changes

Remove `day`, `afternoonMs`. Add:

```json
{
  "makingMs": 540000,
  "deliveryMs": 300000,
  "piecesRequired": 4,
  "piecesMax": 8,
  "floatTestMs": 30000
}
```

---

## 8. Event changes (`packages/schema`, module `festival`)

| Type | Payload | Status |
| --- | --- | --- |
| `phase_start` | `{ phase: "customize" \| "making" \| "treasurer" \| "delivery" \| "parade" }` | New (replaces `day_start`) |
| `lantern_piece` | `{ sourceId, sourceType: "attraction" \| "quiet", configuration, pieceIndex, isNew }` | New |
| `lantern_complete` | `{ pieces, autoCompleted }` | New |
| `float_test_offer` / `float_test_response` | `{ choice: "group" \| "alone", latencyMs, buttonOrder, deferredMs }` | New (replaces `gathering_response`) |
| `canal_lit` | `{ dockId, crateId }` | New |
| `group_decision_offer` | add `bothUseful: boolean` | Changed |
| `finale_position` | `{ position: "flotilla" \| "quiet_bank", latencyMs, buttonOrder }` | Changed |

---

## 9. Analysis changes (`compute_metrics.py --module festival`, one session)

- Extraversion variables as in v1 §13, with: `gathering_choice` → `float_test_group` (0/1); new `quiet_source_share` = quiet-spot pieces / pieces from player-chosen sources (reverse-keyed Gregariousness candidate).
- New covariates: pieces made, stalls visited, `autoCompleted`, `bothUseful` per decision. Pieces and visits are **not** Extraversion indicators (they reflect pace and goal focus).
- Agreeableness variables unchanged (SVO angle, `delivery_other_share`, multilevel delivery choice model).
- Quality flags: making phase < 7.5 min active, fewer than 6 of 7 scheduled moments encountered, delivery phase < 4 min active, > 50% idle, missing `session_end`.

---

## 10. Guardrails (add under "Lantern Festival")

1. Every option of a measured choice gives the same progress, the same time cost and identical feedback.
2. Both group-decision stalls are equally useful to the player (or the decision is flagged).
3. Quiet-spot activities match attraction activities in length (± 10%) and give a piece.
4. No failure: the lantern is always completed; the parade is identical for everyone.
5. Canal lighting is identical for self and other crates.
6. All v1 guardrails (§5.5, §6.7) still apply.

---

## 11. Tests (update)

- Unit: piece sources give one piece each; quiet-spot duration within ± 10% of the attraction median; float test options equal in time and stamp; group-decision options both unvisited when possible; auto-completion at 9:00; canal lighting identical for self/other crates; regenerated menu schedule balanced; finale counterbalancing.
- Playwright: **fully solo** session (quiet spots and solo spots only, decline everything, float test alone, quiet bank) and **fully social** session both finish with a complete lantern and an identical parade; "keep everything" and "give everything" delivery bots both finish; keyboard-only session; accessibility scans of the HUD and new dialogs.
- Copy scan: existing banned words plus "fail", "too slow", "missed".

---

## 12. Milestones

| # | Contents | Exit check |
| --- | --- | --- |
| R-F1 | One-session flow: phases, `phase_start`, remove day logic, one consent | App runs start to finish in one session |
| R-F2 | Lantern goal: HUD, 8 piece sources, quiet-spot activities, auto-completion | Piece and duration tests pass |
| R-F3 | Moments retimed, float test, group decisions with unvisited stalls | Moment tests pass; solo and social e2e pass |
| R-F4 | Treasurer framing, canal lighting, regenerated menu schedule, parade finale | Delivery tests and payout script pass |
| R-F5 | Analysis and docs (GDD study plan: festival is now one session; CHANGELOG, OPEN_QUESTIONS) | Analysis tests pass; playable build published |

**Pause after R-F5** for the researcher's own playtest: is the goal clear in the first 30 seconds? Is collecting pieces enjoyable? Does the quiet spot feel as attractive as a stall? Does lighting the canal feel worth doing?

---

## 13. Open questions (TO VERIFY)

1. All copy lines (intro, phase lines, piece names, auto-completion line).
2. Phase lengths (9 / 5 min) after the playtest.
3. Whether four required pieces is the right difficulty (most players should reach 4 by about 6 minutes).
4. Token rate and budget (unchanged from v1).
