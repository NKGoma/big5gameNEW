# Running a study (Tiny Museum)

This guide takes Tiny Museum from the repository to participants. The game is a static site
(Vite build) plus a small log server (Fastify) that appends events to NDJSON files.

> **Little Workshop** follows the same steps with `apps/workshop` (no artworks): its config and
> consent are in `apps/workshop/public/`, `npm run check-deploy -- --app workshop` checks them,
> `npm run build` builds both apps (`apps/workshop/dist`), and the same log server takes both
> (add the workshop's origin to `ALLOWED_ORIGINS`). Analyse with
> `compute_metrics.py --module workshop`. The workshop's own deployment guide and dry run come
> with workshop M8.

```
participant browser ──(static files)── web host / CDN       https://game.example.org
        │
        └── POST /events (JSON, sendBeacon) ──► log server   https://log.example.org/events
                                                  └─ data/<studyId>/<YYYY-MM-DD>.ndjson
```

## 1. Before anything is deployed

These are research decisions (see `OPEN_QUESTIONS.md`); the code ships with PRD defaults only.

| What                                               | Where                                              | Status in the repository                                     |
| -------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------ |
| 24 public-domain artworks + complexity pre-ratings | `apps/museum/public/artworks/` (manifest + images) | **Placeholders**: must be replaced                           |
| Consent and debrief wording, approved version      | `apps/museum/public/consent.json`                  | **Placeholder**                                              |
| Rating question, anchors, counter                  | `research.config.json` `ratingScale`               | PRD default, to verify                                       |
| Idle threshold                                     | `idleThresholdMs`                                  | 15000, to verify                                             |
| Device policy                                      | `allowedDevices`                                   | desktop only (decided); `?devices=all` in development builds |
| Plaques in the walkthrough                         | `showPlaquesInWalkthrough`                         | true, to verify                                              |

### Artworks

Replace the files in `apps/museum/public/artworks/` and edit `manifest.json` (schema in
`packages/schema/src/manifest.ts`): 24 works, 6 per style, CC0 or public domain, with
`width`/`height` of the full image, a `_thumb` version, and `complexity`. Bump `version`: it is
logged in every `session_start`, and the analysis flags sessions whose manifest version differs.

```bash
npm run validate-manifest
```

Images: WebP, about 2048 px on the long side (≤ 400 KB) and 480 px thumbnails.

### Consent

`apps/museum/public/consent.json` holds the consent screen (title, paragraphs, button labels) and an
optional `debrief` shown on the end screen after the session is saved. Set `"placeholder": false`
and give it a `version`; `research.config.json` `consentVersion` must be the same string (the game
refuses to start otherwise), so the version logged in `consent_given` always names the text shown.
Guardrail 8: the text must not mention personality, Openness or what is measured.

If `completionRedirectUrl` is set, participants are redirected 1.2 s after the end screen appears,
so a long debrief belongs on the recruitment platform instead.

## 2. Configuration

`apps/museum/public/research.config.json` (copied into the build; can also be replaced on the host
after building):

```json
{
  "mode": "C",
  "studyId": "pilot1",
  "consentVersion": "ethics-2027-01",
  "showConsent": true,
  "idleThresholdMs": 15000,
  "seedPolicy": "participant",
  "ratingScale": { "...": "as approved" },
  "showPlaquesInWalkthrough": true,
  "allowedDevices": ["desktop"],
  "logEndpoint": "https://log.example.org/events",
  "allowedOrigins": ["https://game.example.org"],
  "completionRedirectUrl": "https://app.prolific.com/submissions/complete?cc=XXXX"
}
```

- `mode` is the default; links can override it with `?mode=A|B|C`. For between-subjects designs,
  give each condition its own link (`?mode=`) or its own deployment.
- `studyId` can be overridden with `?study=`. Use letters, digits, `_` and `-` only.
- `completionRedirectUrl` may contain `{pid}`, `{study}` and `{session}`.
- `allowedOrigins` is read by the log server (unless `ALLOWED_ORIGINS` is set) and must list the
  exact origin the game is served from.

Participant links: `https://game.example.org/?pid={{PARTICIPANT_ID}}&study=pilot1&mode=B` (use
the platform's placeholder for its id). Without `pid` the session gets an anonymous id and a
different artwork order on every load.

Then run the pre-deployment check. It fails on development settings (dev study id, empty or
non-https endpoint, empty origins, placeholder consent or artworks, debug builds) and lists the
`TO VERIFY` settings still at their defaults:

```bash
npm run check-deploy
```

## 3. Build and host the game

```bash
npm ci
npm run check
npm run build          # apps/museum/dist
```

Serve `apps/museum/dist` from any static host over HTTPS. Set `base` in `apps/museum/vite.config.ts` if it lives
in a sub-path. Never set `VITE_ALLOW_DEBUG=true` for a participant build (`?debug=1` is ignored in
production builds otherwise). Make sure `research.config.json` and `consent.json` are not cached
for long (the game fetches them with `cache: "no-store"`; a CDN may still need a rule).

## 4. Run the log server

```bash
npm ci
DATA_DIR=/srv/tiny-museum/data \
HOST=127.0.0.1 PORT=8787 \
ALLOWED_ORIGINS=https://game.example.org \
TRUST_PROXY=1 \
RATE_LIMIT_PER_MIN=300 \
npx tsx server/src/main.ts
```

| Variable             | Default                                   | Notes                                                           |
| -------------------- | ----------------------------------------- | --------------------------------------------------------------- |
| `PORT` / `HOST`      | 8787 / 127.0.0.1                          | Keep it on localhost behind a reverse proxy                     |
| `DATA_DIR`           | `server/data`                             | One folder per study, one file per UTC day                      |
| `ALLOWED_ORIGINS`    | `allowedOrigins` from `RESEARCH_CONFIG`   | Comma-separated exact origins                                   |
| `RESEARCH_CONFIG`    | `apps/museum/public/research.config.json` | Only read for `allowedOrigins`                                  |
| `RATE_LIMIT_PER_MIN` | 300                                       | Per client IP. A session sends about one request per 5 s        |
| `TRUST_PROXY`        | off                                       | Set to `1` behind a proxy so rate limits see the real client IP |

Put it behind a TLS-terminating reverse proxy (nginx, Caddy) that forwards `POST /events` and
`GET /health`, and run it under a process manager (systemd, pm2, a container). Example Caddy:

```
log.example.org {
  reverse_proxy 127.0.0.1:8787
}
```

What the server does: validates every event with the shared zod schema (invalid events are
dropped one by one), ignores repeats of `(sessionId, seq)` so retries and beacons are safe,
accepts `text/plain` bodies (sendBeacon), and rate-limits per IP. It stores no IP addresses or
other personal data: only what the events contain (the platform's participant id).

Back up `DATA_DIR` daily; the files are append-only. To move to a hosted database later,
implement `StorageAdapter` in `server/src/storage.ts`.

## 5. Smoke test the deployment

1. Open a participant link with a test pid (`?pid=test_smoke_1`), play to the end.
2. Check that `DATA_DIR/<studyId>/<today>.ndjson` has the session with `session_end`.
3. Run the analysis on it (below): one row, no `quality_flags` other than `short_session` if you
   were quick.
4. Repeat on each allowed device class.

## 6. Analysis

```bash
python3 -m pip install -r analysis/requirements.txt
python3 analysis/compute_metrics.py /srv/tiny-museum/data/pilot1/*.ndjson \
  --manifest apps/museum/public/artworks/manifest.json -o metrics.csv
```

See [`analysis/README.md`](../analysis/README.md) for the variable definitions and quality
flags. Test sessions (smoke tests) should be removed by participant id before analysis.

## 7. Dry run

`npm run dry-run` plays 10 scripted sessions (Modes A/B/C, desktop and phone emulation) against
local servers and writes `analysis/sample_data/dryrun.ndjson` and `metrics.csv`. It checks the
whole pipeline end to end; the data is synthetic.
