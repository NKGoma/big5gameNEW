# Little Workshop — Product Requirements Document (PRD)

**Version:** 1.0 · **Date:** 2026-12-04 · **Status:** Ready for implementation
**Audience:** Claude Code (implementing agent) and the research team
**Project:** PhD research — game-based measurement of the Big Five. This module: **Conscientiousness**, core facet **Orderliness**
**Sibling module:** Tiny Museum (Openness), see `tiny-museum-PRD.md`. Both share one measurement layer.

---

## 0. Instructions for Claude Code

Read this whole document, and the Tiny Museum PRD sections it references, before writing code. Then:

1. **Reuse the shared measurement layer** from Tiny Museum (event envelope, logger, ActivityTracker, seeded RNG, transport, server). Do not fork it. If Tiny Museum lives in a single `app/`, first move to the monorepo layout in Section 14 (milestone M0).
2. **Work milestone by milestone** (Section 16). Finish, test and commit each one before the next.
3. **The guardrails in Section 11 are hard rules.** They win over any design idea, including your own. Flag conflicts instead of working around them.
4. **`TO VERIFY` items are research decisions.** Implement them as config with the stated default and list them in `OPEN_QUESTIONS.md`.
5. **Measurement code first.** Snapshot logic (Section 8) and module gating need unit tests before visual polish.
6. **When unsure, choose the option that changes the player's behavior least.**

---

## 1. Summary

The player inherits a small wooden toy workshop and builds three toys for the village festival: a sailboat, a locomotive and a birdhouse. Building is the fun: assembling parts, painting, then seeing the toy come alive (sailing on a pond, running on a track, birds moving in).

Every building action leaves something behind: tools out of their storage, open tins, wood scraps on the bench. **The game never asks the player to tidy, rewards tidying or punishes mess.** It silently records the state each workstation is left in. That residue is the core measurement of **Orderliness**.

Optional modules (feature flags) add signals for other Conscientiousness facets inside the same story: commitments to villagers (Dutifulness), optional sanding beyond "working" (Achievement-Striving), a fun train set that becomes available mid-task (Self-Discipline), and planning aids (Cautiousness, experimental).

**Principle:** *Measure the traces people leave behind while doing something they enjoy, not their performance on a test.* The museum measures preferences; the workshop measures habits.

---

## 2. Scientific basis (context for the developer)

- **Behavioral residue:** Gosling, Ko, Mannarelli & Morris (2002), *JPSP*, 82(3), 379–398. Organization and neatness of real offices and bedrooms are valid cues of Conscientiousness. (Research team reading of the full text: organization r = .35, neatness r = .30, lack of clutter r = .29 in offices.)
- **Diligence tasks:** Galla et al. (2014), Academic Diligence Task: effort on tedious-but-important work versus fun alternatives; valid but small correlations with self-reported Conscientiousness, grit and self-control.
- **Warnings:**
  - Wu et al. (2022, *IJSA*): two games designed to measure Conscientiousness facets predicted personality near zero; they mainly reflected cognitive ability. → **Nothing in this game may depend on puzzle-solving or skill.**
  - Enkavi et al. (2019, *PNAS*) and Eisenberg et al. (2019, *Nature Communications*): behavioral self-regulation tasks have lower test–retest reliability than questionnaires and relate only weakly to them. → **Repeated observations, several signals, modest expectations.**
- The developer implements no scoring model. Analysis is offline (Section 12).

---

## 3. Goals and non-goals

### Goals
- G1. A cozy building game people enjoy for its own sake.
- G2. Objective, standardized residue snapshots for each of three workstations.
- G3. Optional modules toggled by config, each logging its own signals separately.
- G4. Natural session of about 8–10 minutes with all modules on; no enforced limit except the Self-Discipline observation window (Section 7.4).

### Non-goals
- Personality scores or feedback; accounts; multiplayer; progression or unlocks.
- Puzzles, timing challenges or anything that can be done "well" or "badly".
- A persistent workshop across projects (planned follow-up variant, Section 18).

---

## 4. Game flow

