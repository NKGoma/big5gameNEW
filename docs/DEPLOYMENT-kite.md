# Running a study (Wind Traveller)

This guide takes Wind Traveller (Kite Island) from the repository to participants. Like the other
locations ([`DEPLOYMENT.md`](DEPLOYMENT.md), [`DEPLOYMENT-workshop.md`](DEPLOYMENT-workshop.md),
[`DEPLOYMENT-festival.md`](DEPLOYMENT-festival.md)), the game is a static site plus the shared log
server. It runs alone in its session (GDD §8.2, S4, about 20 minutes).

```
participant browser ──(static files)── web host     https://kite.example.org/
        │
        └── POST /events ─────────────► log server   https://log.example.org/events
                                          └─ data/<studyId>/<YYYY-MM-DD>.ndjson
```

Development uses `apps/kite/public/` (study `dev`, version A, logging to the console, `?speed=`,
`?version=`, `?sequence=` and the hash words `#debug+speed4+B+S2` for testing). The participant
build takes its settings from **`apps/kite/deploy/`** and refuses to build until they are filled
in.

## 1. Research settings to fill in (TO VERIFY)

The repository ships these as `TO_VERIFY`; `check-deploy` and `build:research` refuse until they
are set:

| What                                     | Where (`apps/kite/deploy/`)                           | Status          |
| ---------------------------------------- | ----------------------------------------------------- | --------------- |
| Study id                                 | `research.config.json` `studyId`                      | **TO_VERIFY**   |
| Consent, cursor box and debrief, version | `consent.json` (`"placeholder": false`, `version`)    | **Placeholder** |
| Approved consent version                 | `research.config.json` `consentVersion` (= the above) | **TO_VERIFY**   |
| Log endpoint (https)                     | `research.config.json` `logEndpoint`                  | **TO_VERIFY**   |
| The game's origin, for the log server    | `research.config.json` `allowedOrigins`               | **TO_VERIFY**   |
| Completion link                          | `research.config.json` `completionRedirectUrl`        | **TO_VERIFY**   |

Fixed by the check (refusals): `version` must be `"randomized"` (A/B drawn per participant from
the seed and logged in `session_start.version`, decided after K6; a fixed "A" is for demo builds
only), `sequencePolicy` `"counterbalanced"` (S1/S2, or R1/R2 with `retest`), `timeScale` 1, no
`VITE_ALLOW_DEBUG`. `consent.json` must have the optional cursor checkbox (`optionalConsentLabel`,
PRD §9; unchecked by default) and a debrief saying that the weather was scripted and the same for
everyone, with no individual feedback (PRD §12.7).

Defaults to confirm (warnings): the windows and landscape length (`landscapeMs` 300000,
`baselineMs` 30000, `resolutionMs` 20000, `interruptionMs` 8000, `recoveryMs` 45000; open
question 2, after the feasibility pilot), `idleThresholdMs` 15000, `kiteIdleMs` 45000, and the
data files `apps/kite/data/weather-events.json` and `sequences/*.json` (wording, open question 1).

Consent text: universal guardrail 5 (no mention of personality or of which behaviors matter) and
the wind traveller rules (PRD §12): Pause and Stop are always available and stopping keeps the full
base payment. Ethics approval for the scripted weather and the cursor recording is open
question 4.

## 2. Check and build

```bash
npm ci
npm run check                               # typecheck, lint, unit tests
npm run test:e2e -- --app kite              # Playwright (desktop)
npm run check-deploy -- --app kite          # apps/kite/deploy
npm run build:research -- --app kite        # check, then apps/kite/dist with the deploy settings
```

Participant link (the platform's id placeholder): `https://kite.example.org/?pid={{PARTICIPANT_ID}}`.
With `seedPolicy: "participant"` a reload repeats the participant's version and sequence.

**Retest subsample** (open question 5): a second build with `"retest": true` in its
`research.config.json` plays the retest sequences R1/R2 (S1's and S2's structure with other
captions and a mist cue instead of clouds). The draw uses the same seed, so a participant who
played S1 gets R1 and S2 gets R2. Host it at its own address.

## 3. Log server

The shared server ([`DEPLOYMENT.md` §4](DEPLOYMENT.md#4-run-the-log-server)):

```bash
DATA_DIR=/srv/little-worlds/data HOST=127.0.0.1 PORT=8787 \
ALLOWED_ORIGINS=https://kite.example.org \
TRUST_PROXY=1 RATE_LIMIT_PER_MIN=300 \
npx tsx server/src/main.ts
```

With cursor consent the game sends a `cursor_batch` (30 samples per second, delta-encoded) at most
every 5 s; events are batched about every 5 s, so 300 requests per minute per IP is ample.

## 4. Smoke test

1. Open the link with a test pid on a desktop browser, tick the cursor box, design a kite, fly
   through the meadow, the coast and the summit photographing the two wonders of each (about 18
   minutes; "Travel on" waits for them), read grandma's postcard, Finish.
   Note the version shown: version B has short check-ins after the design, after weather changes
   and at the end.
2. Open it again with another pid, leave the box unticked, and Stop from the pause menu during the
   meadow: the end screen and debrief appear as after a normal end.
3. `DATA_DIR/<studyId>/` has both sessions: `session_start` with `module: "kite"`, `version` and
   `sequence`; `cursor_consent` true / false; `cursor_batch` only in the first; in the first, six
   `photo_snap` with `subjectType: "wonder"`, three `landscape_overtime` and `postcard_shown`;
   `session_end` with `finish` and `stopped`.
4. Run the analysis (below) on the smoke data: two rows; the second flagged `stopped`,
   `events_incomplete` and `cursor_declined`. Remove smoke-test pids before the real analysis.

## 5. Analysis

```bash
python3 -m pip install -r analysis/requirements.txt
python3 analysis/compute_metrics.py /srv/little-worlds/data/<study>/*.ndjson --module kite \
  -o kite_metrics.csv --events kite_events.csv --consent-compare kite_consent.csv
```

`kite_events.csv` (one row per participant × weather event) is the table for the multilevel
models; `kite_metrics.csv` has per-participant summaries for inspection and the quality flags;
`kite_consent.csv` compares those who ticked the cursor box with those who did not. Definitions,
flags and the model specification: [`analysis/README.md`](../analysis/README.md#wind-traveller---module-kite).

## 6. Dry runs

```bash
npm run dry-run -- --app kite                 # 10 bots at 4× (research settings: version randomized)
npm run dry-run -- --app kite --realtime      # 4 bots at research speed, 2 per version (about 40 min)
```

Both write to `analysis/sample_data/` (`kite_*`, `kite_realtime_*`): synthetic data that tests the
pipeline, not the game's psychometrics.
