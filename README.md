# Little Worlds

Cozy web games for PhD research on game-based measurement of the Big Five: five small places,
each built around a different way personality shows in behavior. See
[`docs/little-worlds-master-GDD.md`](docs/little-worlds-master-GDD.md) for the whole project,
[`GUARDRAILS.md`](GUARDRAILS.md) for the hard rules, and [`OPEN_QUESTIONS.md`](OPEN_QUESTIONS.md)
for decisions awaiting the research team.

| Location        | Trait                | Spec                                                                   | Code                                             |
| --------------- | -------------------- | ---------------------------------------------------------------------- | ------------------------------------------------ |
| Tiny Museum     | Openness             | [`docs/tiny-museum-PRD.md`](docs/tiny-museum-PRD.md)                   | `apps/museum` (complete)                         |
| First Shift     | Openness (prototype) | [`docs/first-shift-openness-PRD.md`](docs/first-shift-openness-PRD.md) | `apps/taxi` (complete)                           |
| Little Workshop | Conscientiousness    | [`docs/little-workshop-PRD.md`](docs/little-workshop-PRD.md)           | `apps/workshop` (M3: full session + commitments) |

All apps share one measurement layer (`packages/schema`, `packages/measurement`), the shared
screens in `packages/ui-kit` (consent, debrief) and one log server (`server/`).

## Tiny Museum

The player builds a small exhibition from 24 artworks; the game logs how they engage with the
artworks.

## Quick start

```bash
npm install
npm run dev
```

Open <http://localhost:5173/?mode=C&debug=1> (`mode=A|B|C`, `pid=<participant id>`,
`study=<study id>`, `debug=1` shows the event console). With an empty `logEndpoint`, events go
to the browser console and `Shift+L` downloads them as NDJSON.

To log to the local server:

```bash
ALLOWED_ORIGINS=http://localhost:5173 npm run dev:server
```

and set `"logEndpoint": "http://127.0.0.1:8787/events"` in `apps/museum/public/research.config.json`.

## Little Workshop

The player builds three wooden toys at a workbench; the game logs what the workshop looks like
when they leave each station. M2 has the whole session: the sailboat, the locomotive and the
birdhouse, the walks between them and the festival finale. M3 adds the commitments module:
villagers' requests and the request shelf.

```bash
npm run dev:workshop
```

Open <http://localhost:5175/?debug=1> (`pid`, `study` and `debug` as in the museum).

## Checks

```bash
npm run check          # typecheck, lint, manifest validation, unit tests
npm run test:e2e       # Playwright end-to-end tests (add `-- --app museum` or `-- --app workshop`)
npm run test:analysis  # analysis script tests (Python 3 + pandas)
npm run dry-run        # 10 scripted museum sessions -> analysis/sample_data/ (metrics table)
npm run check-deploy   # is apps/museum/public ready for participants? (`-- --app workshop`)
```

## Analysis

```bash
python3 analysis/compute_metrics.py server/data/<study>/*.ndjson -o metrics.csv
python3 analysis/compute_metrics.py server/data/<study>/*.ndjson --module workshop -o workshop.csv
```

One row per participant (per location) with candidate variables and quality flags; see
[`analysis/README.md`](analysis/README.md).

See [`CLAUDE.md`](CLAUDE.md) for the repository layout and conventions, and
[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for running a study.
