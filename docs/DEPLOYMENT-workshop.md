# Running a study (Little Workshop)

This guide takes Little Workshop from the repository to participants. Like Tiny Museum
([`DEPLOYMENT.md`](DEPLOYMENT.md)), the game is a static site (Vite build) plus the shared log
server (Fastify) that appends events to NDJSON files; one log server can take both games.

```
participant browser ──(static files)── web host / CDN       https://workshop.example.org
        │
        └── POST /events (JSON, sendBeacon) ──► log server   https://log.example.org/events
                                                  └─ data/<studyId>/<YYYY-MM-DD>.ndjson
```

Development uses `apps/workshop/public/` (study `dev`, logging to the console). The participant
build takes its settings from **`apps/workshop/deploy/`** instead, and refuses to build until
they are filled in.

## 1. Research settings to fill in (TO VERIFY)

These are research decisions (`OPEN_QUESTIONS.md`, workshop PRD §17). The repository ships
them as `TO_VERIFY`, so `npm run build:research` and `check-deploy` refuse until you set them:

| What                                  | Where (in `apps/workshop/deploy/`)                     | Status                        |
| ------------------------------------- | ------------------------------------------------------ | ----------------------------- |
| Study id                              | `research.config.json` `studyId`                       | **TO_VERIFY**                 |
| Consent and debrief text, its version | `consent.json` (set `"placeholder": false`, `version`) | **Placeholder**               |
| Approved consent version              | `research.config.json` `consentVersion` (= the above)  | **TO_VERIFY**                 |
| Log endpoint (https)                  | `research.config.json` `logEndpoint`                   | **TO_VERIFY**                 |
| The game's origin, for the log server | `research.config.json` `allowedOrigins`                | **TO_VERIFY**                 |
| Completion link back to the platform  | `research.config.json` `completionRedirectUrl`         | **TO_VERIFY** (`""` for none) |

And defaults to confirm (the check lists them as warnings, it does not refuse them):

| What                               | Setting              | Default (PRD)                                                        |
| ---------------------------------- | -------------------- | -------------------------------------------------------------------- |
| Self-Discipline observation window | `disciplineWindowMs` | 180000 (open question 1)                                             |
| Sanding cue strength               | `sandingGlow`        | `"faint"` (pilot both, Q3)                                           |
| Idle threshold                     | `idleThresholdMs`    | 15000                                                                |
| Modules                            | `modules`            | commitments, sanding, train set on; planning aids off (experimental) |
| Devices                            | `allowedDevices`     | `["desktop"]` (decided)                                              |

Consent text: guardrail 10 and universal guardrail 5 — it must not mention personality,
Conscientiousness or which behaviors matter. The debrief (shown on the end screen after the
session is saved) is where the purpose can be explained.

## 2. Check and build

```bash
npm ci
npm run check                                   # typecheck, lint, unit tests
npm run test:e2e -- --app workshop              # Playwright (desktop)
npm run check-deploy -- --app workshop --public apps/workshop/deploy
npm run build:research -- --app workshop        # check-deploy, then build: apps/workshop/dist
```

`build:research` runs the same check on `apps/workshop/deploy/`, builds the app, and copies the
deploy `research.config.json` and `consent.json` into `apps/workshop/dist/` over the development
ones. Never set `VITE_ALLOW_DEBUG=true` for a participant build (the check refuses it).

Serve `apps/workshop/dist` from any static host over HTTPS (set `base` in
`apps/workshop/vite.config.ts` for a sub-path). Do not cache `research.config.json` and
`consent.json` for long.

Participant links: `https://workshop.example.org/?pid={{PARTICIPANT_ID}}` (the platform's
placeholder). `?study=` overrides the study id. With `seedPolicy: "participant"` the same pid
always gets the same answer order for the requests (the only seeded element); without `pid` the
session gets an anonymous id.

## 3. Log server

The same server as the museum ([`DEPLOYMENT.md` §4](DEPLOYMENT.md#4-run-the-log-server)). It
reads allowed origins from the museum's config by default, so set them explicitly:

```bash
DATA_DIR=/srv/little-worlds/data HOST=127.0.0.1 PORT=8787 \
ALLOWED_ORIGINS=https://workshop.example.org,https://museum.example.org \
TRUST_PROXY=1 RATE_LIMIT_PER_MIN=300 \
npx tsx server/src/main.ts
```

A workshop session sends more events than a museum session (every pickup and drop); 300
requests per minute per IP is ample (the client batches events about every 5 s).

## 4. Smoke test

1. Open a participant link with a test pid (`?pid=test_smoke_1`) on a desktop browser. Play the
   three stations to the festival and press Finish.
2. Check that `DATA_DIR/<studyId>/<today>.ndjson` has the session, three `snapshot` events with
   `trigger: "leave"`, one with `"end"`, and `session_end`.
3. Run the analysis (below): one row, `n_stations_left` 3, `festival_reached` 1, no
   `quality_flags` other than `short_session` (under 2 minutes) if you were quick. Flags are for
   review, not exclusion.
4. Remove smoke-test pids before the real analysis.

## 5. Analysis

```bash
python3 -m pip install -r analysis/requirements.txt
python3 analysis/compute_metrics.py /srv/little-worlds/data/<study>/*.ndjson --module workshop -o workshop_metrics.csv
```

One row per participant; variables and quality flags are defined in
[`analysis/README.md`](../analysis/README.md#little-workshop---module-workshop). Module columns
are empty (not zero) when the module was off or its opportunity never came (GDD §6.8).

## 6. Dry run

```bash
npm run dry-run -- --app workshop
```

Plays 10 scripted sessions (different ways of tidying, answering requests, sanding, train-set
play, one with the planning aids) against local servers and writes
`analysis/sample_data/workshop_dryrun.ndjson` and `workshop_metrics.csv`. It checks the whole
pipeline end to end; the data is synthetic.

## 7. Before the pilot

- Fill in section 1 and confirm the defaults with the team.
- Run the workshop guardrail checklist (`GUARDRAILS.md`) with a person playing, mouse and
  keyboard, tidy and untidy (PRD M7: playtest with 5 people), and listen to the sounds on real
  speakers.
- Decide whether the planning aids stay off (experimental, PRD §7.3).
