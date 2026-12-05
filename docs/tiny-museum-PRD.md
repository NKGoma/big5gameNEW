# Tiny Museum — Product Requirements Document (PRD)

**Version:** 1.0 · **Date:** 2026-12-04 · **Status:** Ready for implementation
**Audience:** Claude Code (implementing agent) and the research team
**Project:** PhD research — game-based measurement of Openness to Experience (Big Five), facet Artistic Interests

---

## 0. Instructions for Claude Code

Read this whole document before writing code. Then:

1. **Work milestone by milestone** (Section 17). Finish, test and commit each milestone before starting the next.
2. **The guardrails in Section 13 are hard rules.** If a feature request, a design idea or your own judgment conflicts with them, the guardrail wins. Flag the conflict instead of working around it.
3. **Items marked `TO VERIFY` are research decisions, not engineering ones.** Implement them as configuration with the stated default, and list them in `OPEN_QUESTIONS.md`. Never invent a final value.
4. **Measurement code must be deterministic and tested.** Event logging, randomization and mode gating (Sections 9–11) need unit tests before any visual polish.
5. **Keep the measurement layer separate from the game layer.** Game components emit events through one logger API. They never compute or display scores.
6. **When unsure, choose the option that changes the player's behavior least.**

---

## 1. Summary

Tiny Museum is a short, cozy, illustrated web game. The player inherits a small empty museum, 24 artworks arrive, and the player builds an exhibition they would enjoy visiting. There is no winning, losing, timer, budget or quality score.

In the background, the game logs how the player engages with the artworks (opening, inspecting, zooming, revisiting, favoriting, displaying, customizing). Researchers use these logs to test whether they reflect **Openness to Experience**, primarily the **Artistic Interests** facet of the IPIP-NEO-120.

**Core principle:** *The player creates something they enjoy. The system observes how they choose to create it.*

The game ships in three research configurations (Section 4):

| Mode | Name | What the player does | Purpose |
| --- | --- | --- | --- |
| A | Research baseline | Rates 24 artworks one by one on a 7-point liking scale | Replicates the published method |
| B | Gamified measurement | Same ratings, inside the museum's look and story, then builds the museum | Tests whether the game wrapper preserves the measurement |
| C | Pure gameplay | Builds the museum. No ratings. | The intended final game |

---

## 2. Scientific basis (context for the developer)

- **Published foundation:** Chamorro-Premuzic, Reimers, Hsu & Ahmetoglu (2009), *British Journal of Psychology*, 100(3), 501–516. N = 91,692. Participants rated 24 paintings from four styles (cubism, renaissance, impressionism, Japanese art). Openness to Experience was the strongest and only consistent personality correlate of art preferences, both overall and by style. Age and gallery visits also raised overall preference.
- **Complexity matters:** Chamorro-Premuzic, Burke, Hsu & Swami (2010) found stronger personality links when paintings were grouped by consensual ratings, especially for complex art. Each artwork therefore carries a pre-rated complexity value (Section 6).
- **Modes A and B copy the published method.** Mode C is a new, unvalidated measure. The whole point of the study is to find out whether C works.
- **Preference, not ability.** Nothing in the game tests skill. All paths are equally legitimate.

The developer does not need to implement any scoring model. Analysis happens offline (Section 12).

---

## 3. Goals and non-goals

### Goals

- G1. A game people enjoy for its own sake: tactile, beautiful, calm.
- G2. Complete, accurate, validated behavioral logs for every session.
- G3. Three research modes from one codebase, selected by URL parameter.
- G4. Runs in modern desktop and mobile browsers; deployable as a static site plus a small logging endpoint.
- G5. Natural session length of about 3–6 minutes, with no enforced limit.

### Non-goals (do not build)

- Personality scores, results screens or "your type" feedback.
- Accounts, login, multiplayer, leaderboards, sharing to social media.
- Progression, unlocks, currencies, achievements, rare items.
- Any additional museum rooms or town locations (future work, Section 19).

---

## 4. Research modes

The mode comes from the URL (`?mode=A|B|C`). Default for local development: `C`. Participants are randomly assigned to one mode by the recruitment platform or the study server, never inside the game. A participant must never play more than one mode.