```
Consent → Intro (1 screen) → [Module: Commitment offer 1]
→ Station 1: Sailboat → Test (pond) → walk to Station 2
→ Station 2: Locomotive [Module: train set becomes available mid-build] → Test (track) → walk to Station 3
→ [Module: planning aids] Station 3: Birdhouse → Test (garden)
→ Festival finale → Thank you / redirect
```

- **Fixed order for every player:** projects, stations, tool layouts and module events are identical. Individual-differences research needs everyone to face the same situations.
- **Three comparable stations** in one long workshop room, each starting in the same clean, standardized state. The player walks from one to the next (a short pan). Earlier stations are visible only during the walk between stations; at a bench, only that bench is shown. They cannot be returned to (P0). Returning is a P2 experiment.
- **Intro text (only text):** "The village festival is in three days. Your workshop is ready. Let's make some toys."

---

## 5. Station and building mechanics (P0)

### 5.1 Station layout (identical structure at every station)

| Element | Details |
| --- | --- |
| Workbench | Central surface where the toy is assembled |
| Tool wall | 6 plain hooks on a pegboard: hammer, screwdriver, brush, clamp, hand saw, sanding block. **No painted silhouettes or outlines** (Section 11, rule 6). |
| Containers | 2 lidded tins on a shelf: nails/screws tin, paint tin (colors vary by project) |
| Scrap bin | Small bin beside the bench |
| Floor | Area under and around the bench where dropped items land |

