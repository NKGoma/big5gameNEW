# Little Worlds — Master Game Design Document and Study Plan

**Version:** 1.0 · **Date:** 2026-12-04 · **Status:** Conceptual design complete for all five traits; implementation specs for two of five locations
**Audience:** The PhD researcher, supervisors, collaborators, and Claude Code (as the reference above all location PRDs)
**Location PRDs:** `tiny-museum-PRD.md` (written) · `little-workshop-PRD.md` (written) · `lantern-festival-PRD.md` (to write) · `wind-traveller-PRD.md` (to write)

---

## 1. One-paragraph summary

Little Worlds is a cozy game made of five small places. Each place is enjoyable on its own and is built around a different way personality shows in behavior. A museum reveals what attracts a player's interest (Openness). A workshop reveals the traces they leave behind (Conscientiousness). A two-day lantern festival reveals how they seek company (Extraversion) and how they balance their interests with others' (Agreeableness). A kite journey reveals how they respond when things *might* go wrong (Neuroticism). No location asks players to describe themselves. The research question is how much of the Big Five a game of this kind can recover, measured against established questionnaires, with honest reporting of what it can't.

---

## 2. The research question and what counts as success

**Question:** How much information about a person's Big Five traits can be recovered from voluntary behavior in a purpose-built, enjoyable game, without self-report?

**What we are not claiming:** that the game replaces a personality questionnaire. Published evidence makes that unlikely:
- Behavioral measures of self-regulation have lower test–retest reliability than questionnaires and relate only weakly to them (Enkavi et al., 2019; Eisenberg et al., 2019).
- Storified questionnaires produce *alternative* measures, not equivalent versions (Landers & Collmus, 2022).
- Even trait-written narrative game choices reached about r = .35 with Openness (research-team reading of the pooled GLPM studies).

**Success tiers** (correlation with the questionnaire trait score, held-out data, per trait battery):

| Tier | Criterion | Meaning |
| --- | --- | --- |
| Minimum | r ≥ .30 | Typical level for behavioral measures |
| Good | r ≥ .40 | Better than trait-written narrative choices |
| Stretch | r ≥ .60 | Beyond published game measures |

Report observed and reliability-corrected correlations. A weak but consistent, preregistered result is a valid finding. For Agreeableness, also report correlations with HEXACO Honesty-Humility and Agreeableness: the games may track those better, which is itself informative.

---

## 3. Design principles (apply to every location)

1. **Measure preferences, habits and reactions, not ability.** Nothing measured may depend on skill, speed, puzzle-solving or knowledge. (Wu et al., 2022: games built to measure Conscientiousness facets ended up reflecting cognitive ability.)
2. **Evidence first, game second.** Every core measure rests on a published behavioral finding. Invented mechanics are labeled experimental.
3. **Weak situations.** Personality shows when nothing dictates what to do (trait activation theory). Every measured choice must have no right answer: alternatives pay the same, cost the same, and end the same.
4. **Give players something enjoyable to physically do, and measure how they choose to do it.** Not a sequence of disguised questions.
5. **One main trait per measure; mixtures declared.** Where a behavior is known to reflect several traits, the expected cross-loadings are preregistered.
6. **Repeated observations.** Every measure needs several observations per player (aggregation principle; Fleeson & Gallagher, 2009). Opportunities a player never encountered don't count as choices.
7. **Real people where the trait is about people.** Giving to a game character is not generosity. Social and prosocial measures use real recipients or recorded real players, never bots presented as people.
8. **No deception about people or money.** Scripted world events (weather, a tangled kite) are fiction, clearly part of the game. Anything involving real participants or real money is literally true.
9. **No feedback that teaches the trait.** No praise for curiosity, tidiness, sociability or generosity; no shame for the opposite.
10. **Research mode and play mode are separate products.** Research mode: standardized stimuli, fixed observation windows, consented telemetry. Play mode: free, persistent world, no experimental events, no scoring.
11. **Fun core, neutral choices** (added 2026-12-10 with the Lantern Night and Photo Journey redesigns). Every game has a **fun core: one clear goal and visible progress** toward it. Only the **measured choices** stay neutral: their options give equal progress, equal time cost and **identical feedback**. Progress feedback may be satisfying, as long as it never differs between the options of a measured choice. (Removing every fun element also removed the reason to make choices, so the measured choices carried little signal.) This refines guardrail 2 (§6): goal progress is allowed when every option of each measured choice advances it equally.

