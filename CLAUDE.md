# Little Worlds — notes for Claude Code

Read [`docs/little-worlds-master-GDD.md`](docs/little-worlds-master-GDD.md) first. It is the
reference above all location PRDs: research question, design principles, universal guardrails,
shared architecture and study design. Then read the PRD of the location you are working on.

| Location                     | Trait                       | Spec                                                         | Code                      | Status             |
| ---------------------------- | --------------------------- | ------------------------------------------------------------ | ------------------------- | ------------------ |
| Tiny Museum                  | Openness                    | [`docs/tiny-museum-PRD.md`](docs/tiny-museum-PRD.md)         | `apps/museum`             | M0–M7 done         |
| Little Workshop              | Conscientiousness           | [`docs/little-workshop-PRD.md`](docs/little-workshop-PRD.md) | `apps/workshop` (from M1) | M0 (monorepo) done |
| Lantern Festival (days 1–2)  | Extraversion, Agreeableness | `docs/lantern-festival-PRD.md`                               | —                         | PRD to write       |
| Wind Traveller (Kite Island) | Neuroticism                 | `docs/wind-traveller-PRD.md`                                 | —                         | PRD to write       |

When the GDD and a location PRD disagree, flag it rather than choosing silently.

## Hard rules

- **`GUARDRAILS.md` overrides everything else.** It holds the universal guardrails (GDD §6) and
  each location's own. If a request or idea conflicts with them, the guardrail wins: flag the
  conflict instead of working around it. Run the location's manual checklist before closing a
  milestone.
- Items marked `TO VERIFY` in a PRD or the GDD are research decisions. Implement them as config
  with the stated default and track them in `OPEN_QUESTIONS.md`. Never invent a final value.
- **One shared measurement layer** (`packages/measurement` + `packages/schema`). Apps extend it;
  they never fork it. New event types go into `packages/schema`, zod-validated.
- Measurement code is deterministic and tested. No `Math.random()` in `packages/measurement`,
  `packages/schema`, `server/src`, or an app's `src` (ESLint rule; `apps/museum/test/no-math-random.test.ts`
  also scans `apps/museum/src/{measurement,modes,museum,rating}` and `packages/measurement`).
  Use the seeded PRNG in `packages/measurement/src/rng.ts`.
- The measurement layer is separate from the game layer. Game components report interactions
  through the app's session (`useMeasurement()`), a subclass of the shared `MeasurementSession`:
  `session.logger.log(type, payload)`, `session.enterPhase()`, and app trackers such as the
  museum's `session.viewing.*`. They never compute or display scores.
- Log in event handlers, not in React effects (effects can run twice). `StrictMode` is off for
  this reason.
- When unsure, choose the option that changes the player's behavior least.

## Layout

```
docs/                    master GDD + location PRDs (verbatim; not formatted by Prettier)
packages/schema          zod schemas + types shared by apps, server and scripts (events, config, manifest)
packages/measurement     shared measurement layer: Logger, ActivityTracker, seeded rng, Transport,
                         device info, MeasurementSession (base class); ./testing has FakeTime / FakePlatform
apps/museum/             Tiny Museum (Vite + React 18)
  src/measurement        MuseumSession (archive order) + ViewingTracker (artwork open/zoom/pan)
  src/modes              Mode A / B / C flows, consent, intro, end, device gate
  src/museum             room, wall slots, archive, inspect view, customize, opening, walkthrough, store
  src/rating             rating screen shared by Modes A and B
  src/ui                 shared components (zoomable image, debug console, dialogs)
  src/config             research.config.json / consent.json loading and URL overrides
  public/                research.config.json, consent.json, artworks/manifest.json + images
server/                  Fastify POST /events -> data/<studyId>/<YYYY-MM-DD>.ndjson (all apps)
analysis/                compute_metrics.py (pandas) + sample data
scripts/                 museum tooling: validate-manifest, make-placeholders, dry-run, check-deploy
e2e/                     Playwright tests (museum)
```

## Commands

```bash
npm install
npm run dev               # museum at http://localhost:5173/?mode=C&debug=1
npm run dev:server        # log server at http://127.0.0.1:8787/events
npm run check             # typecheck + lint + validate-manifest + unit tests (all workspaces)
npm run test:e2e          # Playwright (desktop Chromium + mobile emulation)
npm run validate-manifest
npm run test:analysis     # python3 -m unittest discover -s analysis
npm run dry-run           # 10 museum bot sessions -> analysis/sample_data/{dryrun.ndjson,metrics.csv}
npm run check-deploy      # production readiness of apps/museum/public
python3 analysis/compute_metrics.py server/data/<study>/*.ndjson -o metrics.csv
```

## Definition of done (per milestone)

Tests pass (unit, e2e, analysis), `validate-manifest` passes, the location's guardrail checklist
ticked, `OPEN_QUESTIONS.md` updated, `CHANGELOG.md` entry.