### Mode A — Research baseline

```
Consent → Intro (1 screen) → Rating sequence (24 artworks) → Thank you / redirect
```

- One artwork at a time, centered on a neutral background. Artwork order randomized per participant (Section 10).
- Below the artwork: the 7-point liking scale (Section 8.1). Selecting a value advances automatically after 300 ms.
- No back navigation. No skipping. No museum, no customization.
- Inspection (zoom) **allowed** and logged, with the same controls as Mode C, so viewing behavior is comparable across modes.

### Mode B — Gamified measurement

```
Consent → Intro → Archive rating sequence (24 artworks, museum-styled) → Museum building (as Mode C) → Opening → Walkthrough → Thank you / redirect
```

- Rating phase: identical rules to Mode A (one at a time, same randomization, same scale wording, no back, no skip), but styled as unpacking crates in the museum archive. The 7 options may be drawn as frame stickers, but their order, number and anchor labels must match Mode A exactly.
- **Ratings must not affect anything afterwards:** not the museum size, not the archive order, not the auto-fill, not the available customization, not any visitor reaction.
- After all 24 ratings, the museum-building phase is identical to Mode C.

### Mode C — Pure gameplay (final game)

```
Consent → Intro → Museum building (free play) → Opening → Walkthrough → Thank you / redirect
```

- No ratings. Everything is voluntary except opening the museum.
- The player can open the museum at any time, even with empty slots (auto-filled, Section 7.6).

---

## 5. Player experience

### 5.1 Concept

> Your museum is empty. Twenty-four artworks have arrived.

That single line is the whole introduction. No tutorial screens. Interactions teach themselves through affordances (a glowing archive drawer, empty frames with a soft outline, a subtle "drag here" shimmer on the first empty slot that disappears after the first placement).

### 5.2 Design references

| Reference | What to take from it |
| --- | --- |
| Animal Crossing | Ownership and personalization |
| Unpacking | Satisfying placement of objects |
| Townscaper | Experimentation with no goals or failure |
| Gorogoa | Visual discovery, attention to detail |

It should feel like an interactive toy, not a task.

### 5.3 Core loop (Modes B after rating, and C)

1. Discover an artwork in the archive.
2. Inspect it, favorite it, place it, or move on.
3. Arrange the exhibition.
4. Customize the room.
5. Keep exploring, or open the museum.

Every action gets immediate, satisfying visual and audio feedback (Section 14).

---

## 6. Artwork collection

### 6.1 Composition

- 24 artworks: 6 per style × 4 styles: `renaissance`, `impressionism`, `cubism`, `japanese`.
- Lesser-known works, because famous works are liked partly through recognition. Avoid iconic images such as *The Great Wave* or *Hunters in the Snow*.
- A spread of visual complexity within each style.
- Paintings only for renaissance, impressionism and cubism. Japanese: woodblock prints or paintings.

### 6.2 Rights

- Use only images that the source institution marks **public domain or CC0**. Recommended open-access sources: The Metropolitan Museum of Art (Open Access), Art Institute of Chicago, Cleveland Museum of Art, Rijksmuseum, National Gallery of Art (Washington).
- **Cubism needs extra care:** many cubists are still under copyright in some countries. Accept a cubist work only if the source museum itself marks it public domain/CC0.
- Record source and license for every image in the manifest. Never scrape images from search engines.

### 6.3 Manifest (`/public/artworks/manifest.json`)

```json
{
  "version": "0.1.0",
  "artworks": [
    {
      "id": "aw_01",
      "title": "…",
      "artist": "…",
      "year": "…",
      "style": "impressionism",
      "sourceInstitution": "…",
      "sourceUrl": "https://…",
      "license": "CC0",
      "complexity": null,
      "image": "aw_01.webp",
      "thumb": "aw_01_thumb.webp",
      "width": 2048,
      "height": 1536
    }
  ]
}
```