---

## 4. The world and its five locations

| Trait | Location | What the player enjoys | Measurement mechanism | Core question |
| --- | --- | --- | --- | --- |
| Openness | **Tiny Museum** | Discovering and curating art | Preferences | What attracts your interest? |
| Conscientiousness | **Little Workshop** | Building wooden toys | Behavioral residue and habits | How do you leave things? |
| Extraversion | **Lantern Night, phase A** | Making a lantern at a festival by lantern boat | Seeking company | Do you seek other people? |
| Agreeableness | **Lantern Night, phases B–C** | Registering the lantern, lighting the canal for the parade | Trade-offs between self and others | How do you treat others when interests differ? |
| Neuroticism | **Wind Traveller (Kite Island)** | Flying a kite across a changing island | Responses to possible setbacks | How do you respond when things might go wrong? |

Shared look and feel: warm, illustrated, cozy; minimal text; satisfying interactions; desktop keyboard and mouse for research mode.

---

## 5. Location summaries

Full details live in each location's PRD. These summaries record the agreed design and the evidence behind it.

### 5.1 Tiny Museum — Openness (PRD written)

- **Play:** inherit an empty museum, explore an archive of 24 artworks, curate an exhibition of 6, customize the room, open it to visitors.
- **Core measure:** art preference. Basis: Chamorro-Premuzic et al. (2009), N = 91,692; Openness was the strongest and only consistent personality correlate of art preferences. Stronger links for consensually complex art (Chamorro-Premuzic et al., 2010).
- **Research modes:** A = original rating task; B = same ratings inside the museum; C = pure gameplay (final game). Randomized between participants.
- **Facets targeted:** Artistic Interests (core). Imagination and Intellect move to a later Curiosity Cabinet / Story Portal location (Section 13).

### 5.2 Little Workshop — Conscientiousness (PRD written)

- **Play:** build three wooden toys (sailboat, locomotive, birdhouse) for a village festival.
- **Core measure:** the state each workstation is left in: tools returned, tins closed, scraps cleared. Never prompted, rewarded or penalized. Basis: Gosling et al. (2002), organization and neatness of real offices as valid cues of Conscientiousness.
- **Modules:** commitments to villagers (Dutifulness; accepting ≠ fulfilling), optional sanding (Achievement-Striving), a train set arriving mid-build (Self-Discipline; basis: Academic Diligence Task, Galla et al., 2014), planning aids (Cautiousness, experimental).
- **Key rule:** tidying gets plain feedback; building gets the satisfying feedback.

