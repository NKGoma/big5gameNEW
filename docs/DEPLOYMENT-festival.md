# Running a study (Lantern Festival: Lantern Night)

This guide takes Lantern Festival from the repository to participants. Like the other locations
([`DEPLOYMENT.md`](DEPLOYMENT.md), [`DEPLOYMENT-workshop.md`](DEPLOYMENT-workshop.md)), the game is
a static site plus the shared log server. Since the Lantern Night redesign
([`lantern-night-redesign.md`](lantern-night-redesign.md)) the festival is **one session of about
19 minutes**: phase A, make your lantern (Extraversion); phase B, the treasurer's boat (SVO);
phase C, light the canal (Agreeableness); then the parade and the bonus summary. One link, one
consent, one deploy folder; no boat profile is kept between sessions.

```
participant browser ──(static files)── web host     https://festival.example.org/
        │
        └── POST /events ─────────────► log server   https://log.example.org/events
                                          └─ data/<studyId>/<YYYY-MM-DD>.ndjson
```

Development uses `apps/festival/public/` (study `dev`, logging to the console, `?speed=` and
`?debug=1` for testing). The participant build takes its settings from **`apps/festival/deploy/`**
and refuses to build until they are filled in.

## 1. Research settings to fill in (TO VERIFY)

The repository ships these as `TO_VERIFY`; `check-deploy` and `build:research` refuse until they
are set:

| What                                  | Where (`apps/festival/deploy/`)                       | Status                          |
| ------------------------------------- | ----------------------------------------------------- | ------------------------------- |
| Study id                              | `research.config.json` `studyId`                      | **TO_VERIFY**                   |
| Consent and debrief text, its version | `consent.json` (`"placeholder": false`, `version`)    | **Placeholder**                 |
| Approved consent version              | `research.config.json` `consentVersion` (= the above) | **TO_VERIFY**                   |
| Log endpoint (https)                  | `research.config.json` `logEndpoint`                  | **TO_VERIFY**                   |
| The game's origin, for the log server | `research.config.json` `allowedOrigins`               | **TO_VERIFY**                   |
| Completion link                       | `research.config.json` `completionRedirectUrl`        | **TO_VERIFY** (`""` for none)   |
| Token rate and its wording            | `research.config.json` `tokenRate`, `tokenRateLabel`  | **TO_VERIFY** (open question 2) |

`profileEndpoint` stays `""`: Lantern Night keeps no boat profile (the check warns if it is set).
The two-day settings `day`, `afternoonMs` and `deliveriesMs` are refused if left in the file.

Defaults to confirm (warnings, not refusals): `makingMs` 540000 and `deliveryMs` 300000 (active
time of phases A and C), `piecesRequired` 4, `piecesMax` 8, `floatTestMs` 30000, `activityWatchMs`
30000, `groupDecisionWaitMs` 6000, `proximityRadius` 0.15, `cargoSpeedFactor` 0.208,
`idleThresholdMs` 15000; the data files `apps/festival/data/svo-primary.json` (open question 1)
and `delivery-menus.json` (open question 3; 12 menus in two balanced blocks). The P2 modules
(`modules`) stay off: they are not built yet (F9), and the check refuses them. `timeScale` must
be 1.

Consent text: universal guardrail 5 — no mention of personality or of which behaviors matter.
The token disclosure at the treasurer's boat (festival PRD §6.2) is in the game and must stay
true: tokens are paid (section 6), the other participant is real and chosen later. Ethics
approval for real-money allocations is open question 6.

## 2. Check and build

```bash
npm ci
npm run check                                   # typecheck, lint, unit tests
npm run test:e2e -- --app festival              # Playwright (desktop)
npm run check-deploy -- --app festival          # apps/festival/deploy
npm run build:research -- --app festival        # check, then apps/festival/dist
```

The app is built with relative paths into `apps/festival/dist`, with the deploy folder's
`research.config.json` and `consent.json`. Host the folder at one address. Never set
`VITE_ALLOW_DEBUG=true` for a participant build (the check refuses it; without it `?speed=` and
the debug controls are ignored).

Participant link (the platform's id placeholder):

- `https://festival.example.org/?pid={{PARTICIPANT_ID}}`

The pid keys the analysis (one row per participant) and the payouts. With `seedPolicy:
"participant"` a reload repeats the participant's seeded orders (spots, moments, button orders,
SVO items, menus).

## 3. Log server

