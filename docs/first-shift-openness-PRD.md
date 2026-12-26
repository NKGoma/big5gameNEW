# First Shift (taxi) — Openness prototype — PRD

**Version:** 1.0 · **Date:** 2026-12-25 · **Status:** Ready for implementation
**Audience:** Claude Code and the research team
**Scope:** a playable prototype measuring **Openness only** (Artistic interests, Adventurousness, Intellect; Imagination as a side analysis). The other four traits come later in the same world; do not build them now.
**Length:** about 15 minutes of play.

---

## 0. Instructions for Claude Code

1. **Build on top of the existing `little-worlds` monorepo** as a new app `apps/taxi`. Reuse `packages/schema`, `packages/measurement` (logger, ActivityTracker with watching holds, active-time clock, opportunity tracker, seeded RNG, transport, perf sampler), `packages/ui-kit` (consent, debrief), `server/` and `analysis/`.
2. **Do not change the other four apps** (museum, workshop, festival, kite). They stay as an archive. Shared-package changes must keep their tests green.
3. Work on a **new branch** `claude/taxi-openness` created from `claude/affectionate-bell-v2c48r`.
4. Work milestone by milestone (§12) **without pausing**: checks green, commit, push, CHANGELOG, OPEN_QUESTIONS for every decision this PRD leaves open (choose the option that changes player behavior least). At the end, publish the playable build on the playtest site, add it to the site's index page, and stop.
5. `TO VERIFY` items are research decisions: implement them as config or data files with the stated default.

---

## 1. The game in one paragraph

You're a new taxi driver on your first shift in a small, friendly seaside city, seen from above (like the first GTA games). You pick your cab, drive 8 fares, and take 3 short breaks at the diner. The fun is the **driving feel**, the **radio**, a **living city** and short **passenger lines**. A **shift earnings bar** fills by the same amount for every fare delivered, whatever the player chooses, so there is a real goal with visible progress that the measured choices never affect.

**Design rule (project-wide):** the game has a fun core with one clear goal and visible progress. Only the measured choices are neutral: both options cost the same time, give the same progress and get identical feedback. Choices show their **content**, never a category label ("new", "usual", "easy", "hard", "creative" never appear on choice options).

---

## 2. Fun core (P0: this decides whether the prototype works)