> **Redesigned 2026-12-10:** the two festival days are now **one session, Lantern Night** (about 19 minutes; `docs/lantern-night-redesign.md`). Phase A, making a lantern from pieces collected at stalls and quiet spots, carries the Extraversion measures of §5.3 (with a float test in place of the gathering and the finale moved to the parade); phase B (the treasurer's SVO) and phase C (lighting the canal with deliveries) carry the Agreeableness measures of §5.4. The summaries below are the original design; where they differ, the redesign spec decides.

### 5.3 Lantern Festival, day 1 — Extraversion (PRD to write)

- **Play:** a summer festival on canals. The player customizes a lantern boat and spends an afternoon among six attractions (lanterns, boat pond, music, painting, picnic, miniature railway), alone or with others.
- **Structure:** a **scheduled sandbox**. Free movement plus time-triggered moments that reach every player wherever they are (a character approaching at a fixed time, the lantern bell, a group that can't decide where to go). Fixed session length ending at sunset.
- **Core measures** (kept separate, never combined into one score):

| Variable | Calculation | Target facet |
| --- | --- | --- |
| Company seeking | Social starts / eligible starts | Gregariousness |
| Group preference | Group choices / matched group opportunities | Gregariousness |
| Contact initiation | Initiated contacts / available opportunities | Friendliness (Neuroticism cross-loading declared) |
| Invitation acceptance | Accepted / received invitations | Friendliness (Agreeableness cross-loading declared) |
| Time near others | Share of time within proximity of characters | Exploratory |
| Speaking up | Suggestions made / group decision moments | Assertiveness (experimental) |

- **Basis:** extraversion relates positively to chosen interactive activities and negatively to chosen solitary activities (Tse et al., 2021). Solo choices can also reflect dispositional autonomy or social anxiety, so both are measured in validation.
- **Rules:**
  - Solo and social versions of each activity are matched in length, visuals and outcome.
  - Declining is easy and guilt-free.
  - A suggestion wins, and both destinations are equally good.
  - Analyze time shares with log-ratios.
- **Who's there:** stage 1 scripted characters; stage 2 **Echoes**, consented, anonymized recordings of earlier players, the same fixed set for everyone, clearly labeled; stage 3 live anonymous visitors with emotes only (later study, dyadic analysis).

### 5.4 Lantern Festival, day 2 — Agreeableness (PRD to write)

- **Play:** prepare for the lantern parade: sail cargo between islands, trade at the dock, release lanterns at sunset.
- **Core measures:**
  - **Trading dock:** the six primary items of the SVO Slider Measure (Murphy et al., 2011), exact payoff values and nine options, skinned as cargo manifests. The other party is a real participant; one allocation is paid out at random; exchange rate stated up front. Targets Altruism and non-exploitation (Honesty-Humility overlap).
  - **Delivery boat:** limited trips before sunset (about 6, one crate per trip). Each trip chooses among crates that earn bonus for the player or for another real participant, at varying distances. Cost = opportunity, not unpleasantness. Model beneficiary and effort jointly (multilevel), never as a difference score. Basis: prosocial effort paradigms (Lockwood et al., 2017).
- **Second iteration:** third-party compensation (compassion / Sympathy; basis: Zhao et al., 2017) using either a fictional victim with in-game items or a real chance loss to another participant; conflict incidents (at least 3; scripted offender; request / retaliate / continue kept separate; record behavior without labeling motive).
- **Deferred:** trust game (only with real recorded trustee returns).
- **Evidence caution:** across 770 studies, Big Five Agreeableness relates only weakly to economic-game behavior; Honesty-Humility and social value orientation relate more strongly (Thielmann et al., 2020).

### 5.5 Wind Traveller (Kite Island) — Neuroticism (PRD to write)

- **Play:** design a kite and travel across three landscapes (meadow, coast, summit), flying it from beautiful spots and photographing six wonders of the island for grandma's album (photo journey redesign, `docs/photo-journey-redesign.md`; it replaced the travel journal). No failure state, no permanent damage, no difficult controls.
- **Environmental event system:** the world changes naturally. Per session:
  - 8 uncertainty events in matched pairs: 4 neutral (will the sunset change color?) and 4 possible setback (might the wind briefly interrupt flight?). Identical presentation, information access and duration.
  - 4 brief, automatically resolving interruptions (a pause in the wind, a tangled string).
  - Event order varies between matched sequences.
- **Core measures:**

| Variable | Target facet | Status |
| --- | --- | --- |
| Weather-checking under possible setbacks minus under neutral uncertainty (within person) | Anxiety | Core candidate |
| Continued checking after uncertainty resolves | Anxiety | Candidate |
| Behavior during brief interruptions (repeated inputs, switching away) | Anger | Experimental |
| Return to baseline behavior after events (flying, exploring, pace) | Vulnerability | Experimental |
| Cursor dynamics: distance, speed, path efficiency, hesitation, in matched interaction windows | Negative affect (state) | Exploratory |

- **Basis:**
  - Neuroticism predicts reactivity more reliably in weak, ambiguous situations than in clearly negative ones (Wenzel et al., *European Journal of Personality*, 2026, published online 23 Dec 2025; five laboratory studies plus a vignette study, N = 1,552; confirmed from the abstract by the research team).
  - Everyday reactivity to stressors explains Neuroticism differences (Bolger & Schilling, 1991).
  - Negative emotion lengthens and slows mouse movements (Hibbeln et al., 2017; out-of-sample R² = .17).
- **Cursor rule:** kite steering is point-and-click (choose a target), so cursor movement during comparable target choices can be compared before and after events. Never compare windows where the event itself changes the required movement.
- **Research versions:** A = pure game (final); B = same game plus brief emotion check-ins, randomized between participants. Check-ins change the reaction they measure (affect labeling reduces distress; Lieberman et al., 2011), so they never appear in version A.
- **Removed:** the ambiguous organizer message (social evaluation is not needed; weather supplies the ambiguity).
- **Run independently** of other locations.

---

## 6. Universal guardrails

These apply to every location in research mode. Location PRDs add their own.

1. No scores, profiles, percentiles or personality feedback during or after play until a scoring model is validated.
2. No rewards, praise, achievements, unlocks, counters or progress bars tied to any measured behavior.
3. No penalties, shame, disappointment or nudges for the opposite behavior.
4. No skill, timing or puzzle demands in any measured activity.
5. No hints that personality is measured during play, beyond the general consent text.
6. No bots presented as people. No invented losses or gains for real participants.
7. No lasting damage to anything the player created.
8. Opportunities are logged as *encountered* before they count; unencountered = missing, not "no".
9. Every measured choice has a fully legitimate opposite. Opening the museum after 30 seconds, never tidying, spending the festival alone, keeping one's bonus, or flying on without checking the weather are all valid ways to play.
10. Fun core (principle 11): every game has one clear goal and visible progress; every option of a measured choice gives the same progress, the same time cost and identical feedback. Progress toward the goal is therefore not "tied to a measured behavior" in the sense of guardrail 2.

---

## 7. Shared technical architecture

```
little-worlds/
├── CLAUDE.md                 # agent instructions, points to this GDD
├── GUARDRAILS.md             # Section 6 + per-location rules
├── OPEN_QUESTIONS.md
├── docs/
│   ├── little-worlds-master-GDD.md
│   ├── tiny-museum-PRD.md
│   ├── little-workshop-PRD.md
│   ├── lantern-festival-PRD.md
│   └── wind-traveller-PRD.md
├── packages/
│   ├── schema/               # zod event schemas, all locations
│   ├── measurement/          # logger, ActivityTracker, seeded RNG, transport, cursor sampler
│   └── ui-kit/               # shared cozy UI components, consent, debrief
├── apps/
│   ├── museum/
│   ├── workshop/
│   ├── festival/
│   └── kite/
├── server/                   # logging endpoint; NDJSON per study/day; idempotent (sessionId, seq)
└── analysis/                 # metrics scripts per location + combined validation notebooks
```

**Shared measurement layer** (defined in the Tiny Museum PRD, Sections 9–11):
- One event envelope: `v, studyId, participantId, sessionId, mode, seq, t, wall, type, payload`.
- ActivityTracker: active = visible tab + focus + input within the idle threshold (default 15 s). All durations reported as wall-clock and active time.
- Seeded randomization per participant; no `Math.random()` in measurement-relevant code.
- Batched transport with `sendBeacon` on page hide; server deduplicates.
- **New for the festival and the kite:** an *opportunity* event type (`opportunity_encountered`) so rates use encountered opportunities as denominators; a **cursor sampler** (kite only; 30 Hz while the game tab is active, sent in compressed batches; exploratory).

**Stack:** Vite, React 18, TypeScript (strict), Zustand, dnd-kit, Framer Motion, zod, Vitest, Playwright, Node 20 + Fastify. The festival and kite may need a 2D canvas renderer (PixiJS) for boats, water and wind; keep game state and measurement outside the renderer.

**Research configuration** per app via `research.config.json` and URL parameters (`pid`, `study`, `mode`).

---

## 8. Study design

### 8.1 Phases

| Phase | Purpose | N (approx.) | Output |
| --- | --- | --- | --- |
| 0. Playtests | Is each location fun? Do both play styles feel legitimate? | 5–10 per location | Design fixes |
| 1. Feasibility pilot | Timing, observation counts, event variation, technical stability | 30–50 | Locked event schedules and durations |
| 2. Main validation | Convergent and discriminant validity, reliability | ≈ 250 enrolled → ≈ 200 complete | Core results, preregistered |
| 3. Mode comparisons | Museum A vs. B vs. C; Kite A vs. B | Several hundred per comparison | Does the game wrapper preserve measurement? |
| 4. Confirmation | Trimmed battery on a fresh sample | ≈ 200 | Held-out validity |

194 complete participants give 80% power to detect r = .20 (two-sided, α = .05). Mode comparisons (comparing correlations between groups) need far larger samples and are run as a separate study.

### 8.2 Session plan (phase 2)

Games come before all trait questionnaires, so the questionnaires don't prime play. Kite Island runs alone.

Four sessions (since 2026-12-10: the festival is one session, Lantern Night).

| Session | Content | Est. time |
| --- | --- | --- |
| S1 | Consent · Tiny Museum (mode C) · Little Workshop | ≈ 20 min |
| S2 (2–3 days later) | Lantern Night (Extraversion, then Agreeableness; one session) | ≈ 19 min |
| S3 (2–3 days later) | Wind Traveller photo journey (version A or B, randomized between participants) | ≈ 17 min |
| S4 (same day as S3, after a break, or next day) | All questionnaires (Section 9) · debrief | ≈ 35 min |
| Retest (subsample ≈ 50, two weeks later) | Replay of one randomly assigned location with matched alternative content | ≈ 15 min |
| Diary (optional subsample) | 7-day everyday-life diary of events and emotions | ≈ 3 min/day |

Durations are estimates (`TO VERIFY` in phase 1). Pay per session plus a completion bonus. **Attrition is data:** completing all sessions on time is itself a behavioral criterion for Conscientiousness, analyzed with the dropout pattern rather than discarded.

---

## 9. Validation measures

| Measure | Purpose | Administered |
| --- | --- | --- |
| IPIP-NEO-120 (Johnson, 2014) | Reference for all five traits and 30 facets | S4 |
| HEXACO-60 | Honesty-Humility and HEXACO Agreeableness for the Lantern Night phase B and C measures | S4 |
| SVO Slider Measure (original) | Check against the in-game treasurer (SVO) | S4, after all games |
| Brief social-anxiety scale | Separates introversion from social anxiety (Lantern Night phase A) | S4 |
| Preference-for-solitude measure | Separates introversion from enjoyment of autonomy | S4 |
| Behavioral Indicators of Conscientiousness (Jackson et al., 2010) | Everyday conscientious behavior as a second criterion | S4 |
| Session completion and timeliness | Real behavioral criterion (Conscientiousness) | Throughout |
| Optional paid follow-up task | Real behavioral criterion (Conscientiousness) | After S4 |
| Careful responding in the questionnaires (attention checks, item non-response) | Real behavioral criterion (Conscientiousness) | S4 |
| Daily diary (subsample) | Everyday emotional reactivity and recovery (Neuroticism) | 7 days after S3 |
| Demographics: age, gender, gaming experience, multiplayer familiarity, art experience | Covariates | From the recruitment platform |

Specific scales for social anxiety and solitude preference are `TO VERIFY` (choose short, validated, freely usable versions).

---

## 10. Analysis plan

1. **Per-location metrics** from logs (scripts in `analysis/`), with quality flags (short sessions, > 50% idle, missing events, sequence gaps).
2. **Convergent validity:** each measure with its target facet and domain.
3. **Discriminant validity:** each measure with the other four domains; a multitrait-multimethod matrix (five traits × game vs. questionnaire); ESEM to estimate declared cross-loadings.
4. **Model choices by data type:**
   - Rates: logistic or binomial multilevel models over opportunities.
   - Time shares: log-ratio transformation.
   - Event responses (kite): repeated-measures multilevel models of change from each player's own baseline, setback vs. neutral as a within-person contrast.
   - Self vs. other effort: beneficiary × effort multilevel models.
5. **Reliability:** split-half across repeated observations within a session; test–retest (ICC) in the retest subsample.
6. **Combined prediction:** per trait, unit-weighted composites first; then cross-validated regularized models (elastic net), evaluated only on held-out data.
7. **Covariates:** age, gender, gaming experience, device; art experience (museum); multiplayer familiarity (festival).
8. **Report:** observed and reliability-corrected correlations against the success tiers (Section 2); report everything preregistered, including null results.

**Preregistration (OSF)** before phase 2: every measure's target facet, expected direction, declared cross-loadings, exclusion rules, models and success tiers.

---

## 11. Ethics and data protection

- **Consent:** describes the study as research on how people play and on personality in general terms; explains real-money bonuses, recordings used as Echoes (consent to be recorded is separate and optional), cursor tracking, and the session schedule.
- **Deception inventory:**
  - Museum, workshop and festival: none.
  - Lantern Night phases B and C: allocations and bonuses to real participants are literally true.
  - Kite: weather and interruptions are scripted game events, disclosed in the debrief.
  - The ambiguous organizer message has been removed.
- **Debrief:** explains each location's purpose, the scripted events, and that no individual personality feedback is given.
- **Wellbeing:** setbacks are minor, temporary and reversible; no escalation based on reactions; pause and withdraw at any time without losing base pay; withdrawal never counts as a personality signal on its own.
- **Data:** pseudonymous IDs only; no names or contact details in game logs; cursor data only inside the game tab. If the study runs in the EU, apply GDPR: data-protection information, a lawful basis, retention limits, and a data protection impact assessment if required for behavioral tracking. Recordings for Echoes are anonymized movement traces, not video or audio.
- **No diagnosis or individual feedback** from unvalidated gameplay, in either research or play mode.

---

## 12. Decision log

| Decision | Reason |
| --- | --- |
| Measure preferences and habits, not ability | Ability tasks measured intelligence, not personality |
| Evidence first: every core measure rests on a published finding | Invented mechanics that only *sound* right failed in earlier iterations |
| Weak situations, no right answer, equal payoffs | Personality shows when nothing dictates behavior |
| No single-item replacement claims; trait-level validation | Item-level correspondence is weak even for storified questionnaires |
| Separate games per mechanism, one world | Each trait needs a different trigger situation |
| Real recipients and recorded real players | Generosity and sociability need real people |
| Opportunity cost instead of unpleasant effort (deliveries) | Fun effort isn't a cost |
| Scheduled sandbox (festival) | Free sandboxes give every player a different test |
| Ambiguity over frustration (kite) | Neuroticism shows more in ambiguous than clearly negative situations |
| Emotion check-ins only in a separate version | Asking about feelings changes them |
| Questionnaires after all games | Prevents priming play |
| Kite Island in its own session | Prevents emotional carryover in both directions |
| Research mode separate from play mode | Scientific control and entertainment need different design choices |
| Fun core: one clear goal and visible progress; only measured choices stay neutral (2026-12-10) | The first playtest found no goal and no fun; with nothing to play for, the measured choices carried little signal |
| Lantern Festival as one session, Lantern Night (2026-12-10) | Two days made no sense to players; one evening with one goal (the lantern, then the canal lights) holds both traits in about 19 minutes |
| Study plan of four sessions (2026-12-10) | The festival is one session; the questionnaires follow Wind Traveller |

---

## 13. Known gaps and future locations

| Trait | Uncovered facets | Note |
| --- | --- | --- |
| Openness | Imagination, Intellect (until the Curiosity Cabinet / Story Portal is built), Emotionality, Liberalism | Liberalism measures political and moral attitudes; no fair game mechanic identified |
| Conscientiousness | Self-Efficacy | Inseparable from ability |
| Extraversion | Activity Level (deferred), Cheerfulness | No reliable mechanic for positive-emotion disposition |
| Agreeableness | Modesty; Trust (deferred) | — |
| Neuroticism | Depression, Immoderation; Self-Consciousness (supporting only) | Depression deliberately not induced |

**Planned future location:** a Curiosity Cabinet / Story Portal (Intellect and Imagination) based on voluntary trivia information seeking (Jach et al.) and preference for imaginary worlds (Dubourg et al., 2023), using balanced category pairings and no rewards for curiosity.

---

## 14. Open questions

1. Final session durations and gaps (phase 1).
2. Exact short scales for social anxiety and solitude preference.
3. Bonus size and exchange rate for the trading dock and deliveries; total participant pay.
4. Recruitment platform and device policy (desktop-only recommended for all research mode).
5. Whether Echoes (recorded players) enter phase 2 or a later study.
6. Diary design for the Neuroticism criterion (prompts, duration, compensation).
7. Ethics approval for scripted events, recordings, cursor tracking and real-money allocations.
8. Retrieval and full reading of Wenzel et al. (2026, *EJP*) and Wu et al. (2022) for exact figures.

---

## 15. Next deliverables

1. **Lantern Festival PRD** (both days, shared boat mechanic, scheduled sandbox, Echoes as stage 2).
2. **Wind Traveller PRD** (event system, matched sequences, cursor sampler, versions A/B).
3. **Monorepo setup** (milestone M0 of the Little Workshop PRD), moving both existing PRDs into `docs/`.
4. **Preregistration draft** from Sections 2, 9 and 10.

---

## 16. References

- Bolger, N., & Schilling, E. A. (1991). Personality and the problems of everyday life: The role of neuroticism in exposure and reactivity to daily stressors. *Journal of Personality, 59*(3), 355–386.
- Chamorro-Premuzic, T., Reimers, S., Hsu, A., & Ahmetoglu, G. (2009). Who art thou? Personality predictors of artistic preferences in a large UK sample: The importance of openness. *British Journal of Psychology, 100*(3), 501–516.
- Chamorro-Premuzic, T., Burke, C., Hsu, A., & Swami, V. (2010). Personality predictors of artistic preferences as a function of the emotional valence and perceived complexity of paintings. *Psychology of Aesthetics, Creativity, and the Arts, 4*(4), 196–204.
- Dubourg, E., & Baumard, N. (2023). Imaginary worlds through the evolutionary lens: Preference for imaginary worlds and exploratory preferences. *Scientific Reports.* (Verify exact title and volume.)
- Eisenberg, I. W., et al. (2019). Uncovering the structure of self-regulation through data-driven ontology discovery. *Nature Communications, 10*, 2319.
- Enkavi, A. Z., et al. (2019). Large-scale analysis of test–retest reliabilities of self-regulation measures. *PNAS, 116*(12), 5472–5477.
- Fleeson, W., & Gallagher, P. (2009). The implications of Big Five standing for the distribution of trait manifestation in behavior: Fifteen experience-sampling studies and a meta-analysis. *Journal of Personality and Social Psychology, 97*(6), 1097–1114.
- Galla, B. M., et al. (2014). The Academic Diligence Task (ADT). *Contemporary Educational Psychology, 39*(4), 314–325.
- Gosling, S. D., Ko, S. J., Mannarelli, T., & Morris, M. E. (2002). A room with a cue. *Journal of Personality and Social Psychology, 82*(3), 379–398.
- Hibbeln, M., Jenkins, J. L., Schneider, C., Valacich, J. S., & Weinmann, M. (2017). How is your user feeling? Inferring emotion through human–computer interaction devices. *MIS Quarterly, 41*(1), 1–21.
- Jackson, J. J., et al. (2010). What do conscientious people do? Development and validation of the Behavioral Indicators of Conscientiousness. *Journal of Research in Personality, 44*(4), 501–511.
- Johnson, J. A. (2014). Measuring thirty facets of the Five Factor Model with a 120-item public domain inventory: Development of the IPIP-NEO-120. *Journal of Research in Personality, 51*, 78–89.
- Landers, R. N., & Collmus, A. B. (2022). Gamifying a personality measure by converting it into a story. *International Journal of Selection and Assessment, 30*(1), 145–156.
- Lieberman, M. D., Inagaki, T. K., Tabibnia, G., & Crockett, M. J. (2011). Subjective responses to emotional stimuli during labeling, reappraisal, and distraction. *Emotion, 11*(3), 468–480.
- Lockwood, P. L., et al. (2017). Prosocial apathy for helping others when effort is required. *Nature Human Behaviour, 1*, 0131.
- Murphy, R. O., Ackermann, K. A., & Handgraaf, M. J. J. (2011). Measuring social value orientation. *Judgment and Decision Making, 6*(8), 771–781.
- Thielmann, I., Spadaro, G., & Balliet, D. (2020). Personality and prosocial behavior: A theoretical framework and meta-analysis. *Psychological Bulletin, 146*(1), 30–90.
- Tse, D. C. K., Lay, J. C., & Nakamura, J. (2021). Autonomy matters: Experiential and individual differences in chosen and unchosen solitary activities from three experience sampling studies. *Social Psychological and Personality Science, 13*, 946–956.
- Wenzel, M., et al. (2026). Research on individual differences in affective reactivity should use weak, ambiguous situations. *European Journal of Personality.* (Published online 23 Dec 2025; verify full reference.)
- Wu, F. Y., Mulfinger, E., Alexander, L., Sinclair, A. L., McCloy, R. A., & Oswald, F. L. (2022). Individual differences at play: An investigation into measuring Big Five personality facets with game-based assessments. *International Journal of Selection and Assessment, 30*(1).
- Zhao, K., Ferguson, E., & Smillie, L. D. (2017). Politeness and compassion differentially predict adherence to fairness norms and interventions against fairness violations in economic games. *Scientific Reports, 7*. (Verify volume and article number.)
