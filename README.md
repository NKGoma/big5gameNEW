# Tiny Museum

A short, cozy web game used in PhD research on game-based measurement of Openness to Experience
(Artistic Interests). The player builds a small exhibition from 24 artworks; the game logs how
they engage with the artworks. See [`PRD.md`](PRD.md) for the full specification,
[`GUARDRAILS.md`](GUARDRAILS.md) for the hard rules, and [`OPEN_QUESTIONS.md`](OPEN_QUESTIONS.md)
for decisions awaiting the research team.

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

and set `"logEndpoint": "http://127.0.0.1:8787/events"` in `app/public/research.config.json`.

## Checks

```bash
npm run check          # typecheck, lint, manifest validation, unit tests
npm run test:e2e       # Playwright end-to-end tests
npm run test:analysis  # analysis script tests (Python 3 + pandas)
npm run dry-run        # 10 scripted sessions -> analysis/sample_data/ (metrics table)
npm run check-deploy   # is app/public ready for participants?
```

## Analysis

```bash
python3 analysis/compute_metrics.py server/data/<study>/*.ndjson -o metrics.csv
```

One row per participant with candidate variables and quality flags; see
[`analysis/README.md`](analysis/README.md).

See [`CLAUDE.md`](CLAUDE.md) for the repository layout and conventions, and
[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for running a study.
