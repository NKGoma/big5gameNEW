# Running a study (Lantern Festival)

This guide takes Lantern Festival from the repository to participants. Like the other locations
([`DEPLOYMENT.md`](DEPLOYMENT.md), [`DEPLOYMENT-workshop.md`](DEPLOYMENT-workshop.md)), the game is
a static site plus the shared log server. The festival has **two days** (day 1 Extraversion, day 2
Agreeableness), played in two sessions, and uses the log server's profile store to carry the
cosmetic boat design from day 1 to day 2.

```
participant browser ──(static files)── web host     https://festival.example.org/day1/  and  /day2/
        │
        ├── POST /events ─────────────► log server   https://log.example.org/events
        │                                 └─ data/<studyId>/<YYYY-MM-DD>.ndjson
        └── GET/PUT /profile/<study>/<pid> ─► the same server (boat design only)
                                          └─ data/<studyId>/profiles/
```

Development uses `apps/festival/public/` (study `dev`, logging to the console, `?day=` and
`?speed=` for testing). The participant builds take their settings from
**`apps/festival/deploy/day1/`** and **`apps/festival/deploy/day2/`**, and refuse to build until
they are filled in.

## 1. Research settings to fill in (TO VERIFY)

The repository ships these as `TO_VERIFY`; `check-deploy` and `build:research` refuse until they
are set, in **both** day folders:

| What                                     | Where (`deploy/day1/` and `deploy/day2/`)                 | Status                              |
| ---------------------------------------- | --------------------------------------------------------- | ----------------------------------- |
| Study id (the same on both days)         | `research.config.json` `studyId`                          | **TO_VERIFY**                       |
| Consent and debrief text, its version    | `consent.json` (`"placeholder": false`, `version`)        | **Placeholder**                     |
| Approved consent version                 | `research.config.json` `consentVersion` (= the above)     | **TO_VERIFY**                       |
| Log endpoint (https, the same both days) | `research.config.json` `logEndpoint`                      | **TO_VERIFY**                       |
| Profile endpoint (https, the same)       | `research.config.json` `profileEndpoint` (`…/profile`)    | **TO_VERIFY** (`""`: no carry-over) |
| The game's origin, for the log server    | `research.config.json` `allowedOrigins`                   | **TO_VERIFY**                       |
| Completion link per day                  | `research.config.json` `completionRedirectUrl`            | **TO_VERIFY** (`""` for none)       |
| Token rate and its wording (day 2)       | `day2/research.config.json` `tokenRate`, `tokenRateLabel` | **TO_VERIFY** (open question 2)     |

Defaults to confirm (warnings, not refusals): `afternoonMs` 600000 (open question 7),
`activityWatchMs` 30000, `groupDecisionWaitMs` 6000, `proximityRadius` 0.15 (day 1);
`cargoSpeedFactor` 0.208 and `deliveriesMs` 480000 (day 2); `idleThresholdMs` 15000; the data
files `apps/festival/data/svo-primary.json` (open question 1) and `delivery-menus.json` (open
question 3). The P2 modules (`modules`) stay off: they are not built yet (F9), and the check
refuses them. `timeScale` must be 1.

Consent text: universal guardrail 5 — no mention of personality or of which behaviors matter.
Day 2's token disclosure is in the game (festival PRD §6.2) and must stay true: tokens are paid
(section 6), the other participant is real and chosen later. Ethics approval for real-money
allocations is open question 6.

## 2. Check and build

```bash
npm ci
npm run check                                   # typecheck, lint, unit tests
npm run test:e2e -- --app festival              # Playwright (desktop)
npm run check-deploy -- --app festival          # both day folders
npm run build:research -- --app festival        # check, then apps/festival/dist/day1 and dist/day2
```

The app is built once with relative paths and copied into `dist/day1` and `dist/day2`, each with
its day's `research.config.json` and `consent.json`. Host the two folders at two addresses (for
example `/day1/` and `/day2/`). Never set `VITE_ALLOW_DEBUG=true` for a participant build (the
check refuses it; without it `?speed=` and the debug controls are ignored).