- `complexity`: consensual visual-complexity rating from a separate pre-rating study (`TO VERIFY`, null until supplied). The game never displays it.
- Images: WebP, longest edge 2048 px; thumbnails 512 px. Faithful color: no filters, no stylization, no cropping. Frames are drawn around the image, never over it.
- **The game never shows artist, title, year or style during play.** Labels change preferences (prestige and recognition effects). The walkthrough at the end may show title and artist on small plaques (`config.showPlaquesInWalkthrough`, default `true`, `TO VERIFY`).

### 6.4 Development placeholders

Until the research team supplies the final set, ship 24 placeholder images (generated flat-color cards showing the id and style). The manifest schema stays the same, so swapping in the real set is a data change, not a code change. Add `scripts/validate-manifest.ts`: it fails if the count isn't 24, styles aren't 6 × 4, ids aren't unique, files are missing, or any license isn't `CC0` or `public-domain`.

---

## 7. Functional requirements (museum building: Modes B and C)

Priorities: **P0** = required for the pilot · **P1** = should have · **P2** = later.

### 7.1 Museum room (P0)

- One illustrated room, side-on 2D view (isometric is P2).
- One long wall with **6 fixed painting slots** in a row (on narrow mobile screens, the wall scrolls horizontally).
- Empty slots show a soft outline.
- The "Open museum" door/button is always visible and always enabled.

### 7.2 Archive (P0)