- **View and rendering:** top-down 2D with PixiJS (as in the festival and kite apps). React for UI overlays. Game state and measurement live outside the renderer.
- **Art:** use a CC0 top-down asset pack (e.g. Kenney's top-down cars, roads and city tiles), recolored into one warm seaside palette. Log every asset source in `ASSETS.md`.
- **Driving feel:** arcade handling with momentum, light drift in corners, a satisfying engine and tire sound, a small speed boost on straight roads. Keyboard: arrows or WASD; space = handbrake.
- **No failure:** no damage, no crashes, no timer, no fines. Hitting a wall is a soft bounce. Traffic cars follow fixed loops and slow down for the player. Pedestrians step aside; they can never be hit.
- **Navigation:** a GPS line on the road and a minimap. Destinations are always reachable within about 45–75 seconds of driving.
- **Living city:** traffic loops, pedestrians on pavements, gulls, a harbor, shop signs. All of it loops the same for every player and never reacts to the player's choices.
- **Passengers:** each fare has one named passenger with 1–2 short, warm, scripted lines (pickup and drop-off), the same for every player. No dialogue choices in this prototype.
- **Earnings:** each delivered fare adds the same amount to the earnings bar with the same chime. Arrival time and route do not change the amount. At the end: "Shift done. Earnings: [same total for everyone]."

---

## 3. Flow

```
Consent (ui-kit; skippable in dev) → Sound check ("This game has music. Please turn your sound on.") → Intro line → Car lot →
Fare 1 (fixed route) → Break 1 (diner, sets the usual dish) → Fares 2–3 → Break 2 → Fares 4–6 → Break 3 → Fares 7–8 → Break 4 → End of shift → Debrief
```

- Intro line (TO VERIFY): "Your first shift. Eight fares, then you're done. Drive safe and enjoy the city."
- Breaks start automatically after the drop-off of fares 1, 3, 6 and 8 ("Dispatch: take a break at the diner.") and the player drives to the diner (≤ 30 s).
- Expected length: 8 fares × ≈ 75 s + 4 breaks × ≈ 75 s + car lot ≈ 15 minutes.

---

## 4. Openness measures

Coding everywhere: **1 = more open option, 0 = the other.** Every choice is logged with its position, which option was preset or highlighted, and latency. Rates use **encountered** choices as denominators (shared opportunity tracker).

### 4.1 Car lot (start)

| Probe | Options | Facet | Notes |
| --- | --- | --- | --- |
| Cab | A plain, sleek modern cab (0) / an older cab with a hand-painted mural (1) | Artistic | Identical handling and speed; **equal visual polish**; left/right position seeded and logged; **nothing preselected**. Text: "Pick your cab. They drive the same." |
| Dashboard item | Fuzzy dice (0) / a small dragon figure (1) | Imagination (side) | Same size, same click; nothing preselected. Text: "Something for the dashboard?" |

### 4.2 Radio (whole shift; Artistic, continuous)

- Stations: **Pop, Rock, Jazz, Classical, Folk, Talk, Off.** Changed with keys 1–7 or by clicking the radio in the HUD. Station names only, no descriptions.
- **Start station counterbalanced:** half the participants start on Pop, half on one of Jazz / Classical / Folk (seeded, logged). Nobody's score depends on simply never touching the radio.
- **Tracks:** 3 CC0 or public-domain tracks per music station (sources such as Free Music Archive CC0 or Musopen public-domain recordings), **matched in production quality and loudness** (normalize loudness), rotating. Talk = short neutral spoken segments (weather, harbor news; CC0 or written for the game). Track list in `data/radio.json`; quality pre-rating TO VERIFY.
- **Log** every station change, time per station, and **sound state**: game mute toggle, game volume, and whether the tab is audible if the browser reports it.
- **Index (computed offline):** share of music time on Jazz + Classical + Folk, counting only time with sound on and the radio on. Rock is reported as its own share (it relates to Openness differently from Pop); Talk share and the number of distinct stations are side variables. Off or muted time is missing, not zero.

### 4.3 Routes (fares 2–8; Adventurousness, 7 observations)

- **Fare 1 uses a fixed route** along the main avenue and two connecting streets, so every player has driven the same "known" streets.
- On fares 2–8, the GPS shows **two route lines** to the destination: one using only streets the player has already driven, one using a street they have not driven yet. Each route has a **street name label** on the minimap ("via Harbor Road" / "via Lantern Lane"), nothing else.
- **Matching (test):** route lengths within ± 5%, same road types, same traffic density, no shortcut. On about half the fares the not-yet-driven route is the more scenic one (sea view), on the other half the known route is.
- **Highlight counterbalanced:** on about half the fares the GPS draws the not-yet-driven route as the main line, on the rest the known one (seeded, logged).
- **The choice is made by driving:** the game detects which route's first segment the player enters (`route_choice`). Leaving both routes is allowed and logged as `"other"`.
- Every not-yet-driven street is new on its fare (never offered twice). After it's driven, it counts as known.

### 4.4 Diner breaks (4 breaks)

Break 1 sets things up: the first meal is on the house ("Breakfast's on us today: [Dish A]."), with no choice. That dish becomes the player's known dish.

On breaks 2–4, one screen per item, in a fixed order (dish → jukebox → newspaper → puzzle box). Each item is optional to engage with, but the choice screen always appears, and "Choose" confirms.

| Probe | Options | Facet | Notes |
| --- | --- | --- | --- |
| Dish (breaks 2–4) | The dish eaten before (0) / a dish not tried yet (1) | Adventurousness | Shown as two named dishes with pictures, **no "usual" or "new" labels**. The "Today's pick" highlight sits on the not-yet-tried dish on about half the breaks (seeded, logged). Same price (free), same eating animation and time. |
| Jukebox (breaks 1–4) | Two songs: a conventional pop song (0) / a complex track: jazz, classical or folk (1) | Artistic | Shown as song title + artist (fictional) + small cover; one song is already queued (preset) on about half the breaks with the complex one queued (seeded, logged); "Keep" or "Change". The chosen song plays for the rest of the break. Matched quality as for the radio. |
| Newspaper (breaks 1–4) | Two pages of **equal length** (60 ± 6 words): a light celebrity/entertainment piece (0) / a piece about an idea or discovery (1) | Intellect | The page opened first alternates across breaks (seeded, logged); the player can switch pages freely; the **page read last before leaving** and the time on each page are logged; score = the page chosen at the explicit "Read this one" button (shown under both pages). Texts in `data/newspaper.json`, TO VERIFY. |
| Puzzle box (breaks 2–4) | A simple box (0) / an intricate box (1) | Intellect | A regular left two puzzle boxes on the counter: "Want to try one?" Both are short rotation/slider puzzles; the intricate one needs more steps. **Both open automatically after 60 s** at most, with the same plain line ("It clicks open."). Only the choice is scored, never success or time. Position seeded and logged. |

Counts per player: Artistic = cab (1) + radio (continuous) + jukebox (4) · Adventurousness = routes (7) + dish (3) · Intellect = newspaper (4) + puzzle (3) · Imagination (side) = dashboard (1).

### 4.5 What is never scored

Driving speed, wall bounces, time per fare, puzzle success, how long they read, passenger lines. Driving skill and gaming experience are covariates only.

---

## 5. Feedback rules (hard)

1. Both options of every choice give identical feedback, time cost and progress. No NPC ever comments on a choice.
2. No "new", "usual", "regular", "easy", "hard", "creative", "boring", "adventurous", "safe" on any choice option or prompt (copy-scan test).
3. Nothing the player chooses changes earnings, fare count, the ending or the debrief.
4. No praise, scores or personality feedback to the participant.

---

## 6. Debug researcher view (P0, only with `debug=1`)

- A small overlay listing each choice as it happens, with its facet and code (for example "Route F4: other route → Adv 1").
- At the end of the shift, a **researcher summary screen** (never in participant builds): per facet, the number of choices seen, the mean code, the radio shares and the covariates. This is for the researcher to check during testing that the game measures something. It is not a validated score.

---

## 7. Event types (add to `packages/schema`, `module: "taxi"`)

| Type | Payload |
| --- | --- |
| `phase_start` | `{ phase: "car_lot" \| "fare" \| "break" \| "end", index }` |
| `cab_choice` | `{ choice: "plain" \| "mural", position, latencyMs }` |
| `dash_choice` | `{ choice: "dice" \| "dragon", position, latencyMs }` |
| `radio_change` | `{ from, to, source: "key" \| "click" }` |
| `radio_start` | `{ station }` |
| `sound_state` | `{ muted, volume, audible }` (on every change and every 10 s) |
| `fare_start` / `fare_end` | `{ fare, pickupId, destinationId, durationMs }` |
| `route_offer` | `{ fare, knownRouteId, newRouteId, highlighted: "known" \| "new", scenic: "known" \| "new" }` |
| `route_choice` | `{ fare, choice: "known" \| "new" \| "other", latencyMs }` |
| `dish_offer` / `dish_choice` | `{ break, knownDish, newDish, highlighted, choice, position, latencyMs }` |
| `jukebox_offer` / `jukebox_choice` | `{ break, tracks, preset, choice: "conventional" \| "complex", changed, latencyMs }` |
| `paper_view` | `{ break, page: "light" \| "ideas", ms }` |
| `paper_choice` | `{ break, firstOpened, choice: "light" \| "ideas", latencyMs }` |
| `puzzle_choice` | `{ break, choice: "simple" \| "intricate", position, latencyMs }` |
| `puzzle_end` | `{ break, solved, ms }` |
| `wall_bounce` | `{ fare }` (covariate, debounced) |
| `earnings_update` | `{ fare, total }` |

Plus shared: `session_start` (`module: "taxi"`, start station, seeds), `opportunity_encountered`, idle, visibility, `perf_sample`, `session_end`.

---

## 8. Configuration

```json
{
  "mode": "T",
  "studyId": "dev",
  "consentVersion": "TO_VERIFY",
  "showConsent": true,
  "fares": 8,
  "breaksAfterFares": [1, 3, 6, 8],
  "puzzleMaxMs": 60000,
  "routeLengthTolerance": 0.05,
  "radioStations": ["pop", "rock", "jazz", "classical", "folk", "talk", "off"],
  "startStationPolicy": "counterbalanced",
  "idleThresholdMs": 20000,
  "allowedDevices": ["desktop"],
  "logEndpoint": "",
  "completionRedirectUrl": ""
}
```

URL parameters as in the other apps: `pid`, `study`, `debug`, `speed`.

---

## 9. Analysis (`analysis/compute_metrics.py --module taxi`)

- One row per participant: per-facet mean code over encountered choices, n per facet, radio shares (complex music, rock, talk, distinct stations), covariates (start station, highlight and preset assignments, position effects, wall bounces, mean fare time, sound-on share, frame-rate flag).
- One row per choice (`--choices`) for multilevel models (choice nested in participant; covariates: preset/highlight, position, scenic side).
- Quality flags: sound on < 50% of the shift (radio and jukebox columns marked low-quality), fewer than 6 of 7 route choices encountered, > 30% idle, missing `session_end`.
- README section: facets, coding, and that Imagination (1 probe) is a side analysis only.

---

## 10. Tests

- **Unit:** route pairs within ± 5% length and same road types (test over the map data); every not-yet-driven street offered once; counterbalancing of start station, highlights, presets and positions is seeded and logged; puzzle boxes open at ≤ 60 s; identical feedback for both options (test on the feedback config); earnings independent of choices; copy scan with the banned words in §5.
- **Playwright:** an "always the conventional option, never touches the radio" bot and an "always the open option, radio on jazz" bot both finish with the same earnings and the same end screen; a keyboard-only session; the debug summary shows the expected codes for both bots; accessibility scan of menus.
- One real-time run (2 bots) besides the accelerated runs.

---

## 11. Accessibility and devices

Desktop only (keyboard). Respect `prefers-reduced-motion` (camera shake off, softer drift effects). All choice screens keyboard-navigable with seeded left/right order. Subtitles for passenger lines.

---

## 12. Milestones (run through without pausing)

| # | Contents | Exit check |
| --- | --- | --- |
| T0 | `apps/taxi` scaffold, config, consent and debrief from ui-kit, schema stubs, new branch | App boots |
| T1 | City map, driving feel, traffic and pedestrian loops, GPS and minimap | A fare can be driven; soft bounces; no failure possible |
| T2 | Fares, passengers, earnings bar, fixed fare 1, route pairs with matching tests | Route tests pass |
| T3 | Radio with counterbalanced start, matched tracks, sound-state logging | Radio tests pass |
| T4 | Diner breaks: dish, jukebox, newspaper, puzzle boxes | Break tests pass |
| T5 | Car lot: cab and dashboard choices | Car lot tests pass |
| T6 | Debug overlay and researcher summary; analysis module and README | Analysis tests pass |
| T7 | Polish (sound, juice in driving, city life), e2e bots, real-time run, publish to the playtest site | Playable build live; report back |

---

## 13. Open questions (TO VERIFY)

1. All texts: intro, passenger lines, dish names, newspaper pieces, puzzle prompt.
2. Music track selection and quality pre-rating (about 20 raters).
3. Whether 7 route choices and 3–4 of each break choice are enough after the pilot.
4. Whether to keep the "Talk" station.
5. Consent text, including that sound is part of the game.

## 14. Scientific basis (short)

- Openness facets and items: IPIP-NEO-120 (Johnson, 2014); Artistic interests, Adventurousness and Intellect carry the factor best; Liberalism and Emotionality are left out.
- Music preference: Openness relates to liking reflective and complex music, and also intense and rebellious music, and not to conventional upbeat music (Rentfrow & Gosling, 2003).
- Many repeated, matched choices are needed because single behaviors relate weakly to traits (Fleeson & Gallagher, 2009).