Participant links (the platform's id placeholder):

- day 1: `https://festival.example.org/day1/?pid={{PARTICIPANT_ID}}`
- day 2: `https://festival.example.org/day2/?pid={{PARTICIPANT_ID}}`

Use the same pid on both days: it keys the boat design, the analysis (one row per participant,
both days) and the payouts. With `seedPolicy: "participant"` a reload repeats the participant's
seeded orders (spots, moments, SVO items, crate positions).

## 3. Log server

The shared server ([`DEPLOYMENT.md` §4](DEPLOYMENT.md#4-run-the-log-server)); it also serves the
profile store under the same data folder:

```bash
DATA_DIR=/srv/little-worlds/data HOST=127.0.0.1 PORT=8787 \
ALLOWED_ORIGINS=https://festival.example.org \
TRUST_PROXY=1 RATE_LIMIT_PER_MIN=300 \
npx tsx server/src/main.ts
```

A festival session sends a position sample every second of active play on the day 1 map; the
client batches events about every 5 s, so 300 requests per minute per IP is ample.

## 4. Smoke test

1. Open the day 1 link with a test pid on a desktop browser, customize the boat, play until
   sunset, release the lantern, Finish. Then open the day 2 link with the same pid: the boat must
   be the one customized; fill the manifests, deliver a crate or two, watch the parade, Finish.
2. `DATA_DIR/<studyId>/` has both sessions (`day_start` with `day` 1 and 2, `profile: "loaded"` on
   day 2) and `session_end` twice; `profiles/` has the pid's design.
3. Run the analysis and the payouts (below) on the smoke data: one row, no flags but
   `short_session` if you were quick; a payout row flagged `no_other_participant` (alone).
4. Remove smoke-test pids before the real analysis and the payout.

## 5. Analysis

```bash
python3 -m pip install -r analysis/requirements.txt
python3 analysis/compute_metrics.py /srv/little-worlds/data/<study>/*.ndjson --module festival \
  -o festival_metrics.csv --choices festival_choices.csv
```

One row per participant with both days' candidate variables (never combined into a score), and
one row per delivery choice for a choice model. Definitions and flags:
[`analysis/README.md`](../analysis/README.md).

## 6. Payouts (day 2 tokens)

After data collection:

```bash
python3 analysis/festival_payouts.py /srv/little-worlds/data/<study>/*.ndjson --seed <N> --rate <money per token> -o payouts.csv
```

The ledger comes from the logs: each participant's paid manifest and the crates delivered.
Every allocator's "another participant" tokens go to a participant drawn by a seeded derangement
within the study (never themselves; everybody receives from exactly one allocator). Record the
seed with the payout. Each bonus = own tokens + tokens received (× rate). Only a participant's
first day 2 session counts; check the `flags` column before paying. The recipient pool, the
rate, caps and rounding are open question 2 (`OPEN_QUESTIONS.md`).

## 7. Dry run

```bash
npm run dry-run -- --app festival                  # clocks at 4×, three bots at a time: about 30 minutes
npm run dry-run -- --app festival --speed 1        # research timing: about 20 minutes per participant
npm run dry-run -- --app festival --speed 1 --bots 2 --name festival_realtime   # the real-time check: ~25 minutes
```

Ten scripted participants play day 1 and day 2 (declining or accepting, solo, companion or group
spots, quiet docks; keeping, giving, the joint maximum or the middle; every kind of crate choice,
a rest, an idle period) against local servers and write `analysis/sample_data/festival_dryrun.ndjson`,
`festival_metrics.csv`, `festival_choices.csv` and `festival_payouts.csv`. At 4× the afternoon and
the deliveries take a quarter of their active time (activities, trips and rests are never sped
up), so every row carries the `time_scaled` flag. Each bot has its own browser; `--parallel n`
changes how many play at once (the map is a canvas: a few software-rendered maps fill a small
machine). It checks the whole pipeline end to end; the data is synthetic. Run the real-time check (two bots,
the solo "keep" player and the social "give" player, both days at research timing) before a
pilot: watching times, the 20 s moment delays and sunset are only seen at their real length there.
Do not edit the app while a dry run plays: the bots run on the development server, which reloads
on every change.

## 8. Before the pilot

- Fill in section 1 and confirm the defaults with the team.
- Run the festival guardrail checklist (`GUARDRAILS.md`) with people playing both days, mouse and
  keyboard (PRD F7: playtest with 5 people per day), and listen to the music on real speakers.
- Decide the token rate, budget and caps, and get the ethics approval for real-money allocations.
- Compare the six SVO items in `apps/festival/data/svo-primary.json` with Murphy, Ackermann &
  Handgraaf (2011) by hand (open question 1): the repository's check only compares the file with
  the PRD's values.
- Run the real-time dry run (section 7) and look at the `low_fps` flag and `d1_fps_median` /
  `d2_fps_median` in the pilot's table: a game that stutters on a participant's laptop changes how
  they play.