- A drawer: side panel on desktop, bottom sheet on mobile.
- On desktop the grid is 6 × 4, so all 24 thumbnails are visible without scrolling: opening the archive counts as encountering all 24 artworks (research decision, Little Workshop M0 review).
- Shows all 24 thumbnails in a grid, **in the participant's randomized order** (Section 10). The order never changes during the session (no sorting, no filtering, no grouping by style).
- All thumbnails have the same size and treatment. No badges, no "new" markers, no counters such as "12 / 24 viewed".
- Tapping/clicking a thumbnail opens the Inspect view.
- Thumbnails of artworks currently on the wall show a small, neutral "on display" mark (so players aren't confused), identical for all artworks.

### 7.3 Inspect view (P0)

- Full-screen modal showing the artwork at full resolution on a neutral background.
- Zoom: mouse wheel, trackpad pinch, touch pinch, and +/− buttons; range 1×–4×. Pan when zoomed (drag).
- Actions in the modal: **Favorite** (toggle), **Place on wall** (opens a slot picker: tap a slot), **Close**.
- Previous/Next arrows step through the archive in its randomized order (log as `source: "arrow"`).
- Escape key and the close button close the view.

### 7.4 Favorites (P0)

- Unlimited. Toggle from the Inspect view or by long-press/right-click on a thumbnail (P1).
- Favorites appear as a filled heart on the thumbnail (identical style for all).
- Favorites unlock nothing and never change the museum size.

### 7.5 Arrange (P0)

- Drag a thumbnail from the archive onto a slot; drag between slots to swap; drag off the wall back to the archive to remove.
- Tap-to-place alternative (required for accessibility and mobile): select an artwork → tap a slot.
- Keyboard alternative: focus a thumbnail → Enter → slot picker → arrow keys + Enter.
- Placing on an occupied slot swaps the existing artwork back to the archive (with an animation).
- Every placement records its `source`: `drag`, `tap`, `keyboard` or `auto`.

### 7.6 Auto-fill (P0)

- A visible, equally prominent **"Fill for me"** button fills all empty slots.
- Rule: fill empty slots first with favorites not yet displayed (in the participant's archive order), then with the remaining artworks in the participant's archive order. Deterministic given the seed.
- The same rule fills empty slots automatically when the player opens the museum with empty slots.
- The button never mentions taste or quality. Label: "Fill for me".

### 7.7 Customize (P0: wall colors and lighting; P1: frames; P2: furniture)

| Option | Values | Priority |
| --- | --- | --- |
| Wall color | 4 muted colors (e.g. warm white, sage, terracotta, deep blue) | P0 |
| Lighting | 3 presets: daylight, warm evening, spotlights | P0 |
| Frames | 3 styles: thin black, gilded, natural wood; per slot or all at once | P1 |
| Furniture | 3 items (bench, plant, rug) at fixed anchor points; toggle on/off | P2 |

- All options available from the start. Nothing is earned.
- Changes appear instantly with a short transition (≤ 300 ms).
- Lighting changes the room, never the artwork colors: artworks stay faithful.

### 7.8 Open the museum (P0)

- Tapping the door/button asks for a one-tap confirmation: "Open your museum?" [Open] [Not yet].
- On open: auto-fill any empty slots (Section 7.6), lock editing, play the opening animation: doors open, 3–6 illustrated visitors stroll through (about 8 s, skippable).
- **Visitors never react to specific artworks** in a way that judges them: no hearts over paintings, no thumbs, no speech bubbles about art, no applause tied to choices. Visitor behavior is identical for every museum.

### 7.9 Walkthrough and end (P0; save image P1)

- After the opening: a slow pan across the finished wall. Optional plaques (Section 6.3).
- Buttons: **Save image** (P1: renders the wall to PNG with `html-to-image`), **Keep decorating** (returns to edit mode and logs `revisit_customize`; the session continues), **Finish**.
- **Finish** ends the session, flushes logs (Section 9.5), then shows a short thank-you and redirects to `config.completionRedirectUrl` if set.
- No score, profile or personality statement is ever shown.

---

## 8. Rating screens (Modes A and B)

### 8.1 Scale

- 7-point liking scale. Default anchors (`TO VERIFY` against Chamorro-Premuzic et al., 2009):
  - 1 = "Dislike very much", 4 = "Neither like nor dislike", 7 = "Like very much".
  - Numbers 1–7 visible on all points; only the ends and middle carry text labels.
- Question text (`TO VERIFY`): "How much do you like this painting?"
- Scale points, wording and order are set in `config.ratingScale` and must be **identical in A and B**. A unit test enforces this (both modes read the same object).

### 8.2 Behavior

- One artwork per screen, full width (max 80 vh tall), scale below.
- Selecting a value highlights it, then advances after 300 ms. A change within those 300 ms is allowed and logged.
- No back, no skip, no progress feedback beyond a neutral "8 / 24" counter (`TO VERIFY`: counter on or off; default on, same in A and B).
- Zoom allowed (Section 4). Log rating latency from image fully loaded to selection.
- Preload the next 2 images so loading time doesn't vary.

---

## 9. Event logging (measurement layer)

### 9.1 Principles

- Every meaningful interaction becomes one event. Events are append-only.
- Logging never blocks the UI. Failures never break the game.
- Inactive time is excluded from viewing durations (Section 9.3).
- Logs contain **no personal data**: only the participant id passed in by the recruitment platform.

### 9.2 Event envelope

```ts
interface GameEvent<T extends EventType = EventType> {
  v: 1;                    // schema version
  studyId: string;         // from URL ?study=
  participantId: string;   // from URL ?pid=
  sessionId: string;       // uuid v4, generated at load
  mode: "A" | "B" | "C";
  seq: number;             // 0,1,2… strictly increasing per session
  t: number;               // ms since session start (performance.now based)
  wall: string;            // ISO 8601 timestamp
  type: T;
  payload: PayloadFor<T>;
}
```

Validate every event with **zod** at emit time in development and in tests. Invalid events throw in dev and are dropped with a console warning in production.

### 9.3 Activity tracking

A single `ActivityTracker` decides whether the player is **active**:

- active ⇔ `document.visibilityState === "visible"` AND the window has focus AND an input event (pointer, wheel, touch, key) occurred within the last `config.idleThresholdMs` (default **15,000 ms**, `TO VERIFY`).
- Emits `idle_start` / `idle_end` and `visibility_change`.
- Exposes `activeMsBetween(t0, t1)` so every duration can be reported both as wall-clock (`openMs`) and active (`activeMs`).

### 9.4 Event types

| Type | Payload | Modes |
| --- | --- | --- |
| `session_start` | `{ seed, appVersion, manifestVersion, config }` | all |
| `device_info` | `{ userAgent, viewportW, viewportH, devicePixelRatio, pointerType: "mouse"\|"touch"\|"pen"\|"unknown" }` | all |
| `consent_given` | `{ consentVersion }` | all |
| `phase_enter` / `phase_exit` | `{ phase: "intro"\|"rating"\|"museum"\|"opening"\|"walkthrough"\|"end" }` | all |
| `archive_order` | `{ order: string[] }` (24 ids) | all |
| `rating_shown` | `{ artworkId, index }` | A, B |
| `rating_given` | `{ artworkId, index, value: 1-7, latencyMs, changedWithin300ms: boolean }` | A, B |
| `archive_toggle` | `{ open: boolean }` | B, C |
| `thumb_visible` | `{ artworkId }`: first time in the session a thumbnail is ≥ 50% in view (IntersectionObserver); logging only | B, C |
| `artwork_open` | `{ artworkId, source: "thumb"\|"arrow"\|"slot" }` | all* |
| `artwork_close` | `{ artworkId, openMs, activeMs, maxZoom }` | all* |
| `zoom` | `{ artworkId, fromScale, toScale, input: "wheel"\|"pinch"\|"button" }` (debounced 250 ms) | all |
| `pan` | `{ artworkId, durationMs }` (one event per continuous pan) | all |
| `favorite_toggle` | `{ artworkId, on: boolean, from: "inspect"\|"thumb" }` | B, C |
| `slot_place` | `{ artworkId, slot: 0-5, source: "drag"\|"tap"\|"keyboard"\|"auto", replacedArtworkId: string\|null }` | B, C |
| `slot_swap` | `{ slotA, slotB }` | B, C |
| `slot_remove` | `{ artworkId, slot }` | B, C |
| `autofill` | `{ trigger: "button"\|"on_open", filled: {slot, artworkId}[] }` | B, C |
| `customize` | `{ target: "wall"\|"lighting"\|"frame"\|"furniture", value: string, slot?: number }` | B, C |
| `open_confirm` | `{ confirmed: boolean }` | B, C |
| `museum_open` | `{ wall: (string\|null)[], favorites: string[], settings }` (final state) | B, C |
| `walkthrough_skip` | `{}` | B, C |
| `save_image` | `{}` | B, C |
| `revisit_customize` | `{}` | B, C |
| `idle_start` / `idle_end` | `{}` | all |
| `visibility_change` | `{ visible: boolean }` | all |
| `session_end` | `{ reason: "finish"\|"pagehide", totalMs, activeMs }` | all |

\* In Mode A the inspect view is reached only through zoom on the rating screen; log `artwork_open`/`artwork_close` per rating screen with `source: "thumb"`.

### 9.5 Transport

- Events are queued in memory and mirrored to `localStorage` (key `tm_queue_<sessionId>`), wrapped in try/catch: if storage is unavailable, keep memory only.
- Flush in batches every 5 s, and on `pagehide`/`visibilitychange=hidden` using `navigator.sendBeacon`.
- POST `config.logEndpoint` with `Content-Type: application/json`, body `{ events: GameEvent[] }`. Retry with backoff; deduplicate on the server by `(sessionId, seq)`.
- If `config.logEndpoint` is empty (local dev), print events to the console and offer a hidden "Download log" shortcut (`Shift+L`) that saves NDJSON.

### 9.6 Logging server (`/server`)

- Minimal Node + Fastify (TypeScript). One route: `POST /events`. Validates with the same zod schema (shared package), appends to `data/<studyId>/<YYYY-MM-DD>.ndjson`, idempotent on `(sessionId, seq)`.
- CORS restricted to `config.allowedOrigins`. Rate limit per IP.
- No database needed for the pilot. A storage adapter interface allows swapping in a hosted database later.

---

## 10. Randomization

- Seed: `hash(studyId + participantId)` by default, so a reload reproduces the same order (`config.seedPolicy: "participant" | "session"`, default `"participant"`).
- PRNG: a small seeded generator (e.g. mulberry32). No `Math.random()` anywhere in measurement-relevant code. A lint rule or test enforces this.
- The archive order and the rating order are the **same permutation** for a participant (Mode B: rating order = archive order).
- Log the seed in `session_start` and the full order in `archive_order`.

---

## 11. Configuration

`/public/research.config.json`, overridable by URL parameters where noted:

```json
{
  "mode": "C",
  "studyId": "dev",
  "consentVersion": "TO_VERIFY",
  "showConsent": true,
  "idleThresholdMs": 15000,
  "seedPolicy": "participant",
  "ratingScale": {
    "points": 7,
    "question": "How much do you like this painting?",
    "anchors": { "1": "Dislike very much", "4": "Neither like nor dislike", "7": "Like very much" },
    "showCounter": true
  },
  "showPlaquesInWalkthrough": true,
  "allowedDevices": ["desktop"],
  "logEndpoint": "",
  "allowedOrigins": [],
  "completionRedirectUrl": ""
}
```

URL parameters: `mode`, `pid`, `study`, and `debug=1` (shows an on-screen event console; never in production builds unless explicitly enabled). Development builds also accept `devices=all`, which allows phones (the override is visible in the logged config).

`allowedDevices` defaults to desktop only in research mode (decision on open question 5). Mobile stays supported for development (`?devices=all`) and can be enabled in the config for a later study.

If `allowedDevices` excludes the current device class, show a friendly "Please play on a computer" screen and log `device_info` only.

---

## 12. Analysis support (`/analysis`)

The game never computes scores. For the research team, provide a Python script `analysis/compute_metrics.py` (pandas) that reads NDJSON logs and writes one row per participant. **These are candidate variables only, with no weights and no interpretation.**

| Dimension | Variables (per participant) |
| --- | --- |
| Liking (A, B) | `mean_liking` (primary, as in the published study), `mean_liking_<style>` ×4, `mean_liking_high_complexity`, `mean_liking_low_complexity` |
| Engagement (B, C) | `n_voluntary_events`, `active_ms_total`, `active_ms_museum_phase` |
| Breadth | `n_unique_opened` (0–24), `n_styles_opened` (0–4), `style_entropy_opened` |
| Depth | `mean_active_view_ms` (per opened artwork), `revisit_rate`, `zoom_rate`, `mean_max_zoom` |
| Preference | `share_<style>_displayed`, `share_<style>_favorited`, `mean_complexity_displayed`, `mean_complexity_favorited`, `n_favorites` |
| Customization (exploratory) | `n_customize_events`, `n_distinct_settings_tried`, `n_rearrangements`, `used_autofill` |
| Process | `total_ms`, `active_ms`, `n_idle_periods`, `device_pointer_type` |

Rules the script must follow:

- Exclude idle time from all durations (use `activeMs`).
- Required actions don't count as voluntary. In Mode C nothing is required except opening the museum. In Mode B the 24 rating screens are required.
- Include a `quality_flags` column: session < 60 s, > 50% idle, missing `session_end`, gaps in `seq`.

---

## 13. Guardrails (hard rules)

The game must **never** include:

1. Scores, ratings or feedback about artistic taste.
2. Rewards for exploring more artworks, viewing longer or zooming.
3. Rare, legendary, featured or highlighted artworks.
4. Progress bars or counters for discovering the collection (the neutral rating counter in Modes A/B is the only exception).
5. Achievements, badges or praise of any kind tied to choices.
6. Locked or earnable customization options.
7. Penalties, warnings or nudges for skipping artworks or opening the museum early.
8. Any hint about which behavior indicates Openness, or that the game measures personality during play (the consent screen describes the study in general terms approved by the ethics board).
9. Artist names, titles, styles or "value" labels during play.
10. Text or audio that frames exploring as the "right" way to play (e.g. "Don't miss…", "You haven't seen…").
11. Visitor reactions that judge specific artworks or the player's choices.
12. Any dependency between Mode B ratings and later gameplay.

All paths through the game are equally legitimate. **Opening the museum after 30 seconds with "Fill for me" is a fully valid way to play.**

Add `GUARDRAILS.md` with this list to the repo and reference it in `CLAUDE.md`.

---

## 14. Visual, audio and interaction direction

- **Look:** warm, sophisticated, cozy. Illustrated 2D. Soft light, natural shadows, tactile materials (wood, paper, canvas, plaster).
- **Motion:** smooth and physical. Thumbnails lift slightly on hover; paintings settle into slots with a small bounce; crates (Mode B) open with a lid slide. Durations 150–400 ms, ease-out. Respect `prefers-reduced-motion` (replace motion with fades).
- **Audio (P1):** soft, optional: paper rustle on open, wooden click on placement, gentle ambient room tone. A mute toggle, default **on** for sound effects and **off** for music. Same audio in every mode.
- **Text:** minimal. No instructional paragraphs. Microcopy is neutral and short.
- **Artworks:** always faithful. No filters, tints or crops. Lighting presets change the room only.
- **Layout:** responsive from 360 px wide mobile to 1920 px desktop. Mobile: archive as a bottom sheet; wall scrolls horizontally.
- **Accessibility:** WCAG 2.1 AA contrast for UI; full keyboard operation; visible focus; ARIA labels on all controls; alt text per artwork as "Artwork 7" (not the title, consistent with guardrail 9).

---

## 15. Technical stack

| Concern | Choice |
| --- | --- |
| Build | Vite |
| Language | TypeScript, `strict: true` |
| UI | React 18 |
| State | Zustand (game state) + a separate measurement store |
| Drag and drop | dnd-kit (pointer, touch and keyboard sensors) |
| Animation | Framer Motion |
| Audio | Howler.js (P1) |
| Image export | html-to-image (P1) |
| Validation | zod (shared between client and server) |
| Unit tests | Vitest + Testing Library |
| End-to-end tests | Playwright (desktop Chromium + mobile WebKit emulation) |
| Server | Node 20 + Fastify |
| Lint/format | ESLint + Prettier |

### Repository structure

```
tiny-museum/
├── CLAUDE.md
├── GUARDRAILS.md
├── OPEN_QUESTIONS.md
├── PRD.md                      # this document
├── packages/
│   └── schema/                 # zod event schema + types (shared)
├── app/
│   ├── public/
│   │   ├── artworks/           # manifest.json + images
│   │   └── research.config.json
│   └── src/
│       ├── measurement/        # logger, ActivityTracker, rng, transport
│       ├── modes/              # ModeA, ModeB, ModeC flows
│       ├── museum/             # room, slots, archive, inspect, customize
│       ├── rating/             # rating screen (shared by A and B)
│       ├── ui/                 # shared components
│       └── config/
├── server/                     # Fastify logging endpoint
├── analysis/                   # compute_metrics.py + sample data
└── scripts/                    # validate-manifest.ts, make-placeholders.ts
```

---

## 16. Acceptance criteria and tests

### Measurement (unit tests, required before M3)

- Same `(studyId, participantId)` → same archive order, across reloads.
- No `Math.random()` in `src/measurement`, `src/modes`, `src/museum` (test scans the source).
- Mode A never renders museum components; Mode C never renders the rating screen.
- Modes A and B read the identical `ratingScale` object.
- Every emitted event passes zod validation; `seq` strictly increases without gaps.
- `ActivityTracker`: with no input for > `idleThresholdMs`, `activeMs` stops increasing; hidden tab → inactive.
- Auto-fill always results in exactly 6 filled slots and follows the rule in 7.6.
- Mode B: changing ratings has no effect on museum state (property test with random ratings).

### Gameplay (Playwright)

- Complete session in each mode on desktop and mobile emulation; final `session_end` reaches the endpoint.
- Drag, tap and keyboard placement each produce a `slot_place` with the correct `source`.
- "Fill for me" then "Open" works within 3 interactions.
- Reloading mid-session doesn't duplicate events (server deduplicates).

### Performance

- First interaction possible < 2.5 s on a mid-range laptop over 4G (thumbnails loaded; full images lazy).
- 60 fps during drag on a mid-range phone; no layout shift when images load (reserve aspect ratios from the manifest).

### Definition of done (per milestone)

Tests pass, `validate-manifest` passes, no guardrail violations (manual checklist in `GUARDRAILS.md`), `OPEN_QUESTIONS.md` updated, short changelog entry.

---

## 17. Milestones

| # | Milestone | Contents | Exit check |
| --- | --- | --- | --- |
| M0 | Setup | Repo, tooling, schema package, config loading, placeholder artworks, `validate-manifest` | CI green |
| M1 | Measurement core | Logger, ActivityTracker, seeded RNG, transport, debug console, server endpoint | Measurement unit tests pass |
| M2 | Mode A | Consent, intro, rating screen, zoom, end/redirect | Playwright Mode A passes |
| M3 | Museum core | Room, 6 slots, archive, inspect view, favorites, drag/tap/keyboard placement, auto-fill, open + walkthrough | Mode C playable end to end |
| M4 | Customization | Wall colors, lighting (P0); frames (P1) | Customize events logged |
| M5 | Mode B | Museum-styled rating phase → museum; no-dependency property test | All three modes pass e2e |
| M6 | Polish | Animations, audio, reduced motion, accessibility pass, save image | Accessibility checklist + playtest with 5 people |
| M7 | Research deployment | Production config, CORS, rate limiting, consent text, analysis script with sample data | Dry run: 10 test sessions → clean metrics table |

---

## 18. Open questions (`TO VERIFY`, owned by the research team)

1. Exact rating question, scale anchors and counter display from Chamorro-Premuzic et al. (2009).
2. Final list of 24 public-domain artworks, with consensual complexity pre-ratings.
3. Whether plaques (title/artist) appear in the walkthrough.
4. Idle threshold (default 15 s).
5. Device policy for the pilot (recommendation: desktop only, since mobile changes zoom and browsing behavior). **Decided:** desktop only by default; mobile available for development.
6. Consent text and debrief wording from the ethics board.
7. Recruitment platform and completion redirect URL.
8. Hosting and data-retention rules for the logging server.

---

## 19. Validation plan (context; not built into the game)

- Participants randomly assigned to Mode A, B or C, then complete the **IPIP-NEO-120** (all five traits, 30 facets, including Artistic Interests). Record age, art experience (gallery visits, art education) and gaming experience from the recruitment platform.
- Evaluate: convergent validity (with Openness and Artistic Interests), discriminant validity (the other four traits), test–retest reliability (subsample, ~2 weeks), enjoyment, completion rates, effects of age, art experience and gaming experience; observed and reliability-corrected correlations.
- Key comparison: does Mode B reproduce Mode A's link with Openness (is the wrapper safe)? Does Mode C's behavior reach a useful link without ratings?
- Comparing correlations across groups needs several hundred participants per mode; plan sample size before recruiting.
- Development targets for the eventual combined Openness battery (held-out data): minimum r ≥ .30, good r ≥ .40, stretch r ≥ .60. These are goals, not evidence of interchangeability with the questionnaire.

---

## 20. Future expansion (out of scope)

Tiny Museum is the first building in a personalized town. Later locations will each target another facet or trait with its own evidence-based measurement strategy (candidates: a Curiosity Cabinet for intellectual curiosity, based on voluntary trivia-information seeking; a Story Portal for imagination, based on preference for imaginary worlds). Build Tiny Museum so the measurement layer (`packages/schema`, `src/measurement`, `server/`) can be reused unchanged.

---

## 21. References

- Chamorro-Premuzic, T., Reimers, S., Hsu, A., & Ahmetoglu, G. (2009). Who art thou? Personality predictors of artistic preferences in a large UK sample: The importance of openness. *British Journal of Psychology, 100*(3), 501–516.
- Chamorro-Premuzic, T., Burke, C., Hsu, A., & Swami, V. (2010). Personality predictors of artistic preferences as a function of the emotional valence and perceived complexity of paintings. *Psychology of Aesthetics, Creativity, and the Arts, 4*(4), 196–204.
- Johnson, J. A. (2014). Measuring thirty facets of the Five Factor Model with a 120-item public domain inventory: Development of the IPIP-NEO-120. *Journal of Research in Personality, 51*, 78–89.
- Landers, R. N., & Collmus, A. B. (2022). Gamifying a personality measure by converting it into a story: Convergence, incremental prediction, faking, and reactions. *International Journal of Selection and Assessment, 30*(1), 145–156.
- Harman, J. L., & Brown, K. D. (2022). Illustrating a narrative: A test of game elements in game-like personality assessment. *International Journal of Selection and Assessment, 30*(1), 157–166.