The shared server ([`DEPLOYMENT.md` §4](DEPLOYMENT.md#4-run-the-log-server)). Its profile route
(`/profile/…`) was used by the two-day festival only; Lantern Night does not call it.

```bash
DATA_DIR=/srv/little-worlds/data HOST=127.0.0.1 PORT=8787 \
ALLOWED_ORIGINS=https://festival.example.org \
TRUST_PROXY=1 RATE_LIMIT_PER_MIN=300 \
npx tsx server/src/main.ts
```

A festival session sends a position sample every second of active play on the map; the client
batches events about every 5 s, so 300 requests per minute per IP is ample.

## 4. Smoke test

1. Open the link with a test pid on a desktop browser: make the lantern (phase A), answer the
   float test, split the parade tokens at the treasurer's boat, deliver a box of lights or two,
   answer the parade finale, watch the parade, Finish.
2. `DATA_DIR/<studyId>/` has the session: `phase_start` for `making`, `treasurer` and `delivery`,
   `lantern_complete`, `svo_paid_item`, `canal_lit`, `finale_position`, `bonus_summary` and
   `session_end`.
3. Run the analysis and the payouts (below) on the smoke data: one row; a payout row flagged
   `no_other_participant` (alone).
4. Remove smoke-test pids before the real analysis and the payout.

## 5. Analysis

```bash
python3 -m pip install -r analysis/requirements.txt
python3 analysis/compute_metrics.py /srv/little-worlds/data/<study>/*.ndjson --module festival \
  -o festival_metrics.csv --choices festival_choices.csv
```

One row per participant with the candidate variables of phases A, B and C (never combined into a
score), and one row per delivery choice for a choice model. Definitions and flags:
[`analysis/README.md`](../analysis/README.md).

## 6. Payouts (parade tokens)

After data collection:

```bash
python3 analysis/festival_payouts.py /srv/little-worlds/data/<study>/*.ndjson --seed <N> --rate <money per token> -o payouts.csv
```

The ledger comes from the logs: each participant's paid manifest and the crates delivered.
Every allocator's "another participant" tokens go to a participant drawn by a seeded derangement
within the study (never themselves; everybody receives from exactly one allocator). Record the
seed with the payout. Each bonus = own tokens + tokens received (× rate). Only a participant's
first session counts; check the `flags` column before paying. The recipient pool, the
rate, caps and rounding are open question 2 (`OPEN_QUESTIONS.md`).

## 7. Dry run

```bash
npm run dry-run -- --app festival                  # clocks at 4×, three bots at a time
npm run dry-run -- --app festival --speed 1 --bots 2 --name festival_realtime   # the real-time check: ~20 minutes
```

Ten scripted participants play one Lantern Night each (solo and social lantern makers, quiet
sources, float test alone or with the group; keeping, giving, the joint maximum or the middle at
the treasurer; every kind of delivery choice, a rest, an idle period; both parade finales) against
local servers and write `analysis/sample_data/festival_dryrun.ndjson`, `festival_metrics.csv`,
`festival_choices.csv` and `festival_payouts.csv`. At 4× phases A and C take a quarter of their
active time (activities, the float test, trips and rests are never sped up), so every row carries
the `time_scaled` flag. Each bot has its own browser; `--parallel n` changes how many play at once
(the map is a canvas: a few software-rendered maps fill a small machine). It checks the whole
pipeline end to end; the data is synthetic. Run the real-time check (two bots, the solo "keep"
player and the social "give" player, at research timing) before a pilot: watching times, the 20 s
moment delays and sunset are only seen at their real length there. Do not edit the app while a
dry run plays: the bots run on the development server, which reloads on every change.

## 8. Before the pilot

- Fill in section 1 and confirm the defaults with the team.
- Run the festival guardrail checklist (`GUARDRAILS.md`, including the fun-core rule) with people
  playing the whole session, mouse and keyboard (5 playtesters), and listen to the music on real
  speakers.
- Decide the token rate, budget and caps, and get the ethics approval for real-money allocations.
- Compare the six SVO items in `apps/festival/data/svo-primary.json` with Murphy, Ackermann &
  Handgraaf (2011) by hand (open question 1): the repository's check only compares the file with
  the PRD's values.
- Run the real-time dry run (section 7) and look at the `low_fps` flag and `fps_median` in the
  pilot's table: a game that stutters on a participant's laptop changes how
  they play.
