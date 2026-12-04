# Tiny Museum — notes for Claude Code

Read `PRD.md` first. It is the source of truth for scope and behavior.

## Hard rules

- **`GUARDRAILS.md` overrides everything else.** If a request or idea conflicts with it, the
  guardrail wins: flag the conflict instead of working around it. Run its manual checklist
  before closing a milestone.
- Items marked `TO VERIFY` in the PRD are research decisions. Implement them as config with the
  stated default and track them in `OPEN_QUESTIONS.md`. Never invent a final value.
- Measurement code is deterministic and tested. No `Math.random()` in `app/src/measurement`,
  `app/src/modes`, `app/src/museum`, `app/src/rating` (ESLint rule + `app/test/no-math-random.test.ts`).
  Use `app/src/measurement/rng.ts`.
- The measurement layer is separate from the game layer. Game components report interactions
  through the `MeasurementSession` (`useMeasurement()`): `session.logger.log(type, payload)`,
  `session.viewing.*`, `session.enterPhase()`. They never compute or display scores.
- Log in event handlers, not in React effects (effects can run twice). `StrictMode` is off for
  this reason.
- When unsure, choose the option that changes the player's behavior least.

## Layout

```
packages/schema   zod schemas + types shared by app, server and scripts (events, config, manifest)
app/              Vite + React 18 game
  src/measurement logger, ActivityTracker, ViewingTracker, seeded rng, transport, session
  src/modes       Mode A / B / C flows, consent, intro, end, device gate
  src/museum      room, wall slots, archive, inspect view, customize, opening, walkthrough, store
  src/rating      rating screen shared by Modes A and B
  src/ui          shared components (zoomable image, debug console, dialogs)
  src/config      research.config.json loading and URL overrides
  public/         research.config.json, artworks/manifest.json + images
server/           Fastify POST /events -> data/<studyId>/<YYYY-MM-DD>.ndjson
analysis/         compute_metrics.py (pandas) + sample data
scripts/          validate-manifest.ts, make-placeholders.ts, dry-run.ts, check-deploy.ts
e2e/              Playwright tests
```

## Commands

```bash
npm install
npm run dev               # game at http://localhost:5173/?mode=C&debug=1
npm run dev:server        # log server at http://127.0.0.1:8787/events
npm run check             # typecheck + lint + validate-manifest + unit tests
npm run test:e2e          # Playwright (desktop Chromium + mobile emulation)
npm run validate-manifest
npm run test:analysis     # python3 -m unittest discover -s analysis
npm run dry-run           # 10 bot sessions -> analysis/sample_data/{dryrun.ndjson,metrics.csv}
npm run check-deploy      # production readiness of app/public
python3 analysis/compute_metrics.py server/data/<study>/*.ndjson -o metrics.csv
```

## Definition of done (per milestone)

Tests pass, `validate-manifest` passes, guardrail checklist ticked, `OPEN_QUESTIONS.md`
updated, `CHANGELOG.md` entry.
