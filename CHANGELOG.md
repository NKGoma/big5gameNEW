# Changelog

## M0 — Setup

- npm workspaces: `packages/schema` (zod schemas for events, config, manifest), `app`, `server`.
- TypeScript strict, ESLint (incl. `Math.random` ban in measurement-relevant code), Prettier,
  Vitest, Playwright, GitHub Actions CI.
- Research config loading with URL overrides (`mode`, `study`, `pid`, `debug`).
- 24 generated placeholder artworks (`npm run make-placeholders`) and `npm run validate-manifest`.
- `CLAUDE.md`, `GUARDRAILS.md`, `OPEN_QUESTIONS.md`, `PRD.md`.