### 5.2 Tools
- Drag a tool from its hook to the bench or the toy. Dropping it anywhere leaves it there.
- **Each project requires exactly 4 of the 6 tools** (constant denominator; different combinations across projects so the sequence doesn't repeat). Unused tools may still be taken out; log them.
- Using a tool: drag it onto the highlighted part of the toy. The step animates and completes. No precision, timing or failure. After the step, the tool comes to rest on the bench beside the toy, never on the toy itself, so tools never cover the player's creation.
- Returning: drag a tool back onto any hook. "Stored" = on any hook. Correct home hook is logged as a secondary variable.
- **Tools are always reachable wherever they lie:** taking a tool from the bench is exactly as easy as from the wall. Tidiness must never make building faster.

### 5.3 Containers
- Each project requires opening both tins once (click lid). Tins stay open until closed (click lid again).
- An open tin has no consequence (nothing spills, nothing dries out).

### 5.4 Scraps
- Sawing and sanding steps spawn 6 wood-scrap sprites on the bench (fixed positions per step).
- Scraps can be swept into the bin by dragging across them (sweep gesture) or by dragging individual scraps. Optional, never prompted.

### 5.5 Building steps

| Project | Steps (in order) | Required tools | Tins |
| --- | --- | --- | --- |
| Sailboat | Saw hull → assemble hull → attach mast and sail → paint | saw, hammer, clamp, brush | nails, paint |
| Locomotive | Saw body → attach wheels → fit chimney → paint | saw, screwdriver, hammer, brush | screws, paint |
| Birdhouse | Saw walls → assemble walls → fit roof → paint | saw, clamp, hammer, brush | nails, paint |

- Paint step: choose one of 4 colors per part. Log color choices (exploratory, Openness-related, not a Conscientiousness signal).
- When all steps are done, the **Test** button appears ("Launch boat" / "Run train" / "Hang birdhouse").

### 5.6 Test and leave
- Test plays a short, delightful animation (pond, track, garden), about 6–8 s. This is the reward moment and is identical for every player.
- After the test, the player can stay at the station as long as they like (doing anything, including tidying), then press **Next project** (always enabled).
- Pressing **Next project** = leaving the station → final snapshot (Section 8).

### 5.7 Feedback asymmetry (important)
- **Building actions are juicy:** satisfying sounds, small particles, bounces.
- **Tidying actions are plain:** returning a tool, closing a tin and sweeping scraps use the same neutral soft placement sound as any drop, with no particles, no sparkle, no bonus animation.
- Reason: tidying in games is intrinsically fun (see *Unpacking*). If tidying feels rewarding, we measure enjoyment of the mechanic, not Orderliness.
- **General rule:** only *required* building steps get satisfying feedback. Every *voluntary, measured* behavior gets plain feedback: tidying, sanding (visual smoothing only, no sound or particles) and making request items (plain sound, the finished item appears, no chime or particles).

---

## 6. Festival finale (P0)

- The three toys appear at the village festival; villagers play with them; music and lights.
- **Identical for every player.** No villager ever mentions the workshop, tidiness or effort.
- Commitment items (Section 7.1) that were made are held by the villager who asked, with no words and the same pose as every other villager. No thank-you (universal guardrail 2: no praise tied to a measured behavior). Missing ones are simply not shown. No disappointment, no reminder.
- No score, no profile, no feedback about personality.

---

## 7. Modules (feature flags)

Each module is toggled in `config.modules`. All default **on** except Planning aids (default **off**, experimental).

### 7.1 Commitments — Dutifulness (P1)

- Three requests from villagers, offered at fixed moments: on arrival at Station 1, Station 2 and Station 3, before building starts. Never after a test: the time after the test is the main tidying window and must be uninterrupted at every station.
- The two answer buttons look identical, neither is preselected, and keyboard focus starts on the question, not on a button. Their left/right order is counterbalanced per participant (seeded) and logged.
  - Example: "Could you make me a small spinning top for the festival? No rush." [Sure] [Sorry, not this time]
- An accepted request adds a small 2-step item (top, whistle, yo-yo) to a **request shelf** visible at every station. It can be made at any station, any time before the festival, using tools at hand.
- Declining has no consequence. Accepting gives nothing extra.
- **Separate signals:** accepting = helpfulness (log; Agreeableness-related, not scored here). **Fulfilling accepted requests** = Dutifulness.
- No reminders from villagers. The request shelf is the only standing cue, identical for everyone.

### 7.2 Sanding — Achievement-Striving (P1)

- After all building steps are done (toy is functional), the sanding block glows faintly once (same cue for everyone, every project).
- Optional sanding: drag strokes over the toy; each stroke slightly smooths the surface (subtle visual change, saturating after about 30 strokes).
- Sanding involves **no aesthetic choice** (unlike painting), so it separates effort from artistic taste.
- Sanding has no effect on the test animation or the festival. Sanding produces scraps (feeds Orderliness too; keep the two signals separate in analysis).

### 7.3 Planning aids — Cautiousness (P2, experimental, default off)

- Before Station 3: an optional **Blueprint** (shows the birdhouse steps) and **Checklist** (lists steps plus open requests).
- Payoff exists: the Station 3 roof needs a part (a pre-cut ridge piece) that must be taken from the shelf *before* fitting the walls. Without it, the player is asked to take a few extra seconds to fetch it. No failure, no penalty message.
- Score dull aids (checklist) separately from interesting ones (blueprint preview), because browsing interesting tools may reflect curiosity (Openness).

### 7.4 Train set — Self-Discipline (P1)

- At Station 2, right after the **wheels** step, a delivery arrives: "Your train set is here!" A miniature railway on a side table becomes playable (drive the train, switch tracks, toot the horn). It is genuinely fun and has no end.
- The locomotive project remains unfinished until the player returns to it.
- **Standardized observation window:** from the train set's arrival, the game observes for `config.disciplineWindowMs` (default 180,000 ms, `TO VERIFY`). After that, play continues normally; the window only bounds the analysis.
- The train set stays available for the rest of the session (including Station 3) and its use is logged everywhere.

---

## 8. Snapshots (core measurement)

### 8.1 When
A snapshot of a station's state is taken:
1. `trigger: "test"`: when the player presses Test.
2. `trigger: "leave"`: when the player presses Next project. **This is the primary measurement.**
3. `trigger: "end"`: for Station 3 only, when the festival starts.

Snapshots at test time and leave time are both kept: some people tidy before testing, others after.

### 8.2 What

```ts
interface StationSnapshot {
  stationId: 1 | 2 | 3;
  trigger: "test" | "leave" | "end";
  toolsRequired: 4;
  requiredToolsStored: number;       // 0–4, required tools on any hook
  requiredToolsOnHomeHook: number;   // 0–4
  extraToolsOut: number;             // non-required tools taken out and not returned
  toolLocations: Record<ToolId, "hook" | "bench" | "floor" | "toy" | "other">;
  tinsOpen: number;                  // 0–2
  scrapsSpawned: number;
  scrapsRemaining: number;           // on bench or floor
  clutterItems: number;              // tools + open tins + scraps outside storage
  msSinceTestPressed: number | null; // time spent at station after testing
}
```

### 8.3 Primary per-station indices (computed offline, Section 12)
- **Tool return rate** = `requiredToolsStored / 4` (constant denominator by design)
- **Tins closed rate** = `(2 − tinsOpen) / 2`
- **Scrap clearance** = `1 − scrapsRemaining / scrapsSpawned` (if scrapsSpawned > 0)

Keep these separate until their relationships and reliability are known. Do not create a combined "tidiness score" in the game.

---

## 9. Event logging

Use the shared envelope from Tiny Museum (Section 9.2 there): `v, studyId, participantId, sessionId, mode, seq, t, wall, type, payload`. For this module set `mode: "W"` and add a `module: "workshop"` field to `session_start`. Also reuse: `session_start`, `device_info`, `consent_given`, `phase_enter/exit`, `idle_start/end`, `visibility_change`, `session_end`.

New event types (add to `packages/schema`, zod-validated):

| Type | Payload |
| --- | --- |
| `station_enter` / `station_leave` | `{ stationId }` |
| `step_complete` | `{ stationId, step, toolId }` |
| `tool_pickup` | `{ toolId, stationId, from: "hook" \| "bench" \| "floor" \| "toy" }` |
| `tool_drop` | `{ toolId, stationId, to: "hook" \| "bench" \| "floor" \| "toy" \| "other", homeHook: boolean }` |
| `tin_toggle` | `{ tin: "fasteners" \| "paint", stationId, open: boolean }` |
| `scrap_spawn` | `{ stationId, count }` |
| `scrap_clear` | `{ stationId, count, method: "sweep" \| "drag" }` |
| `paint_choice` | `{ stationId, part, color }` |
| `test_pressed` | `{ stationId }` |
| `snapshot` | `StationSnapshot` |
| `commitment_offer` / `commitment_response` | `{ requestId, accepted: boolean }` |
| `commitment_step` / `commitment_fulfilled` | `{ requestId, stationId }` |
| `sanding_stroke` | `{ stationId, strokes }` (debounced per 500 ms) |
| `trainset_arrive` | `{ stationId: 2, afterStep: "wheels" }` |
| `trainset_enter` / `trainset_exit` | `{ activeMs }` on exit |
| `planning_aid_open` / `planning_aid_close` | `{ aid: "blueprint" \| "checklist", activeMs }` |
| `festival_start` | `{ fulfilledRequests: string[] }` |

All durations reported as both wall-clock and active time (shared ActivityTracker).

---

## 10. Configuration

`/public/research.config.json` for the workshop app:

```json
{
  "mode": "W",
  "studyId": "dev",
  "consentVersion": "TO_VERIFY",
  "showConsent": true,
  "idleThresholdMs": 15000,
  "seedPolicy": "participant",
  "modules": {
    "commitments": true,
    "sanding": true,
    "trainSet": true,
    "planningAids": false
  },
  "disciplineWindowMs": 180000,
  "allowedDevices": ["desktop"],
  "logEndpoint": "",
  "allowedOrigins": [],
  "completionRedirectUrl": ""
}
```

URL parameters as in Tiny Museum: `pid`, `study`, `debug=1`.

---

## 11. Guardrails (hard rules)

The game must **never**:

1. Instruct, hint or nudge the player to tidy, put away, close or sweep, in text, voice, animation or tutorial.
2. Contain a cleanup phase, a "clean workshop" bonus or any state where tidiness unlocks or speeds anything.
3. Penalize mess: no spills, no lost tools, no slower building, no villager remarks.
4. Give tidying actions more satisfying feedback than ordinary placement (Section 5.7).
5. Show any counter, meter or indicator of tidiness, tools stored or scraps left.
6. Use shadow boards, tool silhouettes, "place here" outlines or labels on hooks. Storage must be visible and convenient but not a prompt.
7. Make the finale, the toys or villager reactions depend on tidiness, sanding, train-set play or planning.
8. Show villager disappointment about declined or unfulfilled requests.
9. Include skill, timing, precision or puzzle elements in building.
10. Reveal during play that personality is measured, or which behaviors matter.

Add these to the shared `GUARDRAILS.md` under a "Little Workshop" heading.

---

## 12. Analysis support

Extend `analysis/compute_metrics.py` with a workshop section. One row per participant. **Candidate variables only; no weights, no combined score.**

| Facet (target) | Variables |
| --- | --- |
| Orderliness | Per station and mean: `tool_return_rate`, `home_hook_rate`, `tins_closed_rate`, `scrap_clearance`, `clutter_items`; `tidy_before_test` (share of tidying done before Test); `active_ms_after_test` |
| Dutifulness | `n_accepted`, `n_fulfilled`, `fulfil_rate_accepted` (primary), `fulfil_latency` |
| Achievement-Striving | `sanding_strokes` per station and mean, `sanding_active_ms` |
| Self-Discipline | Within the window: `trainset_active_ms`, `ms_to_return_to_build`, `project_completed_in_window`; total train-set time |
| Cautiousness (exploratory) | `checklist_opened`, `checklist_active_ms`, `blueprint_opened`, `fetched_ridge_before_walls` |
| Covariates | `paint_variety` (Openness-related), build `total_active_ms`, device, idle periods |

Quality flags: session < 3 min, > 50% idle, missing snapshots, gaps in `seq`.

---

## 13. Visual, audio and accessibility

- Warm, cozy, illustrated 2D side view; wood, sawdust, soft daylight through a window. Toys are charming and tactile.
- Building animations: 150–400 ms, physical, satisfying. Tidying: plain (Section 5.7).
- Respect `prefers-reduced-motion`.
- Full mouse and touch drag; keyboard alternative: select item → choose destination from a list of locations (hook, bench, bin). The keyboard menu lists all destinations in fixed alphabetical order so storage isn't suggested first.
- Minimal text. No tutorial screens; a soft pulse on the first required tool at Station 1 only.

---

## 14. Technical stack and repository

Same stack as Tiny Museum (Vite, React 18, TypeScript strict, Zustand, dnd-kit, Framer Motion, zod, Vitest, Playwright, Fastify server).

```
little-worlds/
├── CLAUDE.md
├── GUARDRAILS.md
├── OPEN_QUESTIONS.md
├── docs/
│   ├── tiny-museum-PRD.md
│   └── little-workshop-PRD.md
├── packages/
│   ├── schema/          # shared zod events (museum + workshop)
│   └── measurement/     # logger, ActivityTracker, rng, transport
├── apps/
│   ├── museum/
│   └── workshop/
│       └── src/
│           ├── stations/      # station layout, tools, tins, scraps
│           ├── projects/      # sailboat, locomotive, birdhouse step data
│           ├── modules/       # commitments, sanding, trainset, planning
│           ├── snapshot/      # snapshot builder (pure functions)
│           └── finale/
├── server/
└── analysis/
```

---

## 15. Acceptance criteria and tests

### Measurement (unit, before M3)
- Snapshot builder is a pure function of station state; tests cover all tool locations, tin states and scrap counts.
- Each project requires exactly 4 tools; the denominator is constant (test reads project data).
- A `snapshot` with `trigger: "leave"` is emitted exactly once per station; Station 3 also emits `"end"`.
- Tool pickup cost is identical from hook, bench and floor (same interaction, same animation duration): enforced by a test on the interaction config.
- No guardrail violations in copy: a test scans UI strings for banned words (`tidy`, `clean`, `put away`, `mess`, `organize`, `neat`).
- With modules off, no module events are emitted and no module UI is rendered.
- Train set arrives exactly after the wheels step at Station 2 for every session.

### Gameplay (Playwright)
- Complete session with all modules on and all off; snapshots reach the endpoint.
- A "speedrun" path (never tidy, decline all requests, ignore train set) completes in under 4 minutes with the same finale.
- A "tidy everything" path produces tool return rate 1.0, tins closed 1.0, scrap clearance 1.0 at every station.

### Definition of done
Tests pass, guardrail checklist reviewed, `OPEN_QUESTIONS.md` updated, changelog entry.

---

## 16. Milestones

| # | Milestone | Contents | Exit check |
| --- | --- | --- | --- |
| M0 | Monorepo | Move Tiny Museum into `apps/museum`; extract `packages/schema` and `packages/measurement` | Museum tests still pass |
| M1 | Station core | One station: tools, hooks, tins, scraps, drag/drop, building steps, Test, snapshot | Snapshot unit tests pass |
| M2 | Three projects + finale | Stations 2–3, walk transitions, festival | Full session playable |
| M3 | Commitments | Offers, request shelf, small items, handover at festival | Module tests pass |
| M4 | Sanding | Optional sanding with saturating visual | Module tests pass |
| M5 | Train set | Arrival after wheels, playable railway, observation window | Module tests pass |
| M6 | Planning aids | Blueprint, checklist, ridge-piece payoff (flag off by default) | Module tests pass |
| M7 | Polish | Juice for building only, audio, reduced motion, accessibility | Playtest with 5 people |
| M8 | Research deployment | Production config, analysis extension, dry run with 10 sessions | Clean metrics table |

---

## 17. Open questions (`TO VERIFY`, research team)

1. Self-Discipline observation window length (default 3 minutes).
2. Wording of villager requests and the intro line (neutral, no obligation framing).
3. Whether the sanding glow cue is too strong or too weak (pilot both).
4. Real-world criterion: an optional, fairly paid follow-up task (and how to interpret non-participation).
5. Careful-responding indicators in the questionnaire (attention checks, item non-response) as a second criterion.
6. Retest interval for test–retest reliability (one week vs. two weeks).
7. Consent and debrief text from the ethics board.

---

## 18. Validation plan (context)

- Participants play the workshop, then complete the **IPIP-NEO-120** (all 30 facets). A subsample replays on another day (different toy designs, same mechanics) for test–retest reliability.
- Criteria beyond the questionnaire: completion of an optional, fairly compensated follow-up task; careful responding in the questionnaire itself.
- Evaluate per signal: convergent validity with its target facet and with Conscientiousness; discriminant validity against the other four traits (especially Openness for sanding and planning, Agreeableness for commitments, Neuroticism for planning); reliability across the three stations and across days.
- Expectations: published behavioral measures of self-regulation relate only weakly to questionnaires. A weak but consistent correlation is a valid research result.
- **Follow-up variant (later study):** a persistent workshop where stations are revisited, to test whether cumulative mess produces a stronger signal.

---

## 19. References

- Gosling, S. D., Ko, S. J., Mannarelli, T., & Morris, M. E. (2002). A room with a cue: Personality judgments based on offices and bedrooms. *Journal of Personality and Social Psychology, 82*(3), 379–398.
- Galla, B. M., et al. (2014). The Academic Diligence Task (ADT): Assessing individual differences in effort on tedious but important schoolwork. *Contemporary Educational Psychology, 39*(4), 314–325.
- Wu, F. Y., Mulfinger, E., Alexander, L., Sinclair, A. L., McCloy, R. A., & Oswald, F. L. (2022). Individual differences at play: An investigation into measuring Big Five personality facets with game-based assessments. *International Journal of Selection and Assessment, 30*(1).
- Enkavi, A. Z., et al. (2019). Large-scale analysis of test–retest reliabilities of self-regulation measures. *PNAS, 116*(12), 5472–5477.
- Eisenberg, I. W., et al. (2019). Uncovering the structure of self-regulation through data-driven ontology discovery. *Nature Communications, 10*, 2319.
- Jackson, J. J., et al. (2010). What do conscientious people do? Development and validation of the Behavioral Indicators of Conscientiousness (BIC). *Journal of Research in Personality, 44*(4), 501–511.
- Johnson, J. A. (2014). Measuring thirty facets of the Five Factor Model with a 120-item public domain inventory: Development of the IPIP-NEO-120. *Journal of Research in Personality, 51*, 78–89.
