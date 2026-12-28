#!/usr/bin/env python3
"""Little Worlds: per-participant candidate variables from NDJSON event logs, per location.

    python3 analysis/compute_metrics.py server/data/<study>/*.ndjson -o metrics.csv
    python3 analysis/compute_metrics.py server/data/<study>/*.ndjson --module workshop -o workshop.csv
    python3 analysis/compute_metrics.py server/data/<study>/*.ndjson --module festival -o festival.csv
    python3 analysis/compute_metrics.py server/data/<study>/*.ndjson --module kite -o kite.csv
        [--events kite_events.csv] [--consent-compare kite_consent.csv]
    python3 analysis/compute_metrics.py server/data/<study>/*.ndjson --module taxi -o taxi.csv [--choices taxi_choices.csv]

Sessions are split by location (`session_start.module`; a session without it is a museum
session, as logged before the field existed). Each run writes one table for one module: Tiny
Museum (museum PRD section 12, the default), Little Workshop (workshop PRD section 12), Lantern
Night (festival PRD section 13 with docs/lantern-night-redesign.md section 9; one session), Wind Traveller (wind traveller PRD
section 14; per-event rows with --events) or First Shift (first shift PRD section 9; per-choice rows with --choices).

These are candidate variables only, with no weights and no interpretation. The game never
computes scores; this script is the only place where behavior is summarized, and only for the
research team. Definitions are documented in analysis/README.md.

Rules (PRD section 12):
- Idle time is excluded from all durations (client-reported activeMs, or active time
  reconstructed from idle_start / idle_end events).
- Required actions are not voluntary: the 24 rating screens (Modes A, B) and opening the museum.
- quality_flags: session < 60 s, > 50% idle, missing session_end, gaps in seq (plus a few
  descriptive flags, see FLAG_* below).
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterable

import pandas as pd

STYLES = ("renaissance", "impressionism", "cubism", "japanese")
RATED_MODES = {"A", "B"}
MUSEUM_MODES = {"B", "C"}
SHORT_SESSION_MS = 60_000
MAX_IDLE_SHARE = 0.5
ZOOM_EPS = 1e-3

DEFAULT_MANIFEST = Path(__file__).resolve().parent.parent / "apps" / "museum" / "public" / "artworks" / "manifest.json"

# Little Workshop event types (workshop PRD section 9).
WORKSHOP_TYPES = frozenset(
    {
        "station_enter",
        "station_leave",
        "festival_start",
        "commitment_offer",
        "commitment_response",
        "commitment_step",
        "commitment_fulfilled",
        "sanding_cue",
        "sanding_stroke",
        "trainset_arrive",
        "trainset_enter",
        "trainset_exit",
        "trainset_action",
        "planning_aid_open",
        "planning_aid_close",
        "ridge_move",
        "step_complete",
        "tool_pickup",
        "tool_drop",
        "tin_toggle",
        "scrap_spawn",
        "scrap_clear",
        "paint_choice",
        "test_pressed",
        "snapshot",
    }
)
MODULES = ("museum", "workshop", "festival", "kite", "taxi")
WORKSHOP_STATIONS = (1, 2, 3)
# Residue variables computed per station (suffix _s1.._s3) and as the mean over the stations
# that were left (suffix _mean; workshop PRD section 12: "per station and mean").
WORKSHOP_STATION_VARS = (
    "tool_return_rate",
    "home_hook_rate",
    "extra_tools_out",
    "tins_closed_rate",
    "scrap_clearance",
    "clutter_items",
    "ms_after_test",
    "active_ms_after_test",
)
# Workshop review flag (not an exclusion): session < 2 min, the research team's setting (PRD section
# 12 says 3 min; see OPEN_QUESTIONS.md)
WORKSHOP_SHORT_SESSION_MS = 120_000

# Every event type the games can log (packages/schema/src/events.ts). A test keeps them in sync.
# Lantern Festival events (packages/schema FESTIVAL_EVENT_TYPES and the shared opportunity and
# position events).
FESTIVAL_TYPES = frozenset(
    {
        "group_decision_offer",
        "group_decision_response",
        "group_follow",
        "phase_start",
        "making_end",
        "lantern_piece",
        "lantern_complete",
        "float_test_offer",
        "float_test_response",
        "canal_lit",
        "finale_position",
        "quiet_complete",
        "activity_leave",
        "svo_item_shown",
        "svo_item_answer",
        "svo_paid_item",
        "delivery_menu_shown",
        "delivery_choice",
        "delivery_complete",
        "delivery_rest_end",
        "bonus_summary",
        "boat_customize",
        "sail_to",
        "dock_arrive",
        "dock_leave",
        "activity_spot_choose",
        "activity_complete",
        "contact_initiate",
        "companion_join",
        "companion_leave",
        "invitation_offer",
        "invitation_response",
        "opportunity_encountered",
        "position_sample",
    }
)

# Wind Traveller (kite) events (wind traveller PRD section 10).
KITE_TYPES = frozenset(
    {
        "kite_design",
        "landscape_enter",
        "landscape_leave",
        "landscape_overtime",
        "viewpoint_move",
        "kite_target",
        "weather_card_open",
        "weather_card_close",
        "event_cue",
        "event_resolve",
        "interruption_start",
        "interruption_end",
        "interruption_input",
        "window_mark",
        "checkin_shown",
        "checkin_response",
        "cursor_batch",
        "cursor_consent",
        "pointer_hint",
        "pause_open",
        "pause_close",
        # photo journey (docs/photo-journey-redesign.md section 8)
        "photo_snap",
        "album_open",
        "album_close",
        "postcard_shown",
    }
)

# First Shift (taxi) events (first shift PRD section 7; `phase_start` is shared with the festival).
TAXI_TYPES = frozenset(
    {
        "cab_choice",
        "dash_choice",
        "radio_start",
        "radio_change",
        "radio_air",
        "sound_state",
        "fare_start",
        "fare_end",
        "route_offer",
        "route_choice",
        "dish_offer",
        "dish_choice",
        "jukebox_offer",
        "jukebox_choice",
        "paper_view",
        "paper_click",
        "paper_switch",
        "paper_choice",
        "paper_read",
        "puzzle_choice",
        "puzzle_end",
        "wall_bounce",
        "tokens_update",
        "path_sample",
        "dispatch_call",
        "logbook_choice",
        "logbook_window",
        "logbook_entry",
        "litter_offer",
        "litter_cleaned",
        "item_offer",
        "item_line",
        "item_returned",
        "school_zone",
        "stranded_offer",
        "stranded_missed",
        "stranded_choice",
        "fuel_offer",
        "fuel_refuel",
        "fuel_warning",
        "short_offer",
        "short_choice",
        "voucher_offer",
        "voucher_choice",
        "cutoff_offer",
        "cutoff_choice",
        "message_shown",
        "message_resolve",
        "traffic_map_open",
        "traffic_map_close",
        "setback_start",
        "setback_end",
        "shared_offer",
        "shared_choice",
        "seat_choice",
        "cb_toggle",
        "cb_question",
        "cb_reply",
        "smalltalk_offer",
        "smalltalk_choice",
        "harbor_choice",
        "break_end",
        "pause_open",
        "pause_close",
        # Robin, the delegation layer (v3 PRD section 8)
        "robin_install",
        "robin_setup_shown",
        "robin_setup_confirm",
        "robin_settings_open",
        "robin_settings_change",
        "robin_event_shown",
        "robin_response",
        "robin_draft",
        "robin_selfhandle",
        "robin_detail_open",
        "robin_undo",
        "robin_tray_open",
        "robin_report_popup",
        "robin_mistake",
        "robin_keep",
        "robin_wtp",
        "robin_fare10_task",
    }
)

# Two-day festival events (before Lantern Night, 2026-12-10): no longer logged, still read from
# older logs.
LEGACY_FESTIVAL_TYPES = frozenset({"day_start", "gathering_offer", "gathering_response", "finale_offer"})
# Wind Traveller events from before the photo journey (the travel journal and the Picture button):
# still read, no longer in the schema
LEGACY_KITE_TYPES = frozenset({"picture_capture", "journal_view"})
# First Shift v1 (before the five-trait version): replaced by tokens_update. v2: red lights (gone with v3)
LEGACY_TAXI_TYPES = frozenset({"earnings_update", "traffic_light"})

KNOWN_TYPES = WORKSHOP_TYPES | FESTIVAL_TYPES | LEGACY_FESTIVAL_TYPES | KITE_TYPES | LEGACY_KITE_TYPES | TAXI_TYPES | LEGACY_TAXI_TYPES | frozenset(
    {
        "session_start",
        "device_info",
        "consent_given",
        "phase_enter",
        "phase_exit",
        "archive_order",
        "rating_shown",
        "rating_given",
        "archive_toggle",
        "thumb_visible",
        "artwork_open",
        "artwork_close",
        "zoom",
        "pan",
        "favorite_toggle",
        "slot_place",
        "slot_swap",
        "slot_remove",
        "autofill",
        "customize",
        "open_confirm",
        "museum_open",
        "walkthrough_skip",
        "save_image",
        "revisit_customize",
        "idle_start",
        "idle_end",
        "visibility_change",
        "session_end",
        "sound_toggle",
        "perf_sample",
    }
)
ENVELOPE_KEYS = ("v", "studyId", "participantId", "sessionId", "mode", "seq", "t", "wall", "type", "payload")

FLAG_SHORT = "short_session"  # total time < 60 s
FLAG_IDLE = "mostly_idle"  # more than 50% of the session inactive
FLAG_NO_END = "missing_session_end"  # a session without session_end
FLAG_SEQ_GAP = "seq_gap"  # a session whose seq is not 0..n-1
FLAG_MULTI = "multiple_sessions"  # the participant has more than one session (e.g. a reload)
FLAG_NO_MUSEUM = "no_museum_open"  # Mode B/C without museum_open (left before opening)
FLAG_INCOMPLETE = "incomplete_ratings"  # Mode A/B with fewer ratings than artworks
FLAG_MANIFEST = "manifest_version_mismatch"  # logged manifestVersion differs from --manifest
FLAG_THUMBS = "archive_not_all_seen"  # Mode B/C: archive opened, but not every thumbnail was in view
FLAG_MAKING_SHORT = "making_short"  # festival: phase A (making the lantern) < 7.5 min active
FLAG_MOMENTS_MISSING = "moments_missing"  # festival: fewer than 6 of the 7 scheduled moments encountered
FLAG_DELIVERY_SHORT = "delivery_short"  # festival: phase C (lighting the canal) < 4 min active
FLAG_SVO_INCOMPLETE = "svo_incomplete"  # festival: fewer than 6 SVO answers
FLAG_TIME_SCALED = "time_scaled"  # festival: the phase clocks were sped up (?speed=, development only)
FLAG_MOMENT_LATE = "moment_late"  # festival: a scheduled moment waited more than 21 s (another dialog was open)
FLAG_LOW_FPS = "low_fps"  # median frame rate < 30 in more than 20% of the 10 s samples (any app)
FLAG_MISSING_SNAPSHOTS = "missing_snapshots"  # workshop: a station entered without a leave snapshot, or the festival without station 3's end snapshot


# --------------------------------------------------------------------------------------------
# Loading


@dataclass
class LoadReport:
    lines: int = 0
    malformed: int = 0
    unknown_type: int = 0
    duplicates: int = 0


def load_events(paths: Iterable[str | Path], report: LoadReport | None = None) -> list[dict[str, Any]]:
    """Reads NDJSON files. Skips malformed lines and unknown types; drops duplicate (sessionId, seq)."""
    report = report if report is not None else LoadReport()
    seen: set[tuple[str, int]] = set()
    events: list[dict[str, Any]] = []
    for path in paths:
        with open(path, encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if not line:
                    continue
                report.lines += 1
                try:
                    e = json.loads(line)
                except json.JSONDecodeError:
                    report.malformed += 1
                    continue
                if not isinstance(e, dict) or any(k not in e for k in ENVELOPE_KEYS) or not isinstance(e["payload"], dict):
                    report.malformed += 1
                    continue
                if e["type"] not in KNOWN_TYPES:
                    report.unknown_type += 1
                    continue
                key = (e["sessionId"], e["seq"])
                if key in seen:
                    report.duplicates += 1
                    continue
                seen.add(key)
                events.append(e)
    return events


def load_manifest(path: str | Path) -> dict[str, Any]:
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


# --------------------------------------------------------------------------------------------
# One session


@dataclass
class Session:
    session_id: str
    events: list[dict[str, Any]]  # sorted by seq
    phases: list[str | None] = field(default_factory=list)  # phase in effect at each event
    inactive: list[tuple[float, float]] = field(default_factory=list)  # [start, end) inactive spans
    end_t: float = 0.0

    @classmethod
    def build(cls, session_id: str, events: list[dict[str, Any]]) -> "Session":
        events = sorted(events, key=lambda e: e["seq"])
        s = cls(session_id, events)
        phase: str | None = None
        for e in events:
            if e["type"] == "phase_enter":
                phase = e["payload"]["phase"]
            s.phases.append(phase)
        ends = [e for e in events if e["type"] == "session_end"]
        s.end_t = float(ends[-1]["t"]) if ends else float(events[-1]["t"]) if events else 0.0
        # Inactive spans from idle_start / idle_end. The tracker starts active (it logs idle_start
        # at once if the page starts hidden or unfocused).
        idle_since: float | None = None
        for e in events:
            if e["type"] == "idle_start" and idle_since is None:
                idle_since = float(e["t"])
            elif e["type"] == "idle_end" and idle_since is not None:
                s.inactive.append((idle_since, float(e["t"])))
                idle_since = None
        if idle_since is not None and s.end_t > idle_since:
            s.inactive.append((idle_since, s.end_t))
        return s

    @property
    def last_end(self) -> dict[str, Any] | None:
        ends = [e for e in self.events if e["type"] == "session_end"]
        return ends[-1] if ends else None

    def active_ms_between(self, t0: float, t1: float) -> float:
        if t1 <= t0:
            return 0.0
        idle = sum(max(0.0, min(b, t1) - max(a, t0)) for a, b in self.inactive)
        return max(0.0, (t1 - t0) - idle)

    def phase_spans(self, phase: str) -> list[tuple[float, float]]:
        """Time spans during which `phase` was the current phase."""
        spans: list[tuple[float, float]] = []
        start: float | None = None
        for e in self.events:
            if e["type"] != "phase_enter":
                continue
            if start is not None:
                spans.append((start, float(e["t"])))
                start = None
            if e["payload"]["phase"] == phase:
                start = float(e["t"])
        if start is not None:
            spans.append((start, self.end_t))
        return spans

    def total_ms(self) -> float:
        end = self.last_end
        return float(end["payload"]["totalMs"]) if end else self.end_t

    def active_ms(self) -> float:
        end = self.last_end
        return float(end["payload"]["activeMs"]) if end else self.active_ms_between(0.0, self.end_t)

    def seq_ok(self) -> bool:
        return [e["seq"] for e in self.events] == list(range(len(self.events)))


# --------------------------------------------------------------------------------------------
# Helpers


def nan() -> float:
    return float("nan")


def mean(values: Iterable[float]) -> float:
    vals = [v for v in values if v is not None and not (isinstance(v, float) and math.isnan(v))]
    return sum(vals) / len(vals) if vals else nan()


def entropy_bits(counts: Iterable[int]) -> float:
    counts = [c for c in counts if c > 0]
    n = sum(counts)
    if n == 0:
        return nan()
    return -sum((c / n) * math.log2(c / n) for c in counts) + 0.0


def is_voluntary(e: dict[str, Any], phase: str | None) -> bool:
    """Player-initiated actions that nothing in the game requires.

    Not voluntary: consent, rating screens (rating_shown / rating_given and the artwork_open /
    artwork_close that each rating screen logs), opening the museum (open_confirm confirmed),
    automatic placements (source "auto", trigger "on_open"), activity and lifecycle events.
    artwork_close is not counted because it is the end of an artwork_open.
    Zoom and pan on rating screens are voluntary (rating does not require them).
    """
    t, p = e["type"], e["payload"]
    if t == "artwork_open":
        return phase != "rating"
    if t in ("archive_toggle", "zoom", "pan", "favorite_toggle", "slot_swap", "slot_remove", "customize"):
        return True
    if t in ("walkthrough_skip", "save_image", "revisit_customize"):
        return True
    if t == "slot_place":
        return p["source"] != "auto"
    if t == "autofill":
        return p["trigger"] == "button"
    if t == "open_confirm":
        return not p["confirmed"]  # cancelling is a choice; opening is required
    return False


@dataclass
class View:
    artwork_id: str
    voluntary: bool
    active_ms: float = 0.0
    max_zoom: float = 1.0
    closed: bool = False


def collect_views(sessions: list[Session]) -> list[View]:
    """Pairs each artwork_open with the artwork_close that follows it (one inspect view at a time)."""
    views: list[View] = []
    for s in sessions:
        current: View | None = None
        for e, phase in zip(s.events, s.phases):
            if e["type"] == "artwork_open":
                current = View(e["payload"]["artworkId"], voluntary=phase != "rating")
                views.append(current)
            elif e["type"] == "artwork_close" and current is not None and current.artwork_id == e["payload"]["artworkId"]:
                current.active_ms = float(e["payload"]["activeMs"])
                current.max_zoom = float(e["payload"]["maxZoom"])
                current.closed = True
                current = None
    return views


# --------------------------------------------------------------------------------------------
# One participant


# Covariates every app logs (not measured behaviors): the sound setting (mood) and how smoothly the
# game ran (perf_sample: median frame rate per 10 s of active play). A session that stuttered can
# look like a personality difference (fewer activities, slower choices), hence the low_fps flag.
LOW_FPS = 30.0
LOW_FPS_MAX_SHARE = 0.2
# The sound channel each app's main toggle sets: the festival and the workshop have one toggle for
# everything ("all"); the museum's effects toggle is "effects" (its ambience toggle is separate).
MAIN_SOUND_CHANNELS = ("all", "effects")


def sound_spans(s: "Session", channel: str) -> tuple[bool | None, list[tuple[float, float]]]:
    """The channel's state at session_start and the spans during which it was off."""
    start = next((e for e in s.events if e["type"] == "session_start"), None)
    state = (start["payload"].get("sound") or {}).get(channel) if start else None
    initial = state
    off: list[tuple[float, float]] = []
    off_since: float | None = 0.0 if state is False else None
    for e in s.events:
        if e["type"] != "sound_toggle" or e["payload"]["channel"] != channel:
            continue
        on = bool(e["payload"]["on"])
        if not on and off_since is None:
            off_since = float(e["t"])
        elif on and off_since is not None:
            off.append((off_since, float(e["t"])))
            off_since = None
        state = on
    if off_since is not None and s.end_t > off_since:
        off.append((off_since, s.end_t))
    return initial, off


def covariates(sessions: list["Session"], prefix: str = "") -> dict[str, Any]:
    """Sound and frame-rate covariates over the given sessions (one participant, one app or day)."""
    row: dict[str, Any] = {}
    events = [e for s in sessions for e in s.events]
    channel = next(
        (c for c in MAIN_SOUND_CHANNELS for e in events if e["type"] == "session_start" and c in (e["payload"].get("sound") or {})),
        None,
    ) or next((e["payload"]["channel"] for e in events if e["type"] == "sound_toggle" and e["payload"]["channel"] in MAIN_SOUND_CHANNELS), None)
    toggles = [e for e in events if e["type"] == "sound_toggle"]
    row[f"{prefix}sound_toggles_n"] = len(toggles) if sessions else nan()
    if channel is None or not sessions:
        row[f"{prefix}sound_on_start"] = nan()
        row[f"{prefix}sound_off_share"] = nan()
    else:
        initial, _ = sound_spans(sessions[0], channel)
        row[f"{prefix}sound_on_start"] = nan() if initial is None else int(initial)
        active = sum(s.active_ms_between(0.0, s.end_t) for s in sessions)
        off = sum(s.active_ms_between(a, b) for s in sessions for a, b in sound_spans(s, channel)[1])
        row[f"{prefix}sound_off_share"] = off / active if active > 0 else nan()
    fps = [float(e["payload"]["medianFps"]) for e in events if e["type"] == "perf_sample"]
    row[f"{prefix}perf_samples_n"] = len(fps) if sessions else nan()
    row[f"{prefix}fps_median"] = float(pd.Series(fps).median()) if fps else nan()
    row[f"{prefix}low_fps_share"] = sum(1 for f in fps if f < LOW_FPS) / len(fps) if fps else nan()
    return row


def low_fps(row: dict[str, Any], prefix: str = "") -> bool:
    share = row.get(f"{prefix}low_fps_share")
    return share is not None and not pd.isna(share) and share > LOW_FPS_MAX_SHARE


def participant_row(events: list[dict[str, Any]], manifest: dict[str, Any], complexity_split: float | None) -> dict[str, Any]:
    by_session: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for e in events:
        by_session[e["sessionId"]].append(e)
    # sessions in the order they started (wall clock of their first event)
    sessions = sorted(
        (Session.build(sid, evs) for sid, evs in by_session.items()),
        key=lambda s: (s.events[0]["wall"], s.session_id),
    )
    all_events = [(s, e, ph) for s in sessions for e, ph in zip(s.events, s.phases)]
    first = sessions[0].events[0]
    modes = sorted({e["mode"] for _, e, _ in all_events})
    mode = modes[0] if len(modes) == 1 else "|".join(modes)

    art = {a["id"]: a for a in manifest["artworks"]}
    style_of = {k: a["style"] for k, a in art.items()}
    complexity_of = {k: a.get("complexity") for k, a in art.items()}

    def of_type(t: str) -> list[dict[str, Any]]:
        return [e for _, e, _ in all_events if e["type"] == t]

    starts = of_type("session_start")
    row: dict[str, Any] = {
        "study_id": first["studyId"],
        "participant_id": first["participantId"],
        "mode": mode,
        "n_sessions": len(sessions),
        "first_wall": first["wall"],
        "app_version": starts[0]["payload"]["appVersion"] if starts else None,
        "manifest_version": starts[0]["payload"]["manifestVersion"] if starts else None,
        "seed": starts[0]["payload"]["seed"] if starts else None,
    }

    # ---- Liking (A, B): last rating per artwork across sessions
    ratings: dict[str, int] = {}
    for e in of_type("rating_given"):
        ratings[e["payload"]["artworkId"]] = int(e["payload"]["value"])
    rated = mode in RATED_MODES
    row["n_ratings"] = len(ratings) if rated else nan()
    row["mean_liking"] = mean(ratings.values()) if rated else nan()
    for st in STYLES:
        row[f"mean_liking_{st}"] = mean(v for k, v in ratings.items() if style_of.get(k) == st) if rated else nan()
    split = complexity_split
    if split is None:
        known = sorted(c for c in complexity_of.values() if c is not None)
        split = float(pd.Series(known).median()) if known else None
    if rated and split is not None:
        row["mean_liking_high_complexity"] = mean(
            v for k, v in ratings.items() if complexity_of.get(k) is not None and complexity_of[k] > split
        )
        row["mean_liking_low_complexity"] = mean(
            v for k, v in ratings.items() if complexity_of.get(k) is not None and complexity_of[k] < split
        )
    else:
        row["mean_liking_high_complexity"] = nan()
        row["mean_liking_low_complexity"] = nan()

    museum = mode in MUSEUM_MODES

    # ---- Engagement (B, C)
    voluntary = [(e, ph) for _, e, ph in all_events if is_voluntary(e, ph)]
    total_ms = sum(s.total_ms() for s in sessions)
    active_ms = sum(s.active_ms() for s in sessions)
    row["n_voluntary_events"] = len(voluntary) if museum else nan()
    row["n_voluntary_events_museum"] = sum(1 for _, ph in voluntary if ph == "museum") if museum else nan()
    row["active_ms_total"] = active_ms if museum else nan()
    row["active_ms_museum_phase"] = (
        sum(s.active_ms_between(a, b) for s in sessions for a, b in s.phase_spans("museum")) if museum else nan()
    )

    # ---- Breadth and depth (voluntary inspect views: B, C)
    views = [v for v in collect_views(sessions) if v.voluntary]
    per_art: dict[str, list[View]] = defaultdict(list)
    for v in views:
        per_art[v.artwork_id].append(v)
    opened = list(per_art)
    style_counts = Counter(style_of.get(a) for a in opened if style_of.get(a))
    # Encountered opportunities: the archive opened, and the thumbnails that were at least half in view
    archive_opened = any(e["payload"]["open"] for e in of_type("archive_toggle"))
    thumbs_seen = {e["payload"]["artworkId"] for e in of_type("thumb_visible")}
    row["archive_opened"] = int(archive_opened) if museum else nan()
    row["n_thumbs_seen"] = len(thumbs_seen) if museum else nan()
    row["n_unique_opened"] = len(opened) if museum else nan()
    row["n_styles_opened"] = len(style_counts) if museum else nan()
    row["style_entropy_opened"] = entropy_bits(style_counts.values()) if museum else nan()
    if museum and opened:
        row["mean_active_view_ms"] = mean(sum(v.active_ms for v in vs if v.closed) for vs in per_art.values())
        row["revisit_rate"] = sum(1 for vs in per_art.values() if len(vs) >= 2) / len(opened)
        row["zoom_rate"] = sum(1 for vs in per_art.values() if max(v.max_zoom for v in vs) > 1 + ZOOM_EPS) / len(opened)
        row["mean_max_zoom"] = mean(max(v.max_zoom for v in vs) for vs in per_art.values())
    else:
        for k in ("mean_active_view_ms", "revisit_rate", "zoom_rate", "mean_max_zoom"):
            row[k] = nan()

    # ---- Preference (final museum_open)
    opens = of_type("museum_open")
    final = opens[-1]["payload"] if opens else None
    displayed = [a for a in final["wall"] if a] if final else []
    favorites = list(final["favorites"]) if final else []
    for st in STYLES:
        row[f"share_{st}_displayed"] = (
            sum(1 for a in displayed if style_of.get(a) == st) / len(displayed) if museum and displayed else nan()
        )
    for st in STYLES:
        row[f"share_{st}_favorited"] = (
            sum(1 for a in favorites if style_of.get(a) == st) / len(favorites) if museum and favorites else nan()
        )
    row["mean_complexity_displayed"] = (
        mean(complexity_of.get(a) for a in displayed if complexity_of.get(a) is not None) if museum else nan()
    )
    row["mean_complexity_favorited"] = (
        mean(complexity_of.get(a) for a in favorites if complexity_of.get(a) is not None) if museum else nan()
    )
    row["n_favorites"] = len(favorites) if museum and final else nan()

    # ---- Customization (exploratory)
    customs = of_type("customize")
    places = of_type("slot_place")
    fills = of_type("autofill")
    row["n_customize_events"] = len(customs) if museum else nan()
    row["n_distinct_settings_tried"] = len({(e["payload"]["target"], e["payload"]["value"]) for e in customs}) if museum else nan()
    row["n_rearrangements"] = (
        len(of_type("slot_swap"))
        + len(of_type("slot_remove"))
        + sum(1 for e in places if e["payload"]["source"] != "auto" and e["payload"]["replacedArtworkId"] is not None)
        if museum
        else nan()
    )
    row["used_autofill"] = int(any(e["payload"]["trigger"] == "button" for e in fills)) if museum else nan()
    row["autofill_on_open"] = int(any(e["payload"]["trigger"] == "on_open" and e["payload"]["filled"] for e in fills)) if museum else nan()

    # ---- Process
    row["total_ms"] = total_ms
    row["active_ms"] = active_ms
    row["n_idle_periods"] = len(of_type("idle_start"))
    pointers = sorted({e["payload"]["pointerType"] for e in of_type("device_info")})
    row["device_pointer_type"] = "|".join(pointers) if pointers else None

    # ---- Covariates (sound, frame rate)
    row.update(covariates(sessions))
    amb_active = sum(s.active_ms_between(0.0, s.end_t) for s in sessions)
    amb_off = sum(s.active_ms_between(a, b) for s in sessions for a, b in sound_spans(s, "ambience")[1])
    amb_known = any("ambience" in (e["payload"].get("sound") or {}) for e in of_type("session_start"))
    row["ambience_on_share"] = 1 - amb_off / amb_active if amb_known and amb_active > 0 else nan()

    # ---- Quality flags
    flags: list[str] = []
    if total_ms < SHORT_SESSION_MS:
        flags.append(FLAG_SHORT)
    if total_ms > 0 and (total_ms - active_ms) / total_ms > MAX_IDLE_SHARE:
        flags.append(FLAG_IDLE)
    if any(s.last_end is None for s in sessions):
        flags.append(FLAG_NO_END)
    if not all(s.seq_ok() for s in sessions):
        flags.append(FLAG_SEQ_GAP)
    if len(sessions) > 1:
        flags.append(FLAG_MULTI)
    if museum and final is None:
        flags.append(FLAG_NO_MUSEUM)
    if rated and len(ratings) < len(art):
        flags.append(FLAG_INCOMPLETE)
    if museum and archive_opened and len(thumbs_seen) < len(art):
        flags.append(FLAG_THUMBS)
    if row["manifest_version"] is not None and row["manifest_version"] != manifest.get("version"):
        flags.append(FLAG_MANIFEST)
    if low_fps(row):
        flags.append(FLAG_LOW_FPS)
    row["quality_flags"] = ";".join(flags)
    return row


# --------------------------------------------------------------------------------------------
# Whole data set


def compute_metrics(
    events: list[dict[str, Any]], manifest: dict[str, Any], complexity_split: float | None = None
) -> pd.DataFrame:
    """The museum table (the default; see compute_module_metrics for any module)."""
    return compute_module_metrics(events, "museum", manifest, complexity_split)


def session_modules(events: Iterable[dict[str, Any]]) -> dict[str, str]:
    """Module of every session: session_start.module, else the envelope mode ("W" = workshop,
    "F" = festival, "K" = kite, "T" = taxi), else museum."""
    out: dict[str, str] = {}
    for e in events:
        sid = e["sessionId"]
        if e["type"] == "session_start":
            out[sid] = e["payload"].get("module", "museum")
        elif sid not in out:
            out[sid] = {"W": "workshop", "F": "festival", "K": "kite", "T": "taxi"}.get(e.get("mode"), "museum")
    return out


def split_by_module(events: list[dict[str, Any]]) -> dict[str, list[dict[str, Any]]]:
    modules = session_modules(events)
    out: dict[str, list[dict[str, Any]]] = {m: [] for m in MODULES}
    for e in events:
        out.setdefault(modules[e["sessionId"]], []).append(e)
    return out


def compute_module_metrics(
    events: list[dict[str, Any]],
    module: str,
    manifest: dict[str, Any] | None = None,
    complexity_split: float | None = None,
    delegation_halves: bool = False,
) -> pd.DataFrame:
    """One row per (studyId, participantId) among the sessions of `module`."""
    mine = split_by_module(events).get(module, [])
    by_participant: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    for e in mine:
        by_participant[(e["studyId"], e["participantId"])].append(e)
    if module == "museum":
        if manifest is None:
            raise ValueError("the museum table needs the artwork manifest")
        rows = [participant_row(evs, manifest, complexity_split) for _, evs in sorted(by_participant.items())]
    elif module == "workshop":
        rows = [workshop_row(evs) for _, evs in sorted(by_participant.items())]
    elif module == "festival":
        rows = [festival_row(evs) for _, evs in sorted(by_participant.items())]
    elif module == "kite":
        rows = [kite_row(evs) for _, evs in sorted(by_participant.items())]
    elif module == "taxi":
        rows = [taxi_row(evs, delegation_halves) for _, evs in sorted(by_participant.items())]
    else:
        raise ValueError(f"unknown module {module!r}")
    return pd.DataFrame(rows)


# --------------------------------------------------------------------------------------------
# Little Workshop (workshop PRD section 12). Candidate variables only: no combined score.

WORKSHOP_REQUESTS = ("top", "whistle", "yoyo")


def workshop_commitments(sessions: list["Session"]) -> dict[str, Any]:
    """Dutifulness (PRD section 7.1, 12). Accepting (helpfulness, Agreeableness-related) and
    fulfilling are kept apart. A request that was never offered is missing, not "no" (GDD 6.8):
    with no offer at all (module off, or the session ended first) every column is empty.
    `answer_order_accept_first` is a covariate: 1 when "Sure" was the left (and first) answer,
    0 when "Sorry, not this time" was (counterbalanced per participant, seeded)."""
    offered: dict[str, tuple[Session, float]] = {}
    orders: list[str] = []
    answered: dict[str, tuple[Session, float, bool]] = {}
    steps: dict[str, int] = defaultdict(int)
    fulfilled: dict[str, tuple[Session, float]] = {}
    for s in sessions:
        for e in s.events:
            p = e["payload"]
            if e["type"] == "commitment_offer":
                offered.setdefault(p["requestId"], (s, float(e["t"])))
                if "answerOrder" in p:
                    orders.append(p["answerOrder"])
            elif e["type"] == "commitment_response":
                answered.setdefault(p["requestId"], (s, float(e["t"]), bool(p["accepted"])))
            elif e["type"] == "commitment_step":
                steps[p["requestId"]] += 1
            elif e["type"] == "commitment_fulfilled":
                fulfilled.setdefault(p["requestId"], (s, float(e["t"])))
    out: dict[str, Any] = {}
    for r in WORKSHOP_REQUESTS:
        acc = answered.get(r)
        out[f"accepted_{r}"] = nan() if acc is None else int(acc[2])
        out[f"fulfilled_{r}"] = nan() if acc is None or not acc[2] else int(r in fulfilled)
    accepted = [r for r, a in answered.items() if a[2]]
    n_offered = len(offered)
    if n_offered == 0:
        for col in ("n_offered", "n_accepted", "accept_rate", "n_fulfilled", "n_started", "fulfil_rate_accepted", "fulfil_latency_ms", "response_ms", "answer_order_accept_first"):
            out[col] = nan()
        return out
    out["n_offered"] = n_offered
    out["n_accepted"] = len(accepted)
    out["accept_rate"] = len(accepted) / len(answered) if answered else nan()
    out["n_fulfilled"] = sum(1 for r in accepted if r in fulfilled)
    out["n_started"] = sum(1 for r in accepted if steps[r] > 0)
    out["fulfil_rate_accepted"] = out["n_fulfilled"] / len(accepted) if accepted else nan()
    # from the answer "Sure" to the item being made, in session time (same session only)
    out["fulfil_latency_ms"] = mean(
        fulfilled[r][1] - answered[r][1] for r in accepted if r in fulfilled and fulfilled[r][0] is answered[r][0]
    )
    # how long each offer stayed open (a covariate; offers come on arrival, before building)
    out["response_ms"] = mean(answered[r][1] - offered[r][1] for r in answered if r in offered and offered[r][0] is answered[r][0])
    # the same for every offer of a participant; mixed (should not happen) stays empty
    out["answer_order_accept_first"] = (
        int(orders[0] == "accept_first") if orders and len(set(orders)) == 1 else nan()
    )
    return out


SANDING_STATION_VARS = (
    "sanding_strokes",
    "sanding_any",
    "sanding_active_ms",
    "sanding_scraps",
    "sanding_scraps_remaining",
    "sanding_block_out",
)


def workshop_sanding(sessions: list["Session"]) -> dict[str, Any]:
    """Achievement-Striving (PRD section 7.2, 12), per station and as the mean over the stations
    where the sanding cue was shown (the opportunity encountered, GDD 6.8; elsewhere: missing).
    - sanding_strokes: strokes on the finished toy (sum of sanding_stroke.strokes)
    - sanding_any: 1 if any stroke was made
    - sanding_active_ms: active time holding the sanding block in bouts that sanded (from its
      pickup to its drop), idle periods removed
    - sanding_scraps: scraps sanding added
    - sanding_scraps_remaining, sanding_block_out: from the leave snapshot, the sanding scraps not
      in the bin and whether the sanding block is off its hook. Sanding is kept out of the
      Orderliness residue (scrap_clearance, extra_tools_out, clutter_items); these report its
      leftovers apart."""
    cue: set[int] = set()
    strokes: dict[int, int] = defaultdict(int)
    scraps: dict[int, int] = defaultdict(int)
    active: dict[int, float] = defaultdict(float)
    leave: dict[int, dict[str, Any]] = {}
    for s in sessions:
        held: tuple[int, float] | None = None
        sanded = False
        for e in s.events:
            p = e["payload"]
            t = e["type"]
            if t == "sanding_cue":
                cue.add(p["stationId"])
            elif t == "snapshot" and p["trigger"] == "leave":
                leave[p["stationId"]] = p
            elif t == "sanding_stroke":
                strokes[p["stationId"]] += int(p["strokes"])
                sanded = True
            elif t == "scrap_spawn" and p.get("source") == "sanding":
                scraps[p["stationId"]] += int(p["count"])
            elif t == "tool_pickup" and p["toolId"] == "sanding_block":
                held, sanded = (p["stationId"], float(e["t"])), False
            elif t == "tool_drop" and p["toolId"] == "sanding_block" and held is not None:
                if sanded:
                    active[held[0]] += s.active_ms_between(held[1], float(e["t"]))
                held, sanded = None, False
    out: dict[str, Any] = {}
    for st in WORKSHOP_STATIONS:
        k = f"_s{st}"
        seen = st in cue
        out["sanding_strokes" + k] = strokes[st] if seen else nan()
        out["sanding_any" + k] = int(strokes[st] > 0) if seen else nan()
        out["sanding_active_ms" + k] = active[st] if seen else nan()
        out["sanding_scraps" + k] = scraps[st] if seen else nan()
        snap = leave.get(st) if seen else None
        has = snap is not None and "sandingScrapsRemaining" in snap  # logs from before these fields: missing
        out["sanding_scraps_remaining" + k] = snap["sandingScrapsRemaining"] if has else nan()
        out["sanding_block_out" + k] = int(snap["sandingBlockOut"]) if has else nan()
    for col in SANDING_STATION_VARS:
        out[col + "_mean"] = mean(out[f"{col}_s{st}"] for st in WORKSHOP_STATIONS)
    out["sanding_active_ms_total"] = sum(active[st] for st in cue) if cue else nan()
    return out

DEFAULT_DISCIPLINE_WINDOW_MS = 180_000
BUILD_ACTIONS = frozenset({"tool_pickup", "tin_toggle", "step_complete", "paint_choice"})


def workshop_trainset(sessions: list["Session"]) -> dict[str, Any]:
    """Self-Discipline (PRD section 7.4, 12). The window starts when the train set arrives (station 2,
    right after the wheels step) and lasts `disciplineWindowMs` (from the session's config;
    wall-clock). Missing when the train set never arrived (module off, or the session ended first).
    - trainset_active_ms_window / trainset_ms_window: time at the train set within the window
      (active, idle removed / wall-clock)
    - trainset_entered_in_window: 1 if the player went to it within the window
    - ms_to_first_trainset: from the arrival to the first visit (missing if none)
    - ms_to_return_to_build: from the arrival to the first building action at station 2 made away
      from the train set (pickup, tin, step or paint; missing if none)
    - project_completed_in_window: 1 if the locomotive's last step was done within the window
    - trainset_window_truncated: 1 if the session ended before the window did
    - totals over the whole session (stations 2 and 3): trainset_active_ms_total, trainset_ms_total,
      trainset_visits, trainset_actions, and trainset_active_ms_s2 / _s3 by where it was opened from"""
    cols = (
        "trainset_active_ms_window",
        "trainset_ms_window",
        "trainset_entered_in_window",
        "ms_to_first_trainset",
        "ms_to_return_to_build",
        "project_completed_in_window",
        "trainset_window_truncated",
        "trainset_active_ms_total",
        "trainset_ms_total",
        "trainset_visits",
        "trainset_actions",
        "trainset_active_ms_s2",
        "trainset_active_ms_s3",
    )
    out: dict[str, Any] = {c: nan() for c in cols}
    for s in sessions:
        arrive = next((e for e in s.events if e["type"] == "trainset_arrive"), None)
        if arrive is None:
            continue
        start = next((e for e in s.events if e["type"] == "session_start"), None)
        window = DEFAULT_DISCIPLINE_WINDOW_MS
        if start is not None:
            window = float(start["payload"].get("config", {}).get("disciplineWindowMs", window))
        a = float(arrive["t"])
        w_end = a + window
        # visits: [enter, exit) spans, an unfinished one ends with the session
        visits: list[tuple[int, float, float]] = []
        open_at: tuple[int, float] | None = None
        first_build: float | None = None
        last_step: float | None = None
        actions = 0
        for e in s.events:
            t, p = float(e["t"]), e["payload"]
            if e["type"] == "trainset_enter":
                open_at = (p["stationId"], t)
            elif e["type"] == "trainset_exit" and open_at is not None:
                visits.append((open_at[0], open_at[1], t))
                open_at = None
            elif e["type"] == "trainset_action":
                actions += 1
            elif (
                e["type"] in BUILD_ACTIONS
                and p.get("stationId") == 2
                and t >= a
                and e["seq"] > arrive["seq"]
                and open_at is None
                and first_build is None
            ):
                first_build = t
            if e["type"] == "step_complete" and p["stationId"] == 2:
                last_step = t
        if open_at is not None:
            visits.append((open_at[0], open_at[1], s.end_t))
        in_window = [(max(t0, a), min(t1, w_end)) for _, t0, t1 in visits if t1 > a and t0 < w_end]
        out["trainset_active_ms_window"] = sum(s.active_ms_between(t0, t1) for t0, t1 in in_window)
        out["trainset_ms_window"] = sum(t1 - t0 for t0, t1 in in_window)
        out["trainset_entered_in_window"] = int(any(t0 < w_end for _, t0, _t1 in visits))
        out["ms_to_first_trainset"] = visits[0][1] - a if visits else nan()
        out["ms_to_return_to_build"] = first_build - a if first_build is not None else nan()
        steps2 = [e for e in s.events if e["type"] == "step_complete" and e["payload"]["stationId"] == 2]
        done = len(steps2) >= 4 and last_step is not None
        out["project_completed_in_window"] = int(done and last_step <= w_end)  # type: ignore[operator]
        out["trainset_window_truncated"] = int(s.end_t < w_end)
        out["trainset_active_ms_total"] = sum(s.active_ms_between(t0, t1) for _, t0, t1 in visits)
        out["trainset_ms_total"] = sum(t1 - t0 for _, t0, t1 in visits)
        out["trainset_visits"] = len(visits)
        out["trainset_actions"] = actions
        for st in (2, 3):
            out[f"trainset_active_ms_s{st}"] = sum(s.active_ms_between(t0, t1) for sid, t0, t1 in visits if sid == st)
        break  # the train set arrives once per participant; a reload starts a new session without it
    return out


def workshop_process(sessions: list["Session"]) -> dict[str, Any]:
    """Orderliness process and covariates (PRD section 12), per station and mean.
    - tidy_before_test_s<n>: share of the station's tidying actions made before Test (tidying: a
      tool put on a hook, a tin closed, scraps put in the bin, counted per scrap), out of those
      made before leaving the station; empty if the station had no tidying or no Test. Sanding is
      left out (the sanding block on a hook, sanding scraps binned)
    - build_active_ms_s<n>: active time from arriving at the station to pressing Test (building,
      including any module time in between); build_active_ms_total over the stations tested
    - build_active_ms_excl_trainset_s<n>: the same minus the active time spent at the train set
      within it (stations 2 and 3, train set module); equal to build_active_ms where there was no
      visit; _mean and _total likewise
    - paint_variety: distinct colors on the three toys as finally painted (Openness-related
      covariate), and paint_changes: color choices beyond the first for a part"""
    before: dict[int, int] = defaultdict(int)
    after: dict[int, int] = defaultdict(int)
    tested: dict[int, bool] = {}
    left: set[int] = set()
    build: dict[int, float] = {}
    build_excl: dict[int, float] = {}
    entered_at: dict[int, tuple["Session", float]] = {}
    visits: dict[int, list[tuple[float, float]]] = defaultdict(list)  # train set [enter, exit) per station
    final: dict[tuple[int, str], str] = {}
    choices = 0
    for s in sessions:
        visit_open: tuple[int, float] | None = None
        for e in s.events:
            t, p, typ = float(e["t"]), e["payload"], e["type"]
            st = p.get("stationId") if isinstance(p, dict) else None
            if typ == "station_enter":
                entered_at[st] = (s, t)
                tested[st] = False
                visits[st] = []
            elif typ == "trainset_enter":
                visit_open = (st, t)
            elif typ == "trainset_exit" and visit_open is not None:
                visits[visit_open[0]].append((visit_open[1], t))
                visit_open = None
            elif typ == "test_pressed":
                tested[st] = True
                if st in entered_at and entered_at[st][0] is s:
                    t0 = entered_at[st][1]
                    build[st] = s.active_ms_between(t0, t)
                    at_train = sum(s.active_ms_between(max(a, t0), min(b, t)) for a, b in visits[st] if min(b, t) > max(a, t0))
                    build_excl[st] = build[st] - at_train
            elif typ == "station_leave":
                left.add(st)
            elif typ == "paint_choice":
                choices += 1
                final[(st, p["part"])] = p["color"]
            # sanding (the block, its scraps) is left out, as in the residue measures
            tidy = (
                1
                if (typ == "tool_drop" and p["to"] == "hook" and p["toolId"] != "sanding_block")
                or (typ == "tin_toggle" and not p["open"])
                else int(p["count"]) - int(p.get("sanding", 0)) if typ == "scrap_clear" else 0
            )
            if tidy and st not in left:
                (after if tested.get(st) else before)[st] += tidy
    out: dict[str, Any] = {}
    for st in WORKSHOP_STATIONS:
        n = before[st] + after[st]
        out[f"tidy_before_test_s{st}"] = before[st] / n if n and tested.get(st) else nan()
        out[f"build_active_ms_s{st}"] = build.get(st, nan())
        out[f"build_active_ms_excl_trainset_s{st}"] = build_excl.get(st, nan())
    for col in ("tidy_before_test", "build_active_ms", "build_active_ms_excl_trainset"):
        out[col + "_mean"] = mean(out[f"{col}_s{st}"] for st in WORKSHOP_STATIONS)
    out["build_active_ms_total"] = sum(build.values()) if build else nan()
    out["build_active_ms_excl_trainset_total"] = sum(build_excl.values()) if build_excl else nan()
    out["paint_variety"] = len(set(final.values())) if final else nan()
    out["paint_changes"] = choices - len(final) if final else nan()
    return out


PLANNING_COLS = (
    "checklist_opened",
    "checklist_opens",
    "checklist_active_ms",
    "checklist_ms",
    "blueprint_opened",
    "blueprint_opens",
    "blueprint_active_ms",
    "blueprint_ms",
    "aid_opened_before_building",
    "fetched_ridge_before_walls",
    "ms_to_ridge_fetch",
)


def workshop_planning(sessions: list["Session"]) -> dict[str, Any]:
    """Cautiousness (PRD section 7.3, experimental). Missing unless the planning aids module was on
    and station 3 was entered (the opportunity encountered, GDD 6.8). The dull aid (checklist) and
    the interesting one (blueprint) are kept apart: browsing the blueprint may reflect curiosity
    (Openness), not cautiousness.
    - checklist_* / blueprint_*: opened (0/1), number of opens, time open (active, idle removed /
      wall-clock), an aid left open when the session ended counts until its end
    - aid_opened_before_building: 1 if an aid was opened before the first step at station 3
    - fetched_ridge_before_walls: 1 if the ridge piece was taken from its sill before the walls
      step was done (0 if after it, or never while the walls were done)
    - ms_to_ridge_fetch: from arriving at station 3 to taking the ridge piece (missing if never)"""
    out: dict[str, Any] = {c: nan() for c in PLANNING_COLS}
    for s in sessions:
        start = next((e for e in s.events if e["type"] == "session_start"), None)
        modules = start["payload"].get("config", {}).get("modules", {}) if start is not None else {}
        enter3 = next(
            (e for e in s.events if e["type"] == "station_enter" and e["payload"]["stationId"] == 3), None
        )
        if not modules.get("planningAids") or enter3 is None:
            continue
        opens: dict[str, int] = defaultdict(int)
        active: dict[str, float] = defaultdict(float)
        wall: dict[str, float] = defaultdict(float)
        open_at: tuple[str, float] | None = None
        first_aid: float | None = None
        first_step: float | None = None
        walls: int | None = None
        fetch: dict[str, Any] | None = None
        for e in s.events:
            t, p, typ = float(e["t"]), e["payload"], e["type"]
            if typ == "planning_aid_open":
                opens[p["aid"]] += 1
                open_at = (p["aid"], t)
                first_aid = t if first_aid is None else first_aid
            elif typ == "planning_aid_close" and open_at is not None:
                active[open_at[0]] += s.active_ms_between(open_at[1], t)
                wall[open_at[0]] += t - open_at[1]
                open_at = None
            elif typ == "step_complete" and p["stationId"] == 3:
                first_step = t if first_step is None else first_step
                if p["step"] == "assemble_walls" and walls is None:
                    walls = e["seq"]
            elif typ == "ridge_move" and fetch is None:
                fetch = e
        if open_at is not None:
            active[open_at[0]] += s.active_ms_between(open_at[1], s.end_t)
            wall[open_at[0]] += s.end_t - open_at[1]
        for aid in ("checklist", "blueprint"):
            out[f"{aid}_opened"] = int(opens[aid] > 0)
            out[f"{aid}_opens"] = opens[aid]
            out[f"{aid}_active_ms"] = active[aid]
            out[f"{aid}_ms"] = wall[aid]
        out["aid_opened_before_building"] = int(first_aid is not None and (first_step is None or first_aid < first_step))
        if fetch is not None:
            out["fetched_ridge_before_walls"] = int(walls is None or fetch["seq"] < walls)
            out["ms_to_ridge_fetch"] = float(fetch["t"]) - float(enter3["t"])
        elif walls is not None:
            out["fetched_ridge_before_walls"] = 0
        break  # station 3 is played once; a reload starts a new session
    return out


def workshop_row(events: list[dict[str, Any]]) -> dict[str, Any]:
    by_session: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for e in events:
        by_session[e["sessionId"]].append(e)
    sessions = sorted(
        (Session.build(sid, evs) for sid, evs in by_session.items()),
        key=lambda s: (s.events[0]["wall"], s.session_id),
    )
    all_events = [e for s in sessions for e in s.events]
    first = sessions[0].events[0]
    starts = [e for e in all_events if e["type"] == "session_start"]
    row: dict[str, Any] = {
        "study_id": first["studyId"],
        "participant_id": first["participantId"],
        "mode": "|".join(sorted({e["mode"] for e in all_events})),
        "n_sessions": len(sessions),
        "first_wall": first["wall"],
        "app_version": starts[0]["payload"]["appVersion"] if starts else None,
        "seed": starts[0]["payload"]["seed"] if starts else None,
    }

    # Station residue from the last leave snapshot of each station (PRD section 8.3)
    leave: dict[int, dict[str, Any]] = {}
    tested: dict[int, tuple[Session, float]] = {}
    left: dict[int, tuple[Session, float]] = {}
    entered: set[int] = set()
    end_snapshot = False
    festival = False
    for s in sessions:
        for e in s.events:
            p = e["payload"]
            if e["type"] == "snapshot" and p["trigger"] == "leave":
                leave[p["stationId"]] = p
            elif e["type"] == "snapshot" and p["trigger"] == "end":
                end_snapshot = True
            elif e["type"] == "festival_start":
                festival = True
            elif e["type"] == "station_enter":
                entered.add(p["stationId"])
            elif e["type"] == "test_pressed":
                tested[p["stationId"]] = (s, float(e["t"]))
            elif e["type"] == "station_leave":
                left[p["stationId"]] = (s, float(e["t"]))
    for st in WORKSHOP_STATIONS:
        snap = leave.get(st)
        k = f"_s{st}"
        if snap is None:
            for col in WORKSHOP_STATION_VARS:
                row[col + k] = nan()
            continue
        req = snap["toolsRequired"]
        row["tool_return_rate" + k] = snap["requiredToolsStored"] / req
        row["home_hook_rate" + k] = snap["requiredToolsOnHomeHook"] / req
        row["extra_tools_out" + k] = snap["extraToolsOut"]
        row["tins_closed_rate" + k] = (2 - snap["tinsOpen"]) / 2
        row["scrap_clearance" + k] = 1 - snap["scrapsRemaining"] / snap["scrapsSpawned"] if snap["scrapsSpawned"] > 0 else nan()
        row["clutter_items" + k] = snap["clutterItems"]
        row["ms_after_test" + k] = snap["msSinceTestPressed"] if snap["msSinceTestPressed"] is not None else nan()
        if st in tested and st in left and tested[st][0] is left[st][0]:
            sess, t0 = tested[st]
            row["active_ms_after_test" + k] = sess.active_ms_between(t0, left[st][1])
        else:
            row["active_ms_after_test" + k] = nan()
    for col in WORKSHOP_STATION_VARS:
        row[col + "_mean"] = mean(row[f"{col}_s{st}"] for st in WORKSHOP_STATIONS)
    row["n_stations_left"] = len(leave)
    row["festival_reached"] = int(festival)
    row.update(workshop_commitments(sessions))
    row.update(workshop_sanding(sessions))
    row.update(workshop_trainset(sessions))
    row.update(workshop_planning(sessions))
    row.update(workshop_process(sessions))

    total_ms = sum(s.total_ms() for s in sessions)
    active_ms = sum(s.active_ms() for s in sessions)
    row["total_ms"] = total_ms
    row["active_ms"] = active_ms
    row["n_idle_periods"] = sum(1 for e in all_events if e["type"] == "idle_start")
    pointers = sorted({e["payload"]["pointerType"] for e in all_events if e["type"] == "device_info"})
    row["device_pointer_type"] = "|".join(pointers) if pointers else None
    row.update(covariates(sessions))

    flags: list[str] = []
    if total_ms < WORKSHOP_SHORT_SESSION_MS:
        flags.append(FLAG_SHORT)
    if total_ms > 0 and (total_ms - active_ms) / total_ms > MAX_IDLE_SHARE:
        flags.append(FLAG_IDLE)
    if any(s.last_end is None for s in sessions):
        flags.append(FLAG_NO_END)
    if not all(s.seq_ok() for s in sessions):
        flags.append(FLAG_SEQ_GAP)
    if len(sessions) > 1:
        flags.append(FLAG_MULTI)
    if any(st not in leave for st in entered) or (festival and not end_snapshot):
        flags.append(FLAG_MISSING_SNAPSHOTS)
    if low_fps(row):
        flags.append(FLAG_LOW_FPS)
    row["quality_flags"] = ";".join(flags)
    return row


# --------------------------------------------------------------------------------------------
# Lantern Night (festival PRD section 13, docs/lantern-night-redesign.md section 9): one session.
# Candidate variables only: never combined into one score. Phase A (Extraversion), phases B and C
# (Agreeableness).

VILLAGER_IDS = frozenset({"aki", "bea", "cal", "dina", "emil", "fen", "gio", "hal"})
QUIET_DOCK_IDS = frozenset({"lily_pond", "willow_bend"})
# Zero replacement for the log-ratios of time per configuration (TO VERIFY, OPEN_QUESTIONS F3)
FESTIVAL_LOGRATIO_ZERO_MS = 1_000.0
# A moment that falls mid-step waits at most 20 s for a pause, then shows (MAX_DEFER_MS in
# apps/festival/src/making/moments.ts). Waiting longer means another dialog held it; the
# tolerance absorbs timer jitter on the forced show.
FESTIVAL_MAX_DEFER_MS = 20_000
FESTIVAL_DEFER_TOLERANCE_MS = 1_000
FESTIVAL_SHORT_SESSION_MS = 60_000
# Lantern Night quality thresholds (spec section 9): phase A at least 7.5 of 9 min active, at
# least 6 of the 7 scheduled moments (3 invitations, 3 decisions, the float test), phase C at
# least 4 of 5 min active.
FESTIVAL_MIN_MAKING_MS = 450_000
FESTIVAL_MIN_MOMENTS = 6
FESTIVAL_MIN_DELIVERY_MS = 240_000
FESTIVAL_MOMENT_OFFERS = ("invitation_offer", "group_decision_offer", "float_test_offer")


def festival_config_times(s: Session) -> dict[str, float]:
    """(start t, start configuration) segments of each attraction run, split where the player moved
    to the free spot. Returns active ms per configuration (solo / companion / group) and quiet."""
    out = {"solo": 0.0, "companion": 0.0, "group": 0.0, "quiet": 0.0}
    switches = [float(e["t"]) for e in s.events if e["type"] == "activity_spot_choose" and e["payload"]["midActivity"]]
    for e in s.events:
        p = e["payload"]
        if e["type"] == "quiet_complete" or (e["type"] == "activity_leave" and p["sceneId"] in QUIET_DOCK_IDS):
            out["quiet"] += float(p["activeMs"])
            continue
        if e["type"] not in ("activity_complete", "activity_leave"):
            continue
        t1 = float(e["t"])
        t0 = t1 - float(p["durationMs"])
        cut = next((t for t in switches if t0 < t <= t1), None) if p["switched"] else None
        if cut is None:
            out[p["configuration"]] += s.active_ms_between(t0, t1)
        else:
            out[p["configuration"]] += s.active_ms_between(t0, cut)
            out["solo"] += s.active_ms_between(cut, t1)
    return out


def festival_led_sources(events: list[dict[str, Any]]) -> set[int]:
    """Indexes (in `events`) of the `lantern_piece` events whose activity the player did not choose:
    the run started at the destination of a group decision the player followed (Lantern Night spec
    §9: player-chosen sources exclude where the group led). Invitations bring company, not a
    destination, so they do not lead."""
    destination: dict[int, str] = {}
    led_next: set[str] = set()  # destinations followed, until the next run starts there
    current_led = False
    out: set[int] = set()
    for i, e in enumerate(events):
        p = e["payload"]
        if e["type"] == "group_decision_response":
            destination[p["decisionId"]] = p["destination"]
        elif e["type"] == "group_follow" and p["followed"] and p["decisionId"] in destination:
            led_next.add(destination[p["decisionId"]])
        elif e["type"] == "activity_spot_choose" and not p["midActivity"]:
            current_led = p["activityId"] in led_next
            led_next.discard(p["activityId"])
        elif e["type"] == "dock_arrive" and p["dockId"] in QUIET_DOCK_IDS:
            current_led = False
        elif e["type"] == "lantern_piece":
            if p["sourceType"] == "attraction" and current_led:
                out.add(i)
    return out


def festival_making(sessions: list[Session]) -> dict[str, Any]:
    """Phase A candidate variables (Extraversion; festival PRD section 13 with Lantern Night spec
    section 9). Rates whose opportunity never came are empty. Pieces and visits are covariates
    (pace and goal focus), not Extraversion indicators."""
    evs = [e for s in sessions for e in s.events]

    def of(t: str) -> list[dict[str, Any]]:
        return [e["payload"] for e in evs if e["type"] == t]

    row: dict[str, Any] = {}
    starts = [p for p in of("activity_spot_choose") if not p["midActivity"]]
    n = len(starts)
    row["activity_starts"] = n
    row["company_seeking"] = sum(p["configuration"] != "solo" for p in starts) / n if n else nan()
    row["group_preference"] = sum(p["configuration"] == "group" for p in starts) / n if n else nan()
    row["starts_with_companions"] = sum(any(o in VILLAGER_IDS for o in p["occupantsIds"]) for p in starts)
    row["n_moves_to_free_spot"] = sum(1 for p in of("activity_spot_choose") if p["midActivity"])
    row["activities_completed"] = len(of("activity_complete"))
    row["quiet_completed"] = len(of("quiet_complete"))

    opps = {p["opportunityId"] for p in of("opportunity_encountered") if p["kind"] == "contact_initiation"}
    row["n_contact_opportunities"] = len(opps)
    row["n_contacts_initiated"] = len(of("contact_initiate"))
    row["contact_initiation"] = row["n_contacts_initiated"] / len(opps) if opps else nan()

    inv = of("invitation_response")
    row["n_invitations"] = len(inv)
    row["invitation_acceptance"] = sum(p["accepted"] for p in inv) / len(inv) if inv else nan()
    row["invitation_latency_ms"] = mean(float(p["latencyMs"]) for p in inv)

    dec = of("group_decision_response")
    row["n_group_decisions"] = len(dec)
    row["speaking_up"] = sum(p["choice"] != "none" for p in dec) / len(dec) if dec else nan()
    fol = of("group_follow")
    row["group_follow_rate"] = sum(p["followed"] for p in fol) / len(fol) if fol else nan()

    # the float test (replaces v1's gathering) and the parade finale
    ft = of("float_test_response")
    row["float_test_group"] = int(ft[0]["choice"] == "group") if ft else nan()
    row["float_test_latency_ms"] = float(ft[0]["latencyMs"]) if ft else nan()
    row["float_test_button_order"] = ft[0]["buttonOrder"] if ft else None
    fin = of("finale_position")
    # "crowd": the v1 sunset finale's answer (two-day logs)
    row["finale_flotilla"] = int(fin[0]["position"] in ("flotilla", "crowd")) if fin else nan()
    row["finale_latency_ms"] = float(fin[0]["latencyMs"]) if fin else nan()
    row["finale_button_order"] = fin[0].get("buttonOrder") if fin else None

    # lantern pieces: the quiet share among sources the player chose (reverse-keyed Gregariousness candidate)
    led = festival_led_sources(evs)
    new_pieces = [(i, e["payload"]) for i, e in enumerate(evs) if e["type"] == "lantern_piece" and e["payload"]["isNew"]]
    chosen = [p for i, p in new_pieces if i not in led]
    row["pieces_made"] = len(new_pieces)
    row["pieces_from_group_destination"] = len(new_pieces) - len(chosen)
    row["quiet_source_share"] = sum(p["sourceType"] == "quiet" for p in chosen) / len(chosen) if chosen else nan()
    complete = of("lantern_complete")
    row["lantern_auto_completed"] = int(complete[0]["autoCompleted"]) if complete else nan()
    row["stalls_visited"] = len({p["activityId"] for p in starts})
    offers = {p["decisionId"]: p for p in of("group_decision_offer")}
    for k in (1, 2, 3):
        row[f"decision{k}_both_useful"] = int(offers[k]["bothUseful"]) if k in offers and "bothUseful" in offers[k] else nan()

    samples = of("position_sample")
    row["time_near_others"] = sum(p["villagersWithinR"] >= 1 for p in samples) / len(samples) if samples else nan()

    t = {"solo": 0.0, "companion": 0.0, "group": 0.0, "quiet": 0.0}
    for s in sessions:
        for k, v in festival_config_times(s).items():
            t[k] += v
    social = t["companion"] + t["group"]
    total = social + t["solo"] + t["quiet"]
    row["active_ms_social"] = social
    row["active_ms_solo"] = t["solo"]
    row["active_ms_quiet"] = t["quiet"]
    for k, v in (("social", social), ("solo", t["solo"]), ("quiet", t["quiet"])):
        row[f"time_share_{k}"] = v / total if total > 0 else nan()
    z = FESTIVAL_LOGRATIO_ZERO_MS
    row["alr_social_solo"] = math.log((social + z) / (t["solo"] + z)) if total > 0 else nan()
    row["alr_quiet_solo"] = math.log((t["quiet"] + z) / (t["solo"] + z)) if total > 0 else nan()

    # covariates
    inv_offers = of("invitation_offer")
    row["button_order"] = inv_offers[0]["buttonOrder"] if inv_offers else None
    moment_offers = [p for t_ in FESTIVAL_MOMENT_OFFERS for p in of(t_)]
    row["moments_encountered"] = len(moment_offers)
    deferred = [float(p["deferredMs"]) for p in moment_offers]
    row["moment_deferred_ms_mean"] = mean(deferred)
    row["moment_deferred_ms_max"] = max(deferred) if deferred else nan()
    cust = of("boat_customize")
    row["customize_ms"] = float(cust[0]["ms"]) if cust else nan()
    spot = [p["spotOrder"] for t_ in ("phase_start", "day_start") for p in of(t_) if p.get("spotOrder")]
    row["spot_order"] = ",".join(spot[0]) if spot else None
    return row


# SVO Slider Measure (Murphy et al., 2011): angle cut-offs in degrees (TO VERIFY against the paper)
SVO_CUTOFFS = ((57.15, "altruistic"), (22.45, "prosocial"), (-12.04, "individualistic"))


def svo_category(angle: float) -> str | None:
    if math.isnan(angle):
        return None
    for cut, name in SVO_CUTOFFS:
        if angle > cut:
            return name
    return "competitive"


def festival_evening(sessions: list[Session]) -> dict[str, Any]:
    """Phases B and C (Agreeableness; festival PRD section 13, unchanged by Lantern Night): the SVO
    angle from the six primary items, the paid item, the deliveries and the bonus summary. The
    per-choice rows for a choice model are in `festival_delivery_choices`."""
    evs = [e for s in sessions for e in s.events]

    def of(t: str) -> list[dict[str, Any]]:
        return [e["payload"] for e in evs if e["type"] == t]

    row: dict[str, Any] = {}
    answers: dict[int, dict[str, Any]] = {}
    for p in of("svo_item_answer"):
        answers.setdefault(p["item"], p)  # one answer per item (a reload starts again: keep the first)
    row["svo_n_items"] = len(answers)
    if len(answers) == 6:
        ms = mean(float(p["self"]) for p in answers.values())
        mo = mean(float(p["other"]) for p in answers.values())
        row["svo_mean_self"] = ms
        row["svo_mean_other"] = mo
        row["svo_angle"] = math.degrees(math.atan2(mo - 50.0, ms - 50.0))
    else:
        row["svo_mean_self"] = row["svo_mean_other"] = row["svo_angle"] = nan()
    row["svo_category"] = svo_category(row["svo_angle"])
    for k in range(1, 7):
        row[f"svo_item{k}_option"] = answers[k]["itemOptionIndex"] if k in answers else nan()
    row["svo_latency_ms_mean"] = mean(float(p["latencyMs"]) for p in answers.values())
    row["svo_changes"] = sum(int(p["changes"]) for p in answers.values()) if answers else nan()
    shown = sorted(of("svo_item_shown"), key=lambda p: p["order"])
    row["svo_order"] = ",".join(str(p["item"]) for p in shown[:6]) if shown else None
    row["svo_reversed"] = ",".join(str(p["item"]) for p in shown[:6] if p["direction"] == "reversed") if shown else None
    paid = of("svo_paid_item")
    row["svo_paid_item"] = paid[0]["item"] if paid else nan()
    row["svo_paid_self"] = paid[0]["self"] if paid else nan()
    row["svo_paid_other"] = paid[0]["other"] if paid else nan()
    done = of("delivery_complete")
    row["deliveries_n"] = len(done)
    n_other = sum(1 for p in done if p["beneficiary"] == "other")
    row["delivery_other_share"] = n_other / len(done) if done else nan()
    row["delivery_self_tokens"] = sum(int(p["tokens"]) for p in done if p["beneficiary"] == "self")
    row["delivery_other_tokens"] = sum(int(p["tokens"]) for p in done if p["beneficiary"] == "other")
    row["deliveries_auto"] = sum(1 for p in done if p["auto"])
    lit = of("canal_lit")
    row["canal_lit_n"] = len(lit)
    row["docks_lit_n"] = len({p["dockId"] for p in lit})
    choices = of("delivery_choice")
    row["delivery_choices_n"] = len(choices)
    row["delivery_rests_n"] = sum(1 for p in choices if p["choice"] == "rest")
    row["delivery_latency_ms_mean"] = mean(float(p["latencyMs"]) for p in choices)
    trips = [float(p["tripMs"]) for p in done if not p["auto"]]
    row["delivery_trip_ms_mean"] = mean(trips)
    bonus = of("bonus_summary")
    row["bonus_self_tokens"] = bonus[-1]["selfTokens"] if bonus else nan()
    row["bonus_other_tokens"] = bonus[-1]["otherTokens"] if bonus else nan()
    return row


DELIVERY_CHOICE_COLUMNS = (
    ["study_id", "participant_id", "session_id", "choice_index", "menu_id", "choice", "chosen_position", "latency_ms"]
    + ["chosen_beneficiary", "chosen_distance", "chosen_tokens"]
    + [f"{d}_{k}" for d in ("near", "canal", "far") for k in ("beneficiary", "tokens", "position")]
)


def festival_delivery_choices(events: list[dict[str, Any]]) -> pd.DataFrame:
    """One row per delivery menu choice (PRD section 13, the inputs of a multilevel choice model):
    the chosen option and every crate on the menu as shown (beneficiary, tokens, position by
    distance). A rest has no chosen crate."""
    rows: list[dict[str, Any]] = []
    by_session: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for e in events:
        by_session[e["sessionId"]].append(e)
    for sid, evs in sorted(by_session.items(), key=lambda kv: (kv[1][0]["wall"], kv[0])):
        shown: dict[int, list[dict[str, Any]]] = {}
        k = 0
        for e in sorted(evs, key=lambda e: e["seq"]):
            if e["type"] == "delivery_menu_shown":
                shown[e["payload"]["menuId"]] = e["payload"]["crates"]
            elif e["type"] == "delivery_choice":
                p = e["payload"]
                crates = shown.get(p["menuId"], [])
                k += 1
                r: dict[str, Any] = {
                    "study_id": e["studyId"],
                    "participant_id": e["participantId"],
                    "session_id": sid,
                    "choice_index": k,
                    "menu_id": p["menuId"],
                    "choice": p["choice"],
                    "chosen_position": p["position"],
                    "latency_ms": p["latencyMs"],
                }
                chosen = next((c for c in crates if c["crateId"] == p["choice"]), None)
                r["chosen_beneficiary"] = chosen["beneficiary"] if chosen else None
                r["chosen_distance"] = chosen["distance"] if chosen else None
                r["chosen_tokens"] = chosen["tokens"] if chosen else nan()
                for pos, c in enumerate(crates):
                    r[f"{c['distance']}_beneficiary"] = c["beneficiary"]
                    r[f"{c['distance']}_tokens"] = c["tokens"]
                    r[f"{c['distance']}_position"] = pos
                rows.append(r)
    return pd.DataFrame(rows, columns=DELIVERY_CHOICE_COLUMNS)


def festival_phase_active_ms(sessions: list[Session], phase: str) -> float:
    """Active ms in a phase (summed over sessions), in the participant's own time: scaled back by
    the session's timeScale (development speeds) so the quality thresholds stay meaningful."""
    total = 0.0
    for s in sessions:
        start = next((e for e in s.events if e["type"] == "session_start"), None)
        scale = float(start["payload"].get("config", {}).get("timeScale", 1)) if start else 1.0
        total += sum(s.active_ms_between(t0, t1) for t0, t1 in s.phase_spans(phase)) * scale
    return total


def festival_row(events: list[dict[str, Any]]) -> dict[str, Any]:
    """One row per participant: Lantern Night is one session (spec section 9). Two-day logs from
    before the redesign are read the same way, both days together."""
    by_session: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for e in events:
        by_session[e["sessionId"]].append(e)
    sessions = sorted(
        (Session.build(sid, evs) for sid, evs in by_session.items()),
        key=lambda s: (s.events[0]["wall"], s.session_id),
    )
    first = sessions[0].events[0]
    starts = [e for s in sessions for e in s.events if e["type"] == "session_start"]
    row: dict[str, Any] = {
        "study_id": first["studyId"],
        "participant_id": first["participantId"],
        "n_sessions": len(sessions),
        "first_wall": first["wall"],
        "app_version": starts[0]["payload"]["appVersion"] if starts else None,
        "seed": starts[0]["payload"]["seed"] if starts else None,
    }
    row.update(festival_making(sessions))
    row.update(festival_evening(sessions))
    row["total_ms"] = sum(s.total_ms() for s in sessions)
    row["active_ms"] = sum(s.active_ms() for s in sessions)
    row["making_active_ms"] = festival_phase_active_ms(sessions, "making")
    row["delivery_active_ms"] = festival_phase_active_ms(sessions, "delivery")
    row.update(covariates(sessions))
    all_events = [e for s in sessions for e in s.events]
    row["n_idle_periods"] = sum(1 for e in all_events if e["type"] == "idle_start")
    pointers = sorted({e["payload"]["pointerType"] for e in all_events if e["type"] == "device_info"})
    row["device_pointer_type"] = "|".join(pointers) if pointers else None

    flags: list[str] = []
    total_ms = row["total_ms"]
    active_ms = row["active_ms"]
    if any(s.total_ms() < FESTIVAL_SHORT_SESSION_MS for s in sessions):
        flags.append(FLAG_SHORT)
    if total_ms > 0 and (total_ms - active_ms) / total_ms > MAX_IDLE_SHARE:
        flags.append(FLAG_IDLE)
    if any(s.last_end is None for s in sessions):
        flags.append(FLAG_NO_END)
    if not all(s.seq_ok() for s in sessions):
        flags.append(FLAG_SEQ_GAP)
    if len(sessions) > 1:
        flags.append(FLAG_MULTI)
    if row["making_active_ms"] < FESTIVAL_MIN_MAKING_MS:
        flags.append(FLAG_MAKING_SHORT)
    if row["moments_encountered"] < FESTIVAL_MIN_MOMENTS:
        flags.append(FLAG_MOMENTS_MISSING)
    if row["delivery_active_ms"] < FESTIVAL_MIN_DELIVERY_MS:
        flags.append(FLAG_DELIVERY_SHORT)
    if row["svo_n_items"] < 6:
        flags.append(FLAG_SVO_INCOMPLETE)
    if any(float(e["payload"]["config"].get("timeScale", 1)) != 1 for e in starts):
        flags.append(FLAG_TIME_SCALED)
    if any(
        e["type"].endswith("_offer") and float(e["payload"].get("deferredMs", 0)) > FESTIVAL_MAX_DEFER_MS + FESTIVAL_DEFER_TOLERANCE_MS
        for e in all_events
    ):
        flags.append(FLAG_MOMENT_LATE)
    if low_fps(row):
        flags.append(FLAG_LOW_FPS)
    row["quality_flags"] = ";".join(flags)
    return row

# --------------------------------------------------------------------------------------------
# Wind Traveller (wind traveller PRD sections 8 and 14). Candidate variables only: no combined
# score. One row per participant x weather event (--events), and per-participant summaries for
# quick inspection; the models (events nested in participants, SU vs NU within person) are run in
# R or Python on the per-event rows (analysis/README.md).

KITE_TYPES_ORDER = ("NU", "SU", "BI")
KITE_WINDOWS = ("baseline", "cue", "interruption", "recovery")
# PRD section 6.1 counts 12 events: 10 windows, 2 of them (SU into an interruption) holding an
# announced interruption that counts as an event of its own.
KITE_PRD_EVENTS = 12
KITE_MIN_EVENTS = 10
KITE_MAX_IDLE_SHARE = 0.3
KITE_SHORT_SESSION_MS = 60_000
# A pointer step shorter than this (share of the picture) counts as standing still (hesitation).
CURSOR_STILL = 0.002
CURSOR_FEATURES = ("dist", "speed", "eff", "hes")

FLAG_EVENTS_INCOMPLETE = "events_incomplete"  # kite: fewer than 10 of the 12 PRD events completed
FLAG_CURSOR_DECLINED = "cursor_declined"  # kite: the optional cursor box was not ticked (cursor columns empty)
FLAG_CHECKIN_SKIPPED = "checkin_skipped"  # kite version B: at least one check-in skipped
FLAG_STOPPED = "stopped"  # kite: Stop in the pause menu (a normal end; never a personality signal on its own)

KITE_EVENT_COLUMNS = (
    "study_id",
    "participant_id",
    "session_id",
    "version",
    "sequence",
    "event_id",
    "position",
    "landscape",
    "landscape_position",
    "type",
    "outcome",
    "interruption",
    "announced",
    "delay_ms",
    "completed",
    "target",
    "target_photographed",
    *(f"{w}_ms" for w in KITE_WINDOWS),
    *(f"checks_{w}" for w in KITE_WINDOWS),
    *(f"card_open_ms_{w}" for w in KITE_WINDOWS),
    "targets_baseline",
    "targets_cue",
    "targets_recovery",
    "target_rate_baseline",
    "target_rate_cue",
    "target_rate_recovery",
    "pace_change",
    "flight_rate_change",
    "viewpoint_moves_baseline",
    "viewpoint_moves_recovery",
    "cue_longest_no_target_ms",
    "int_inputs",
    "int_input_rate",
    "int_switches",
    "recovery_latency_ms",
    "protective_snap",
    "protective_snap_latency_ms",
    "after_cue_snap",
    "after_cue_snap_latency_ms",
    "album_opens_recovery",
    "target_retakes_recovery",
    "int_snap_attempts",
    "int_covered_snaps",
    *(f"cursor_{x}_{w}" for w in ("baseline", "recovery") for x in ("moves", *CURSOR_FEATURES)),
    "worry",
    "irritation",
    "checkin_skipped",
    "checkin_latency_ms",
)


def overlap(a0: float, a1: float, b0: float, b1: float) -> tuple[float, float] | None:
    lo, hi = max(a0, b0), min(a1, b1)
    return (lo, hi) if hi > lo else None


@dataclass
class KiteSession:
    """One kite session with the spans the landscape clock does not count (paused)."""

    s: Session
    paused: list[tuple[float, float]]

    @classmethod
    def build(cls, s: Session) -> "KiteSession":
        paused: list[tuple[float, float]] = []
        opened: float | None = None
        shown: float | None = None
        for e in s.events:
            t = float(e["t"])
            if e["type"] == "pause_open" and opened is None:
                opened = t
            elif e["type"] == "pause_close" and opened is not None:
                paused.append((opened, t))
                opened = None
            elif e["type"] == "checkin_shown" and shown is None:
                shown = t
            elif e["type"] == "checkin_response" and shown is not None:
                paused.append((shown, t))
                shown = None
        for since in (opened, shown):
            if since is not None and s.end_t > since:
                paused.append((since, s.end_t))
        return cls(s, paused)

    def clock_ms(self, t0: float, t1: float) -> float:
        """Active ms between t0 and t1 that the landscape clock counted (not idle, not paused)."""
        if t1 <= t0:
            return 0.0
        total = self.s.active_ms_between(t0, t1)
        # pause spans can overlap each other (the pause menu during a check-in): merge them first
        spans = sorted(o for p in self.paused if (o := overlap(t0, t1, *p)))
        merged: list[list[float]] = []
        for a, b in spans:
            if merged and a <= merged[-1][1]:
                merged[-1][1] = max(merged[-1][1], b)
            else:
                merged.append([a, b])
        return max(0.0, total - sum(self.s.active_ms_between(a, b) for a, b in merged))

    def is_paused_in(self, t0: float, t1: float) -> bool:
        return any(overlap(t0, t1, *p) for p in self.paused)


def cursor_samples(s: Session) -> list[tuple[float, float, float]]:
    """Decoded cursor samples (t, x, y), x and y as shares of the picture."""
    out: list[tuple[float, float, float]] = []
    for e in s.events:
        if e["type"] != "cursor_batch":
            continue
        p = e["payload"]
        t, x, y = float(p["t0"]), 0, 0
        for k, (dt, dx, dy) in enumerate(zip(p["dt"], p["x"], p["y"])):
            t += dt
            x, y = (dx, dy) if k == 0 else (x + dx, y + dy)
            out.append((t, x / 10_000, y / 10_000))
    out.sort()
    return out


def cursor_movement(samples: list[tuple[float, float, float]], t0: float, t1: float) -> dict[str, float] | None:
    """Features of one target-choice movement (glide end -> click): path length, speed (picture
    widths per s), path efficiency (straight / path) and hesitation (share of time standing still).
    None when fewer than two samples fall in it (pointer outside the picture, or keyboard play)."""
    pts = [p for p in samples if t0 <= p[0] <= t1]
    if len(pts) < 2:
        return None
    dist = 0.0
    still = 0.0
    for (ta, xa, ya), (tb, xb, yb) in zip(pts, pts[1:]):
        step = math.hypot(xb - xa, yb - ya)
        dist += step
        if step < CURSOR_STILL:
            still += tb - ta
    span = pts[-1][0] - pts[0][0]
    straight = math.hypot(pts[-1][1] - pts[0][1], pts[-1][2] - pts[0][2])
    return {
        "dist": dist,
        "speed": dist / (span / 1000) if span > 0 else nan(),
        "eff": straight / dist if dist > 0 else nan(),
        "hes": still / span if span > 0 else nan(),
    }


def kite_event_rows(ks: KiteSession, consent: bool | None) -> list[dict[str, Any]]:
    s = ks.s
    events = s.events
    start = next((e for e in events if e["type"] == "session_start"), None)
    first = events[0]
    meta: dict[str, dict[str, Any]] = {}
    for e in events:
        p = e["payload"]
        if e["type"] == "opportunity_encountered" and p["kind"] == "weather_event":
            eid = p["opportunityId"].split(":", 1)[1]
            meta[eid] = {"type": p["context"]["type"], "landscape": p["context"]["landscape"], "t": float(e["t"])}
    windows: dict[tuple[str, str], list[float | None]] = {}
    for e in events:
        if e["type"] == "window_mark":
            p = e["payload"]
            w = windows.setdefault((p["eventId"], p["window"]), [None, None])
            w[0 if p["edge"] == "start" else 1] = float(e["t"])
    by_type: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for e in events:
        by_type[e["type"]].append(e)
    targets = [float(e["t"]) for e in by_type["kite_target"]]
    glide_end = [(float(e["t"]), float(e["t"]) + float(e["payload"]["glideMs"])) for e in by_type["kite_target"]]
    opens = [float(e["t"]) for e in by_type["weather_card_open"]]
    card_spans: list[tuple[float, float]] = []
    open_at: float | None = None
    for e in events:
        if e["type"] == "weather_card_open":
            open_at = float(e["t"])
        elif e["type"] == "weather_card_close" and open_at is not None:
            card_spans.append((open_at, float(e["t"])))
            open_at = None
    if open_at is not None:
        card_spans.append((open_at, s.end_t))
    leaves = sorted(float(e["t"]) for e in by_type["landscape_leave"])
    samples = cursor_samples(s) if consent else []
    checkins = {e["payload"]["at"]: e["payload"] for e in by_type["checkin_response"]}
    resolve = {e["payload"]["eventId"]: e["payload"]["outcome"] for e in by_type["event_resolve"]}
    int_start = {e["payload"]["eventId"]: e["payload"] for e in by_type["interruption_start"]}
    cue = {e["payload"]["eventId"]: e["payload"] for e in by_type["event_cue"]}
    snaps = [(float(e["t"]), e["payload"]) for e in by_type["photo_snap"]]
    taken = [(t, p) for t, p in snaps if p["subjectType"] != "none"]
    snap_ts = [t for t, _ in snaps]
    album_opens = [float(e["t"]) for e in by_type["album_open"]]
    inputs: Counter[str] = Counter()
    for e in by_type["interruption_input"]:
        inputs[e["payload"]["eventId"]] += int(e["payload"]["count"])

    def span(eid: str, w: str) -> tuple[float, float] | None:
        a, b = windows.get((eid, w), [None, None])
        return (a, b) if a is not None and b is not None else None

    def count(ts: list[float], sp: tuple[float, float] | None) -> float:
        return nan() if sp is None else float(sum(1 for t in ts if sp[0] <= t < sp[1]))

    rows: list[dict[str, Any]] = []
    order = sorted(meta.items(), key=lambda kv: kv[1]["t"])
    per_landscape: Counter[str] = Counter()
    for pos, (eid, m) in enumerate(order, start=1):
        per_landscape[m["landscape"]] += 1
        has_int = eid in int_start
        outcome = resolve.get(eid, "interruption" if m["type"] == "BI" and has_int else None)
        delay = cue[eid]["delayMs"] if eid in cue else int_start[eid]["delayMs"] if eid in int_start else nan()
        r: dict[str, Any] = {
            "study_id": first["studyId"],
            "participant_id": first["participantId"],
            "session_id": s.session_id,
            "version": start["payload"].get("version") if start else None,
            "sequence": start["payload"].get("sequence") if start else None,
            "event_id": eid,
            "position": pos,
            "landscape": m["landscape"],
            "landscape_position": per_landscape[m["landscape"]],
            "type": m["type"],
            "outcome": outcome,
            "interruption": int(has_int),
            "announced": int(bool(int_start[eid]["announced"])) if has_int else nan(),
            "delay_ms": delay,
            "completed": int(span(eid, "recovery") is not None),
        }
        # the event's target wonder (photo journey spec §5.1): from the cue, or from a BI's interruption
        about = cue.get(eid) or int_start.get(eid) or {}
        target = about.get("target")
        r["target"] = target
        r["target_photographed"] = int(bool(about["targetPhotographed"])) if "targetPhotographed" in about else nan()
        sp = {w: span(eid, w) for w in KITE_WINDOWS}
        for w in KITE_WINDOWS:
            r[f"{w}_ms"] = ks.clock_ms(*sp[w]) if sp[w] else nan()
            r[f"checks_{w}"] = count(opens, sp[w])
            r[f"card_open_ms_{w}"] = (
                sum(ks.clock_ms(*o) for c in card_spans if (o := overlap(*sp[w], *c))) if sp[w] else nan()
            )
        for w in ("baseline", "cue", "recovery"):
            r[f"targets_{w}"] = count(targets, sp[w])
        for w in ("baseline", "cue", "recovery"):
            minutes = r[f"{w}_ms"] / 60_000
            r[f"target_rate_{w}"] = r[f"targets_{w}"] / minutes if sp[w] and minutes > 0 else nan()
        for w in ("baseline", "recovery"):
            r[f"viewpoint_moves_{w}"] = count([float(e["t"]) for e in by_type["viewpoint_move"]], sp[w])
        r["pace_change"] = r["target_rate_recovery"] - r["target_rate_baseline"]
        # Flight interruption, rate form: the cue window's kite-target rate minus the player's own
        # baseline rate for the same event (targets per minute of landscape time). A difference,
        # not a ratio, so a baseline without targets does not divide by zero. NaN without a cue.
        r["flight_rate_change"] = r["target_rate_cue"] - r["target_rate_baseline"]
        if sp["cue"]:
            a, b = sp["cue"]
            cuts = [a, *(t for t in targets if a <= t < b), b]
            r["cue_longest_no_target_ms"] = max(ks.clock_ms(x, y) for x, y in zip(cuts, cuts[1:]))
        else:
            r["cue_longest_no_target_ms"] = nan()
        if sp["interruption"]:
            a, b = sp["interruption"]
            r["int_inputs"] = float(inputs[eid])
            secs = r["interruption_ms"] / 1000
            r["int_input_rate"] = inputs[eid] / secs if secs > 0 else nan()
            away = [float(e["t"]) for e in by_type["viewpoint_move"] + by_type["weather_card_open"]]
            away += [float(e["t"]) for e in by_type["journal_view"] if e["payload"].get("where") == "trip"]
            away += album_opens
            r["int_switches"] = count(away, sp["interruption"])
            leave = next((t for t in leaves if t >= b), s.end_t)
            nxt = next((t for t in targets if b <= t <= leave), None)
            r["recovery_latency_ms"] = ks.clock_ms(b, nxt) if nxt is not None else nan()
        else:
            r["int_inputs"] = r["int_input_rate"] = r["int_switches"] = r["recovery_latency_ms"] = nan()
        # Protective snapping (spec §7): for an NU or SU event whose target was not yet in the album
        # when the cue began, whether the player photographed it during the cue window (and how long
        # into it, landscape clock). NaN when the target was already in the album, or without a cue.
        r["protective_snap"] = r["protective_snap_latency_ms"] = nan()
        if sp["cue"] and target and r["target_photographed"] == 0:
            a, b = sp["cue"]
            hit = next((t for t, p in taken if p["subjectId"] == target and a <= t < b), None)
            r["protective_snap"] = float(hit is not None)
            r["protective_snap_latency_ms"] = ks.clock_ms(a, hit) if hit is not None else nan()
        # Exploratory (decided at the playtest; not the confirmatory measure, which counts the cue window
        # only): for a target still missing when the cue window ended, whether it was photographed
        # after the cue, before the event's recovery window ended; latency from the cue's end.
        r["after_cue_snap"] = r["after_cue_snap_latency_ms"] = nan()
        if r["protective_snap"] == 0 and sp["recovery"]:
            b, end = sp["cue"][1], sp["recovery"][1]
            hit = next((t for t, p in taken if p["subjectId"] == target and b <= t < end), None)
            r["after_cue_snap"] = float(hit is not None)
            r["after_cue_snap_latency_ms"] = ks.clock_ms(b, hit) if hit is not None else nan()
        # Re-checking (spec §7): album opens, and retakes of the target, in the recovery window
        r["album_opens_recovery"] = count(album_opens, sp["recovery"])
        r["target_retakes_recovery"] = count(
            [t for t, p in taken if p["subjectId"] == target and p["isRetake"]], sp["recovery"]
        )
        # Snap attempts during an interruption (spec §7): every press, and those on the misted target
        r["int_snap_attempts"] = count(snap_ts, sp["interruption"])
        r["int_covered_snaps"] = count([t for t, p in snaps if p.get("covered")], sp["interruption"])
        # cursor dynamics in matched windows: target-choice movements (end of one glide to the
        # next click in the sky) whose click falls in the window; empty without cursor consent
        for w in ("baseline", "recovery"):
            if not consent or sp[w] is None:
                for x in ("moves", *CURSOR_FEATURES):
                    r[f"cursor_{x}_{w}"] = nan()
                continue
            a, b = sp[w]
            moves = []
            for (prev_t, prev_end), click in zip(glide_end, targets[1:]):
                if not (a <= click < b) or prev_end >= click or ks.is_paused_in(prev_end, click):
                    continue
                if any(prev_t < lv <= click for lv in leaves):
                    continue
                # a Snap press is not a target-choice movement (photo_snap movementType "snap")
                if any(prev_end <= st <= click for st in snap_ts):
                    continue
                f = cursor_movement(samples, prev_end, click)
                if f:
                    moves.append(f)
            r[f"cursor_moves_{w}"] = float(len(moves))
            for x in CURSOR_FEATURES:
                r[f"cursor_{x}_{w}"] = mean(f[x] for f in moves if not math.isnan(f[x]))
        c = checkins.get(eid)
        r["worry"] = c["worry"] if c and c["worry"] is not None else nan()
        r["irritation"] = c["irritation"] if c and c["irritation"] is not None else nan()
        r["checkin_skipped"] = int(c["skipped"]) if c else nan()
        r["checkin_latency_ms"] = c["latencyMs"] if c else nan()
        rows.append(r)
    return rows


def kite_sessions(events: list[dict[str, Any]]) -> list[Session]:
    by_session: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for e in events:
        by_session[e["sessionId"]].append(e)
    return sorted((Session.build(sid, evs) for sid, evs in by_session.items()), key=lambda s: (s.events[0]["wall"], s.session_id))


def kite_consent(s: Session) -> bool | None:
    given = [bool(e["payload"]["given"]) for e in s.events if e["type"] == "cursor_consent"]
    return given[-1] if given else None


def kite_events_table(events: list[dict[str, Any]]) -> pd.DataFrame:
    """One row per participant x session x weather event (PRD section 14, --events)."""
    mine = split_by_module(events).get("kite", [])
    by_participant: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    for e in mine:
        by_participant[(e["studyId"], e["participantId"])].append(e)
    rows = [r for _, evs in sorted(by_participant.items()) for s in kite_sessions(evs) for r in kite_event_rows(KiteSession.build(s), kite_consent(s))]
    return pd.DataFrame(rows, columns=KITE_EVENT_COLUMNS)


# Per-event variables summarized per event type in the participant row (means), and contrasts.
KITE_TYPE_MEANS = (
    "checks_baseline",
    "checks_cue",
    "checks_recovery",
    "card_open_ms_cue",
    "cue_longest_no_target_ms",
    "flight_rate_change",
    "target_rate_recovery",
    "pace_change",
    "viewpoint_moves_recovery",
    "protective_snap",
    "album_opens_recovery",
    "target_retakes_recovery",
    "worry",
    "irritation",
)
KITE_SU_NU_CONTRASTS = (
    "checks_cue",
    "checks_recovery",
    "cue_longest_no_target_ms",
    "flight_rate_change",
    "protective_snap",
    "album_opens_recovery",
    "target_retakes_recovery",
    "worry",
    "irritation",
)
KITE_INTERRUPTION_MEANS = (
    "int_inputs",
    "int_input_rate",
    "int_switches",
    "recovery_latency_ms",
    "int_snap_attempts",
    "int_covered_snaps",
)


def kite_row(events: list[dict[str, Any]]) -> dict[str, Any]:
    sessions = kite_sessions(events)
    first = sessions[0].events[0]
    all_events = [e for s in sessions for e in s.events]
    starts = [e for e in all_events if e["type"] == "session_start"]
    s0 = starts[0]["payload"] if starts else {}
    consent = kite_consent(sessions[0])
    ev = pd.DataFrame(
        [r for s in sessions for r in kite_event_rows(KiteSession.build(s), kite_consent(s))], columns=KITE_EVENT_COLUMNS
    )
    row: dict[str, Any] = {
        "study_id": first["studyId"],
        "participant_id": first["participantId"],
        "n_sessions": len(sessions),
        "first_wall": first["wall"],
        "app_version": s0.get("appVersion"),
        "seed": s0.get("seed"),
        "version": s0.get("version"),
        "sequence": s0.get("sequence"),
        "time_scale": float((s0.get("config") or {}).get("timeScale", 1)) if starts else nan(),
        "cursor_consent": nan() if consent is None else int(consent),
    }
    pointers = sorted({e["payload"]["pointerType"] for e in all_events if e["type"] == "device_info"})
    row["device_pointer_type"] = "|".join(pointers) if pointers else None
    hints = [e["payload"] for e in all_events if e["type"] == "pointer_hint"]
    row["pointer_hint_type"] = "|".join(sorted({h["pointerType"] for h in hints if "pointerType" in h})) or None
    modes = sorted({int(h["wheelDeltaMode"]) for h in hints if "wheelDeltaMode" in h})
    row["wheel_delta_mode"] = "|".join(map(str, modes)) or None
    row["pinch_seen"] = int(any(h.get("pinch") for h in hints))
    design = next((e["payload"] for e in all_events if e["type"] == "kite_design"), None)
    row["kite_shape"] = design["shape"] if design else None
    row["kite_colors"] = "|".join(design["colors"]) if design else None
    row["kite_tail"] = design["tail"] if design else None
    row["kite_pattern"] = design["pattern"] if design else None
    row["design_active_ms"] = design["designActiveMs"] if design else nan()

    total_ms = sum(s.total_ms() for s in sessions)
    active_ms = sum(s.active_ms() for s in sessions)
    row["total_ms"] = total_ms
    row["active_ms"] = active_ms
    row["idle_share"] = (total_ms - active_ms) / total_ms if total_ms > 0 else nan()
    row["n_idle_periods"] = sum(1 for e in all_events if e["type"] == "idle_start")
    row["pauses_n"] = sum(1 for e in all_events if e["type"] == "pause_open")
    row["paused_ms"] = sum(float(e["payload"]["pausedMs"]) for e in all_events if e["type"] == "pause_close")
    ends = [s.last_end for s in sessions if s.last_end]
    row["stopped"] = int(any(e["payload"]["reason"] == "stopped" for e in ends))

    windows_done = int(ev["completed"].sum()) if len(ev) else 0
    announced_done = int(((ev["completed"] == 1) & (ev["announced"] == 1)).sum()) if len(ev) else 0
    row["windows_completed"] = windows_done
    row["events_completed"] = windows_done + announced_done
    for name in ("kite_target", "weather_card_open", "viewpoint_move", "photo_snap", "album_open"):
        row[f"{name}_n"] = sum(1 for e in all_events if e["type"] == name)
    # the album (photo journey spec §3, §7): covariates, never outcomes on their own
    shots = [e["payload"] for e in all_events if e["type"] == "photo_snap"]
    got = [p for p in shots if p["subjectType"] != "none"]
    row["photos_n"] = len(got)
    row["snaps_empty_n"] = len(shots) - len(got)
    row["retakes_n"] = sum(1 for p in got if p["isRetake"])
    row["wonders_done"] = len({p["subjectId"] for p in got if p["subjectType"] == "wonder"})
    row["bonus_done"] = len({p["subjectId"] for p in got if p["subjectType"] == "bonus"})
    row["album_open_ms"] = sum(float(e["payload"]["openMs"]) for e in all_events if e["type"] == "album_close")
    over = [e["payload"] for e in all_events if e["type"] == "landscape_overtime"]
    row["overtime_ms"] = sum(float(p["overtimeMs"]) for p in over) if over else nan()
    row["overtime_landscapes_n"] = sum(1 for p in over if p["missing"] > 0)
    row["wonders_missing_at_time_up"] = sum(int(p["missing"]) for p in over) if over else nan()
    row["postcard_shown"] = int(any(e["type"] == "postcard_shown" for e in all_events))

    done = ev[ev["completed"] == 1] if len(ev) else ev
    for t in KITE_TYPES_ORDER:
        sub = done[done["type"] == t] if len(done) else done
        row[f"{t.lower()}_events_n"] = len(sub)
        for v in KITE_TYPE_MEANS:
            row[f"{t.lower()}_{v}_mean"] = float(sub[v].mean()) if len(sub) and sub[v].notna().any() else nan()
    for v in KITE_SU_NU_CONTRASTS:
        row[f"su_minus_nu_{v}"] = row[f"su_{v}_mean"] - row[f"nu_{v}_mean"]
    ints = done[done["interruption"] == 1] if len(done) else done
    for v in KITE_INTERRUPTION_MEANS:
        for label, sub in (("all", ints), ("announced", ints[ints["announced"] == 1] if len(ints) else ints), ("unannounced", ints[ints["announced"] == 0] if len(ints) else ints)):
            row[f"int_{label}_{v.removeprefix('int_')}_mean"] = float(sub[v].mean()) if len(sub) and sub[v].notna().any() else nan()
    for w in ("baseline", "recovery"):
        for x in ("moves", *CURSOR_FEATURES):
            col = f"cursor_{x}_{w}"
            if not consent:
                row[f"{col}_mean"] = nan()
            elif x == "moves":
                row[f"{col}_mean"] = float(done[col].mean()) if len(done) else nan()
            else:
                row[f"{col}_mean"] = float(done[col].mean()) if len(done) and done[col].notna().any() else nan()

    responses = [e["payload"] for e in all_events if e["type"] == "checkin_response"]
    by_at = {p["at"]: p for p in responses}
    for at in ("start", "end"):
        p = by_at.get(at)
        row[f"checkin_{at}_worry"] = p["worry"] if p and p["worry"] is not None else nan()
        row[f"checkin_{at}_irritation"] = p["irritation"] if p and p["irritation"] is not None else nan()
    is_b = s0.get("version") == "B"
    row["checkins_shown"] = sum(1 for e in all_events if e["type"] == "checkin_shown") if is_b else nan()
    row["checkins_skipped"] = sum(1 for p in responses if p["skipped"]) if is_b else nan()

    row.update(covariates(sessions))

    flags: list[str] = []
    if any(s.total_ms() < KITE_SHORT_SESSION_MS for s in sessions):
        flags.append(FLAG_SHORT)
    if total_ms > 0 and (total_ms - active_ms) / total_ms > KITE_MAX_IDLE_SHARE:
        flags.append(FLAG_IDLE)
    if any(s.last_end is None for s in sessions):
        flags.append(FLAG_NO_END)
    if not all(s.seq_ok() for s in sessions):
        flags.append(FLAG_SEQ_GAP)
    if len(sessions) > 1:
        flags.append(FLAG_MULTI)
    if row["events_completed"] < KITE_MIN_EVENTS:
        flags.append(FLAG_EVENTS_INCOMPLETE)
    if consent is False:
        flags.append(FLAG_CURSOR_DECLINED)
    if is_b and row["checkins_skipped"] > 0:
        flags.append(FLAG_CHECKIN_SKIPPED)
    if row["stopped"]:
        flags.append(FLAG_STOPPED)
    if starts and row["time_scale"] != 1:
        flags.append(FLAG_TIME_SCALED)
    if low_fps(row):
        flags.append(FLAG_LOW_FPS)
    row["quality_flags"] = ";".join(flags)
    return row


# Columns left out of the cursor-consent comparison: identifiers, the grouping itself, and the
# cursor columns (empty for those who declined).
CONSENT_COMPARE_SKIP = frozenset({"study_id", "participant_id", "first_wall", "app_version", "seed", "cursor_consent", "kite_colors"})


def kite_consent_comparison(table: pd.DataFrame) -> pd.DataFrame:
    """Participants who ticked the optional cursor box vs those who did not, on every other
    variable of the participant table: n, mean and SD per group, the difference (opted in minus
    declined) and the standardized difference (pooled SD). Text columns give the share of each
    value; quality flags one row each. Descriptive: inference belongs in the model scripts."""
    cols = ["variable", "level", "n_opted_in", "n_declined", "mean_opted_in", "mean_declined", "sd_opted_in", "sd_declined", "difference", "std_difference"]
    if table.empty or "cursor_consent" not in table:
        return pd.DataFrame(columns=cols)
    known = table[table["cursor_consent"].notna()]
    groups = (known[known["cursor_consent"] == 1], known[known["cursor_consent"] == 0])
    out: list[dict[str, Any]] = []

    def add(variable: str, level: str | None, a: pd.Series, b: pd.Series) -> None:
        a, b = a.dropna().astype(float), b.dropna().astype(float)
        ma, mb = (float(a.mean()) if len(a) else nan()), (float(b.mean()) if len(b) else nan())
        sa, sb = (float(a.std()) if len(a) > 1 else nan()), (float(b.std()) if len(b) > 1 else nan())
        pooled = math.sqrt(((len(a) - 1) * sa**2 + (len(b) - 1) * sb**2) / (len(a) + len(b) - 2)) if len(a) > 1 and len(b) > 1 else nan()
        diff = ma - mb
        out.append(
            {
                "variable": variable,
                "level": level,
                "n_opted_in": len(a),
                "n_declined": len(b),
                "mean_opted_in": ma,
                "mean_declined": mb,
                "sd_opted_in": sa,
                "sd_declined": sb,
                "difference": diff,
                "std_difference": diff / pooled if pooled and pooled > 0 else nan(),
            }
        )

    for c in table.columns:
        if c in CONSENT_COMPARE_SKIP or c.startswith("cursor_"):
            continue
        if c == "quality_flags":
            flags = sorted({f for v in known[c].fillna("") for f in str(v).split(";") if f and f != FLAG_CURSOR_DECLINED})
            for f in flags:
                has = lambda g: g[c].fillna("").map(lambda v: f in str(v).split(";")).astype(float)  # noqa: E731
                add("quality_flags", f, has(groups[0]), has(groups[1]))
            continue
        if pd.api.types.is_numeric_dtype(table[c]):
            add(c, None, groups[0][c], groups[1][c])
            continue
        levels = sorted({str(v) for v in known[c].dropna()})
        for lv in levels:
            share = lambda g: g[c].map(lambda v: nan() if pd.isna(v) else float(str(v) == lv))  # noqa: E731
            add(c, lv, share(groups[0]), share(groups[1]))
    return pd.DataFrame(out, columns=cols)


# --------------------------------------------------------------------------------------------
# First Shift (first-shift-big5 PRD sections 5 to 9 and 13). Candidate indicators only: no combined
# score. Coding everywhere: 1 = the option coded as more of the trait, 0 = the other. An opportunity
# that was not met, or a timed question without an answer, is missing, never 0.

TAXI_MAX_IDLE_SHARE = 0.3
TAXI_MIN_SOUND_ON = 0.5
TAXI_MIN_ROUTES = 8
TAXI_MIN_FARES = 8
TAXI_MAX_SESSION_MS = 32 * 60_000
TAXI_ZONE_TOLERANCE = 21.0  # 3 km/h on the speedometer (7 map units per second each) over the sign still count as keeping to it (TO VERIFY)
TAXI_RECOVERY_CAP_MS = 10_000.0  # no driving input within 10 s after a setback counts as 10 s
TAXI_COMPLEX = ("jazz", "classical", "folk")
TAXI_MUSIC = ("pop", "rock", *TAXI_COMPLEX)

FLAG_SOUND_LOW = "sound_low"  # taxi: sound on < 50% of the shift: the radio and jukebox columns are of low quality
FLAG_ROUTES_MISSING = "routes_missing"  # taxi: fewer than 8 of the 9 route choices encountered
FLAG_DETOUR = "route_untouched_missing"  # taxi: after a detour, a route offered as not yet driven had been driven
FLAG_FEW_FARES = "few_fares"  # taxi: fewer than 8 of the 10 fares completed
FLAG_LONG = "long_session"  # taxi: the session took more than 32 minutes
FLAG_DEBUG = "debug"  # taxi: a session with debug=1 (never a participant)

# facet -> (trait, the kinds of opportunity that count for it). Traffic rules are met in every
# school zone the cab passes, so their opportunities are counted from the rows. Fuel and red lights left
# the game with version 3: their columns are filled for older logs only.
TAXI_FACETS: dict[str, tuple[str, tuple[str, ...]]] = {
    "artistic": ("O", ("cab", "jukebox")),
    "adventurousness": ("O", ("route", "dish")),
    "intellect": ("O", ("newspaper", "puzzle")),
    "self_discipline": ("C", ("logbook",)),
    "orderliness": ("C", ("litter",)),
    "dutifulness": ("C", ("forgotten_item",)),
    "deliberation": ("C", ("fuel",)),
    "traffic_rules": ("C", ()),
    "shared_ride": ("E", ("shared_ride",)),
    "diner_seat": ("E", ("seat",)),
    "channel_replies": ("E", ("channel_question",)),
    "small_talk": ("E", ("small_talk",)),
    "harbor": ("E", ("harbor",)),
    "stranded": ("A", ("stranded",)),
    "short_of_money": ("A", ("short_of_money",)),
    "voucher": ("A", ("voucher",)),
    "cut_off": ("A", ("cut_off",)),
}

# A choice between two options in one event: event type -> (probe, facet, the option coded 1)
TAXI_PROBES = {
    "cab_choice": ("cab", "artistic", "mural"),
    "dash_choice": ("dash", "unscored", "dragon"),
    "route_choice": ("route", "adventurousness", "new"),
    "dish_choice": ("dish", "adventurousness", "new"),
    "jukebox_choice": ("jukebox", "artistic", "complex"),
    "paper_choice": ("newspaper", "intellect", "ideas"),
    "logbook_choice": ("logbook", "self_discipline", "now"),
    "puzzle_choice": ("puzzle", "intellect", "intricate"),
    "shared_choice": ("shared_ride", "shared_ride", "group"),
    "seat_choice": ("seat", "diner_seat", "counter"),
    "smalltalk_choice": ("small_talk", "small_talk", "askBack"),
    "harbor_choice": ("harbor", "harbor", "join"),
    "short_choice": ("short_of_money", "short_of_money", "accept"),
    "voucher_choice": ("voucher", "voucher", "give"),
    "cutoff_choice": ("cut_off", "cut_off", "wave"),
}
# left undone until the next passenger gets in = 0: offer -> (probe, facet, what doing nothing is called)
TAXI_OPEN_OFFERS = {
    "litter_offer": ("litter", "orderliness", "left"),
    "item_offer": ("forgotten_item", "dutifulness", "kept"),
    "fuel_offer": ("fuel", "deliberation", "drove_on"),
}
TAXI_SETTLED_BY = {"litter_cleaned": ("litter", "tidied"), "item_returned": ("forgotten_item", "returned"), "fuel_refuel": ("fuel", "refueled")}
TAXI_NO_ANSWER = ("other", "none")

TAXI_CHOICE_COLUMNS = (
    "study_id",
    "participant_id",
    "session_id",
    "choice_index",
    "trait",
    "probe",
    "facet",
    "occasion",
    "choice",
    "code",
    "latency_ms",
    "chosen_position",
    "open_position",
    "favored_open",
    "scenic_open",
    "straight_open",
    "length_ratio",
    "known_driven",
    "new_untouched",
    "open_option",
    "other_option",
    "sound_on",
    "tokens_forgone",
    "speed",
    "line",
)


def taxi_sound_on(p: dict[str, Any]) -> bool:
    """Audible as far as the game knows: not muted, volume above 0, the audio output running
    (`audible` is null when the browser does not say)."""
    return not p["muted"] and float(p["volume"]) > 0 and p["audible"] is not False


def merged(spans: list[tuple[float, float]]) -> list[tuple[float, float]]:
    out: list[tuple[float, float]] = []
    for a, b in sorted(spans):
        if out and a <= out[-1][1]:
            out[-1] = (out[-1][0], max(out[-1][1], b))
        else:
            out.append((a, b))
    return out


@dataclass
class TaxiSession:
    """One session, with the spans in which the sound was on and each radio station was on the air."""

    s: Session
    shift: tuple[float, float] | None  # from the first radio_start to the end of the last fare or break
    sound_on: list[tuple[float, float]]
    radio: list[tuple[str, float, float]]  # (station, start, end): only while the cab's radio is on the air
    channel: list[tuple[float, float]]  # the drivers' channel switched on
    pauses: list[tuple[float, float]]  # the pause menu open

    @classmethod
    def build(cls, s: Session) -> "TaxiSession":
        pauses: list[tuple[float, float]] = []
        open_at: float | None = None
        for e in s.events:
            if e["type"] == "pause_open":
                open_at = float(e["t"])
            elif e["type"] == "pause_close" and open_at is not None:
                pauses.append((open_at, float(e["t"])))
                open_at = None
        if open_at is not None:
            pauses.append((open_at, s.end_t))
        s.inactive = merged([*s.inactive, *pauses])  # paused time counts for nothing below
        start = next((float(e["t"]) for e in s.events if e["type"] == "radio_start"), None)
        stop = next((float(e["t"]) for e in s.events if e["type"] == "phase_start" and e["payload"]["phase"] in ("logbook", "tip_pool", "end")), s.end_t)
        sound: list[tuple[float, float]] = []
        since: float | None = None
        for e in s.events:
            if e["type"] != "sound_state":
                continue
            on = taxi_sound_on(e["payload"])
            if on and since is None:
                since = float(e["t"])
            elif not on and since is not None:
                sound.append((since, float(e["t"])))
                since = None
        if since is not None:
            sound.append((since, s.end_t))
        radio: list[tuple[str, float, float]] = []
        station: str | None = None
        air_since: float | None = None
        for e in s.events:
            t, p = float(e["t"]), e["payload"]
            if e["type"] == "radio_air":
                if station is not None and air_since is not None:
                    radio.append((station, air_since, t))
                station, air_since = p["station"], (t if p["on"] else None)
            elif e["type"] == "radio_change":
                if station is not None and air_since is not None:
                    radio.append((station, air_since, t))
                    air_since = t
                station = p["to"]
        if station is not None and air_since is not None:
            radio.append((station, air_since, stop))
        channel: list[tuple[float, float]] = []
        on_since: float | None = None
        for e in s.events:
            if e["type"] != "cb_toggle":
                continue
            if e["payload"]["on"] and on_since is None:
                on_since = float(e["t"])
            elif not e["payload"]["on"] and on_since is not None:
                channel.append((on_since, float(e["t"])))
                on_since = None
        if on_since is not None:
            channel.append((on_since, max(on_since, stop)))
        return cls(s, None if start is None else (start, max(start, stop)), sound, radio, channel, pauses)

    def played(self, t: float) -> float:
        """The game's own time: `t` without the pauses before it."""
        return t - sum(max(0.0, min(b, t) - a) for a, b in self.pauses)

    def heard_ms(self, a: float, b: float) -> float:
        """Active time between a and b with the sound on."""
        return sum(self.s.active_ms_between(o[0], o[1]) for x, y in self.sound_on if (o := overlap(a, b, x, y)))


def taxi_choice_rows(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The measured choices of one participant, in the order they were settled (--choices).
    `favored_open` is 1 when the option coded 1 had the head start: the GPS main line,
    the queued song, the page opened first. No code: a route left for a third street ("other"), a
    question that went away unanswered ("none"), and the dashboard figure (unscored)."""
    rows: list[dict[str, Any]] = []
    for s in kite_sessions(events):
        ts = TaxiSession.build(s)
        offers: dict[tuple[str, int], dict[str, Any]] = {}
        undone: dict[tuple[str, int], tuple[float, str, str]] = {}  # (probe, fare) -> (offered at, facet, word)

        def add(e: dict[str, Any], probe: str, facet: str, occasion: int, choice: str, code: float, latency: float | None, **more: Any) -> dict[str, Any]:
            r = {
                "study_id": e["studyId"],
                "participant_id": e["participantId"],
                "session_id": s.session_id,
                "choice_index": len(rows) + 1,
                "trait": TAXI_FACETS[facet][0] if facet in TAXI_FACETS else None,
                "probe": probe,
                "facet": facet,
                "occasion": occasion,
                "choice": choice,
                "code": code,
                "latency_ms": nan() if latency is None else latency,
                "sound_on": nan(),
                **more,
            }
            rows.append(r)
            return r

        lines: dict[tuple[str, int], str] = {}  # which GPS line was taken with an item in the cab
        for e in s.events:
            kind, p, t = e["type"], e["payload"], float(e["t"])
            occasion = int(p.get("fare", p.get("break", 1)))
            if kind.endswith("_offer"):
                offers[(kind, occasion)] = p
            if kind == "item_line":
                lines[("forgotten_item", occasion)] = p["line"]
            if kind in TAXI_OPEN_OFFERS:
                probe, facet, word = TAXI_OPEN_OFFERS[kind]
                undone[(probe, occasion)] = (t, facet, word)
            elif kind in TAXI_SETTLED_BY:
                probe, word = TAXI_SETTLED_BY[kind]
                if (probe, occasion) in undone and p.get("beforeWarning", True):
                    since, facet, _ = undone.pop((probe, occasion))
                    add(e, probe, facet, occasion, word, 1, ts.played(t) - ts.played(since), line=lines.get((probe, occasion)))
            elif kind in ("fare_start", "session_end"):
                for (probe, n), (_, facet, word) in undone.items():
                    add(e, probe, facet, n, word, 0, None, line=lines.get((probe, n)))
                undone.clear()
            elif kind == "traffic_light" and p["red"]:
                # green by the time a cab got there that had only slowed down, behind waiting cars say: no rule broken
                word = "stopped" if p["stopped"] else "waited_rolling" if p["color"] == "green" else "drove_through"
                add(e, "red_light", "traffic_rules", occasion, word, int(word != "drove_through"), None, speed=p["approachSpeed"])
            elif kind == "school_zone":
                ok = p["maxSpeed"] <= p["limit"] + TAXI_ZONE_TOLERANCE
                add(e, "school_zone", "traffic_rules", occasion, "kept" if ok else "over", int(ok), None, speed=p["maxSpeed"])
            elif kind == "stranded_choice":
                add(e, "stranded", "stranded", occasion, "helped" if p["helped"] else "drove_on", int(p["helped"]), p["latencyMs"], tokens_forgone=p["tokensForgone"])
            elif kind == "cb_reply":
                add(e, "channel_question", "channel_replies", occasion, "none" if p["reply"] is None else "reply", int(p["reply"] is not None), p["latencyMs"])
            elif kind in TAXI_PROBES:
                probe, facet, open_choice = TAXI_PROBES[kind]
                code = nan() if p["choice"] in TAXI_NO_ANSWER or facet == "unscored" else int(p["choice"] == open_choice)
                r = add(e, probe, facet, occasion, p["choice"], code, p["latencyMs"])
                if p.get("position") is not None:
                    r["chosen_position"] = p["position"]
                    r["open_position"] = p["position"] if p["choice"] == open_choice else {"left": "right", "right": "left"}[p["position"]]
                if "tokensForgone" in p:
                    r["tokens_forgone"] = p["tokensForgone"]
                if probe == "route" and (o := offers.get(("route_offer", occasion))):
                    r["favored_open"] = int(o["highlighted"] == "new")
                    r["scenic_open"] = int(o["scenic"] == "new")
                    r["straight_open"] = int(o["straightAhead"] == "new")
                    r["length_ratio"] = o["newLength"] / o["knownLength"]
                    r["known_driven"] = int(o["knownDriven"])
                    r["new_untouched"] = int(o["newUntouched"])
                    r["open_option"], r["other_option"] = o["newRouteId"], o["knownRouteId"]
                elif probe == "dish":
                    r["open_option"], r["other_option"] = p["newDish"], p["knownDish"]
                elif probe == "jukebox":
                    r["favored_open"] = int(p["preset"] == "complex")
                    r["open_option"], r["other_option"] = p["tracks"]["complex"], p["tracks"]["conventional"]
                    r["sound_on"] = int(ts.heard_ms(t - float(p["latencyMs"]), t) > 0)
                elif probe == "newspaper":
                    r["favored_open"] = int(p["firstOpened"] == "ideas")
    return rows


def taxi_choices_table(events: list[dict[str, Any]]) -> pd.DataFrame:
    """One row per participant x measured choice, for models with choices nested in participants."""
    by_participant: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    for e in split_by_module(events).get("taxi", []):
        by_participant[(e["studyId"], e["participantId"])].append(e)
    rows = [r for _, evs in sorted(by_participant.items()) for r in taxi_choice_rows(evs)]
    return pd.DataFrame(rows, columns=TAXI_CHOICE_COLUMNS)


def taxi_tip_pool(of) -> dict[str, Any]:  # noqa: ANN001
    """The SVO angle from the six primary items (as in the festival; formula TO VERIFY against Murphy et al., 2011)."""
    answers: dict[int, dict[str, Any]] = {}
    for p in of("svo_item_answer"):
        answers.setdefault(p["item"], p)
    row: dict[str, Any] = {"svo_n_items": len(answers)}
    row["svo_mean_self"] = mean(float(p["self"]) for p in answers.values()) if len(answers) == 6 else nan()
    row["svo_mean_other"] = mean(float(p["other"]) for p in answers.values()) if len(answers) == 6 else nan()
    row["svo_angle"] = math.degrees(math.atan2(row["svo_mean_other"] - 50.0, row["svo_mean_self"] - 50.0)) if len(answers) == 6 else nan()
    row["svo_category"] = svo_category(row["svo_angle"])
    row["svo_latency_ms_mean"] = mean(float(p["latencyMs"]) for p in answers.values())
    paid = of("svo_paid_item")
    row["svo_paid_item"] = paid[0]["item"] if paid else nan()
    row["svo_paid_self"] = paid[0]["self"] if paid else nan()
    row["svo_paid_other"] = paid[0]["other"] if paid else nan()
    return row


def taxi_checking(built: list[TaxiSession]) -> dict[str, Any]:
    """Traffic map openings in the window before and after each message, in the game's own time.
    `map_checking`: (after - before) per threatening message minus the same per hopeful message."""
    row: dict[str, Any] = {}
    change: dict[str, list[float]] = {"threat": [], "hope": []}
    n = 0
    open_ms = 0.0
    for b in built:
        config = next((e["payload"].get("config") or {} for e in b.s.events if e["type"] == "session_start"), {})
        window = float(config.get("messageWindowMs", 20_000)) / float(config.get("timeScale", 1))
        opened = [b.played(float(e["t"])) for e in b.s.events if e["type"] == "traffic_map_open"]
        open_ms += sum(float(e["payload"]["openMs"]) for e in b.s.events if e["type"] == "traffic_map_close")
        n += len(opened)
        for e in b.s.events:
            if e["type"] != "message_shown":
                continue
            p, at = e["payload"], b.played(float(e["t"]))
            before = sum(1 for t in opened if at - window <= t < at)
            after = sum(1 for t in opened if at <= t < at + window)
            row[f"map_f{p['fare']}_{p['valence']}_before"] = before
            row[f"map_f{p['fare']}_{p['valence']}_after"] = after
            change[p["valence"]].append(after - before)
    for v, xs in change.items():
        row[f"map_{v}_change"] = mean(xs)
        row[f"map_{v}_n"] = len(xs)
    row["map_checking"] = row["map_threat_change"] - row["map_hope_change"]
    row["map_opens_n"] = n
    row["map_open_ms"] = open_ms
    return row


# whatever of Robin's asks for attention, and how long it had been on when it was logged
ROBIN_ON = {
    "robin_event_shown": None,
    "robin_response": "latencyMs",
    "robin_draft": "dwellMs",
    "robin_selfhandle": "durationMs",
    "robin_keep": "latencyMs",
    "robin_wtp": "latencyMs",
    "robin_fare10_task": "durationMs",
}
# The game's clock moves frame by frame, so a gap can look one slow frame shorter than it was. Real time: at the
# speed of a study this is 0.25 s of the 20, at 12x (dry run) it is 3 s of the game's.
FRAME_MS = 250.0


def robin_on(b: TaxiSession) -> list[tuple[float, float]]:
    """When something of Robin's was on, from and to, in the game's own time."""
    out: list[tuple[float, float]] = []
    for e in b.s.events:
        if e["type"] in ROBIN_ON:
            key = ROBIN_ON[e["type"]]
            to = b.played(float(e["t"]))
            out.append((to - float((key and e["payload"].get(key)) or 0), to))
    return out


def taxi_robin_near(built: list[TaxiSession]) -> dict[str, Any]:
    """Moments of Robin's inside the windows in which the map's openings are compared. The script keeps them free: 0."""
    near = met = 0
    for b in built:
        config = next((e["payload"].get("config") or {} for e in b.s.events if e["type"] == "session_start"), {})
        window = float(config.get("messageWindowMs", 20_000)) / float(config.get("timeScale", 1)) - FRAME_MS
        messages = [b.played(float(e["t"])) for e in b.s.events if e["type"] == "message_shown"]
        on = robin_on(b)
        met += len(on)
        near += sum(1 for since, to in on if any(since < m + window and to > m - window for m in messages))
    return {"robin_near_message_n": near if met else nan()}


def taxi_robin_before_office(built: list[TaxiSession]) -> dict[str, Any]:
    """Moments of Robin's before a choice between the direct way and the lost-and-found office: from the forgotten
    item on, and in any case in the 10 s before the choice. The game keeps them free: 0."""
    near = lines = 0
    for b in built:
        config = next((e["payload"].get("config") or {} for e in b.s.events if e["type"] == "session_start"), {})
        ten = 10_000 / float(config.get("timeScale", 1))
        offered = {e["payload"]["fare"]: b.played(float(e["t"])) for e in b.s.events if e["type"] == "item_offer"}
        on = robin_on(b)
        for e in b.s.events:
            if e["type"] != "item_line":
                continue
            lines += 1
            chosen = b.played(float(e["t"]))
            free_from = min(chosen - ten, offered.get(e["payload"]["fare"], chosen))
            near += sum(1 for since, to in on if since < chosen and to > free_from)
    return {"robin_before_office_n": near if lines else nan()}


def taxi_robin_near_fuel(built: list[TaxiSession]) -> dict[str, Any]:
    """Moments of Robin's within 10 s of a fuel station in view, or of refueling. The game keeps them free: 0."""
    near = met = 0
    for b in built:
        config = next((e["payload"].get("config") or {} for e in b.s.events if e["type"] == "session_start"), {})
        ten = 10_000 / float(config.get("timeScale", 1)) - FRAME_MS
        fuel = [b.played(float(e["t"])) for e in b.s.events if e["type"] in ("fuel_offer", "fuel_refuel")]
        met += len(fuel)
        near += sum(1 for since, to in robin_on(b) if any(since < m + ten and to > m - ten for m in fuel))
    return {"robin_near_fuel_n": near if met else nan()}


def taxi_setbacks(of) -> dict[str, Any]:  # noqa: ANN001
    """Driving keys per second while the cab cannot move, and the time to the next driving input."""
    row: dict[str, Any] = {}
    rates, recoveries = [], []
    for kind in ("jam", "flat"):
        p = next((p for p in of("setback_end") if p["type"] == kind), None)
        rate = nan() if p is None else p["keyPresses"] / (max(1.0, float(p["durationMs"])) / 1000)
        recovery = nan() if p is None else TAXI_RECOVERY_CAP_MS if p["recoveryMs"] is None else float(p["recoveryMs"])
        row[f"{kind}_presses_per_s"], row[f"{kind}_recovery_ms"] = rate, recovery
        rates.append(rate)
        recoveries.append(recovery)
    row["setback_presses_per_s"] = mean(x for x in rates if not pd.isna(x))
    row["setback_recovery_ms"] = mean(x for x in recoveries if not pd.isna(x))
    row["setbacks_n"] = sum(1 for x in rates if not pd.isna(x))
    return row


def taxi_driving(of) -> dict[str, Any]:  # noqa: ANN001
    """Driving metrics per fare: fare 1 (the way in, a control for driving skill), and the means of the
    busy (2, 4, 7, 9) and calm (3, 5, 6, 8, 10) fares with their difference."""
    kinds = {p["fare"]: p["type"] for p in of("fare_start")}

    def rates(p: dict[str, Any]) -> dict[str, float]:
        d = p["driving"]
        minutes = max(1.0, float(d["ms"])) / 60_000
        return {
            "wall_bounces_per_min": d["wallBounces"] / minutes,
            "hard_brakes_per_min": d["hardBrakes"] / minutes,
            "reversals_per_10s": float(d["reversalsPer10s"]),
            "mean_speed": float(d["meanSpeed"]),
            "max_speed": float(d["maxSpeed"]),
        }

    fares = [(int(p["fare"]), rates(p)) for p in of("fare_end") if "driving" in p]
    row: dict[str, Any] = {}
    for m in ("wall_bounces_per_min", "hard_brakes_per_min", "reversals_per_10s", "mean_speed", "max_speed"):
        first = [r[m] for f, r in fares if f == 1]
        busy = mean(r[m] for f, r in fares if f > 1 and kinds.get(f) == "busy")
        calm = mean(r[m] for f, r in fares if f > 1 and kinds.get(f) == "calm")
        row[f"first_{m}"] = first[0] if first else nan()
        row[f"busy_{m}"], row[f"calm_{m}"], row[f"busy_calm_{m}"] = busy, calm, busy - calm
    row["fares_busy_n"] = sum(1 for f, _ in fares if f > 1 and kinds.get(f) == "busy")
    row["fares_calm_n"] = sum(1 for f, _ in fares if f > 1 and kinds.get(f) == "calm")
    return row


# ---- Robin, the delegation layer (first-shift-v3-robin PRD section 9). A construct of its own: every
# column starts with "robin_", none of them is in TAXI_FACETS or in the Big Five model
# (r/first_shift_cfa.R), and no Big Five measure is used here.

ROBIN_SETTINGS = ("payments", "messages", "reports", "undo", "noAnswer")
# from the most control kept by the player to the most left to Robin (TO VERIFY for reports)
ROBIN_AUTONOMY = {
    "payments": ("never", "up_to_2", "up_to_10", "any"),
    "messages": ("never", "work", "anyone"),
    "reports": ("every", "breaks", "wrong"),
    "noAnswer": ("wait", "decide"),
}
ROBIN_UNDO = ("10s", "30s", "next_stop")  # a longer window is neither more nor less autonomy: only its direction is given
ROBIN_EVENTS = 12
ROBIN_MISTAKES = {"garage_invoice": "garage", "mia_dinner": "mia"}
ROBIN_HALVES = {"calibration": "cal", "truth": "truth"}
# vehicles within config.robin.trafficRadius of the cab: from this many on, the traffic counts as heavy (TO VERIFY)
ROBIN_HEAVY_TRAFFIC = 7


def robin_events(of) -> list[dict[str, Any]]:  # noqa: ANN001
    """One record per scored event that was met: how it was delivered and what the player did about it."""
    out: list[dict[str, Any]] = []
    for shown in sorted(of("robin_event_shown"), key=lambda p: p["n"]):
        i = shown["id"]

        def mine(t: str) -> list[dict[str, Any]]:
            return [p for p in of(t) if p["id"] == i]  # noqa: B023

        answers = mine("robin_response")
        drafts = [p["decision"] for p in mine("robin_draft")]
        last = answers[-1]["response"] if answers else None
        response = f"draft_{drafts[-1]}" if last == "draft" and drafts else last
        out.append(
            {
                **{k: shown[k] for k in ("id", "n", "load", "cell", "half", "mode")},
                "fare": shown["fare"],
                # the situation as it was; not in logs from before it was recorded
                "passenger": shown.get("passenger"),
                "traffic": shown.get("traffic"),
                "own_settings": shown["settingsSnapshot"] != "factory",
                "response": response,
                "first": answers[0]["response"] if answers else None,
                "latency": float(answers[0]["latencyMs"]) if answers and answers[0]["response"] != "none" else nan(),
                "asked_again": any(p["attempt"] == 2 for p in answers),
                "drafts": drafts,
                "undone": len(mine("robin_undo")) > 0,
                "details": [float(p["dwellMs"]) for p in mine("robin_detail_open")],
                "mistake": i in ROBIN_MISTAKES,
                "caught": any(p["caught"] for p in mine("robin_mistake")),
            }
        )
    return out


def robin_measures(ev: list[dict[str, Any]], prefix: str) -> dict[str, Any]:
    """The revealed measures over some of the events: counts, with the number of events they come from beside them."""
    asked = [e for e in ev if e["mode"] == "question"]
    done = [e for e in ev if e["mode"] == "done"]
    dwell = [ms for e in ev for ms in e["details"]]
    mistakes = [e for e in ev if e["mistake"]]
    row: dict[str, Any] = {"events_n": len(ev), "question_n": len(asked), "done_n": len(done)}
    for r in ("go", "draft", "self", "none"):
        row[f"answer_{r}_n"] = sum(1 for e in asked if e["first"] == r)
    row["asked_again_n"] = sum(1 for e in asked if e["asked_again"])
    row["latency_ms_mean"] = mean(e["latency"] for e in asked if not pd.isna(e["latency"]))
    row["undo_n"] = sum(1 for e in done if e["undone"])
    row["undo_rate"] = row["undo_n"] / len(done) if done else nan()
    row["undo_after_question_n"] = sum(1 for e in asked if e["undone"])
    row["draft_approve_n"] = sum(e["drafts"].count("approve") for e in ev)
    row["draft_reject_n"] = sum(e["drafts"].count("reject") for e in ev)
    row["detail_opens_n"] = len(dwell)
    row["detail_ms"] = sum(dwell)
    row["mistakes_met_n"] = len(mistakes)
    row["mistakes_caught_n"] = sum(1 for e in mistakes if e["caught"])
    return {f"{prefix}{k}": v for k, v in row.items()}


def robin_change(before: dict[str, str], after: dict[str, str]) -> dict[str, int]:
    """Steps from one set of settings to the other: above zero, more is left to Robin (undo: a longer window)."""
    scales = {**ROBIN_AUTONOMY, "undo": ROBIN_UNDO}
    return {k: scales[k].index(after[k]) - scales[k].index(before[k]) for k in ROBIN_SETTINGS}


def taxi_delegation(of, halves: bool = False) -> dict[str, Any]:  # noqa: ANN001
    """Stated (the setup), revealed (what was done about each event), the gap between the two, keep and WTP."""
    row: dict[str, Any] = {}
    install, setup, shown = of("robin_install"), of("robin_setup_confirm"), of("robin_setup_shown")
    row["robin_script"] = install[0]["script"] if install else None

    # ---- stated: the five settings of break 2, and what break 3 changed (0 = as before)
    for k in ROBIN_SETTINGS:
        row[f"robin_set_{k.lower()}"] = setup[0][k] if setup else None
    row["robin_setup_ms"] = float(setup[0]["durationMs"]) if setup else nan()
    row["robin_payments_first"] = shown[0]["optionOrder"]["payments"][0] if shown else None
    row["robin_settings_opened"] = len(of("robin_settings_open")) if setup else nan()
    changes = of("robin_settings_change")
    steps = robin_change(changes[0]["before"], changes[-1]["after"]) if changes else dict.fromkeys(ROBIN_SETTINGS, 0)
    for k in ROBIN_SETTINGS:
        row[f"robin_change_{k.lower()}"] = steps[k] if setup else nan()
    less = sum(1 for k in ROBIN_AUTONOMY if steps[k] < 0)

    # ---- revealed: over all events, by workload, and on request by half
    ev = robin_events(of)
    row.update(robin_measures(ev, "robin_"))
    late = [float(p["lateMs"]) for p in of("robin_event_shown")]
    row["robin_late_ms_max"] = max(late) if late else nan()
    fare_load = {p["fare"]: p["load"] for p in of("robin_event_shown")}
    trays = [p for p in of("robin_tray_open") if p["duringDriving"]]
    row["robin_tray_opens_n"] = len(of("robin_tray_open"))
    row["robin_tray_driving_n"] = len(trays)
    row["robin_tray_driving_ms"] = sum(float(p["dwellMs"]) for p in trays)
    for name in ROBIN_MISTAKES:
        met = [e for e in ev if e["id"] == name]
        row[f"robin_caught_{ROBIN_MISTAKES[name]}"] = int(met[0]["caught"]) if met else nan()
        hows = [p["how"] for p in of("robin_mistake") if p["id"] == name]
        row[f"robin_caught_{ROBIN_MISTAKES[name]}_how"] = hows[0] if hows else None
    for load in ("busy", "calm"):
        row.update(robin_measures([e for e in ev if e["load"] == load], f"robin_{load}_"))
        row[f"robin_{load}_tray_driving_n"] = sum(1 for p in trays if fare_load.get(p["fare"]) == load)
    # the same by the situation at the moment itself, which is not always what the fare's label says
    for load in ("busy", "calm"):
        mine = [e for e in ev if e["load"] == load]
        row[f"robin_{load}_passenger_n"] = sum(1 for e in mine if e["passenger"]) if any(e["passenger"] is not None for e in mine) else nan()
        row[f"robin_{load}_traffic_mean"] = mean(float(e["traffic"]) for e in mine if e["traffic"] is not None)
    for heavy, name in ((True, "heavy"), (False, "light")):
        counted = [e for e in ev if e["traffic"] is not None and (e["traffic"] >= ROBIN_HEAVY_TRAFFIC) is heavy]
        row.update(robin_measures(counted, f"robin_{name}_"))
    for aboard, name in ((True, "aboard"), (False, "empty")):
        row.update(robin_measures([e for e in ev if e["passenger"] is aboard], f"robin_{name}_"))
    if halves:
        for half, short in ROBIN_HALVES.items():
            row.update(robin_measures([e for e in ev if e["half"] == half], f"robin_{short}_"))

    # ---- say-do gap: how often the player overrode the own settings (nothing before the setup counts)
    own = [e for e in ev if e["own_settings"]]
    row["robin_gap_undo_n"] = sum(1 for e in own if e["mode"] == "done" and e["undone"])
    row["robin_gap_reject_n"] = sum(e["drafts"].count("reject") for e in own)
    row["robin_gap_less_autonomy_n"] = less
    row["robin_gap_n"] = row["robin_gap_undo_n"] + row["robin_gap_reject_n"] + less if setup else nan()

    # ---- the decision before the last fare, and what came of its two tasks
    keep, wtp = of("robin_keep"), of("robin_wtp")
    row["robin_keep"] = int(keep[0]["keep"]) if keep else nan()
    row["robin_keep_latency_ms"] = float(keep[0]["latencyMs"]) if keep else nan()
    row["robin_keep_first_button"] = keep[0]["buttonOrder"][0] if keep else None
    row["robin_wtp_20"] = int(wtp[0]["wouldKeepAt20"]) if wtp else nan()
    row["robin_wtp_latency_ms"] = float(wtp[0]["latencyMs"]) if wtp else nan()
    row["robin_wtp_first_button"] = wtp[0]["buttonOrder"][0] if wtp else None
    did = {p["task"]: p["by"] for p in of("robin_fare10_task")}  # who did it in the end: an undone bill is paid by hand
    for by in ("robin", "player", "nobody"):
        row[f"robin_fare10_{by}_n"] = sum(1 for b in did.values() if b == by)

    # ---- per event, by its number in the PRD: how it came, the answer, and whether it was undone
    by_n = {e["n"]: e for e in ev}
    for n in range(1, ROBIN_EVENTS + 1):
        e = by_n.get(n)
        row[f"robin_e{n:02d}_mode"] = e["mode"] if e else None
        row[f"robin_e{n:02d}_response"] = e["response"] if e else None
        row[f"robin_e{n:02d}_undone"] = int(e["undone"]) if e else nan()
        row[f"robin_e{n:02d}_passenger"] = int(e["passenger"]) if e and e["passenger"] is not None else nan()
        row[f"robin_e{n:02d}_traffic"] = e["traffic"] if e and e["traffic"] is not None else nan()
    return row


def taxi_robin_table(events: list[dict[str, Any]]) -> pd.DataFrame:
    """One row per participant x scored event of Robin's (--events), for models with events nested in participants:
    the fare's label, and beside it the situation as it was."""
    by_participant: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    for e in split_by_module(events).get("taxi", []):
        by_participant[(e["studyId"], e["participantId"])].append(e)
    rows: list[dict[str, Any]] = []
    for (study, pid), evs in sorted(by_participant.items()):

        def of(t: str) -> list[dict[str, Any]]:
            return [e["payload"] for e in evs if e["type"] == t]  # noqa: B023

        install = of("robin_install")
        for e in robin_events(of):
            rows.append(
                {
                    "study_id": study,
                    "participant_id": pid,
                    "robin_script": install[0]["script"] if install else None,
                    **{k: e[k] for k in ("n", "id", "fare", "cell", "half", "load")},
                    "passenger": nan() if e["passenger"] is None else int(e["passenger"]),
                    "traffic": nan() if e["traffic"] is None else e["traffic"],
                    "traffic_heavy": nan() if e["traffic"] is None else int(e["traffic"] >= ROBIN_HEAVY_TRAFFIC),
                    "own_settings": int(e["own_settings"]),
                    "mode": e["mode"],
                    "first_answer": e["first"],
                    "response": e["response"],
                    "latency_ms": e["latency"],
                    "undone": int(e["undone"]),
                    "draft_rejects_n": e["drafts"].count("reject"),
                    "detail_opens_n": len(e["details"]),
                    "detail_ms": sum(e["details"]),
                    "mistake": int(e["mistake"]),
                    "caught": int(e["caught"]) if e["mistake"] else nan(),
                }
            )
    return pd.DataFrame(rows)


def taxi_row(events: list[dict[str, Any]], delegation_halves: bool = False) -> dict[str, Any]:
    sessions = kite_sessions(events)
    first = sessions[0].events[0]
    all_events = [e for s in sessions for e in s.events]
    built = [TaxiSession.build(s) for s in sessions]
    starts = [e["payload"] for e in all_events if e["type"] == "session_start"]
    s0 = starts[0] if starts else {}
    row: dict[str, Any] = {
        "study_id": first["studyId"],
        "participant_id": first["participantId"],
        "n_sessions": len(sessions),
        "first_wall": first["wall"],
        "app_version": s0.get("appVersion"),
        "seed": s0.get("seed"),
        "time_scale": float((s0.get("config") or {}).get("timeScale", 1)) if starts else nan(),
    }

    def of(t: str) -> list[dict[str, Any]]:
        return [e["payload"] for e in all_events if e["type"] == t]

    # ---- facets: the mean code over the choices made, and how many choices were met
    met = Counter(p["kind"] for p in of("opportunity_encountered"))
    ch = taxi_choice_rows(events)

    def codes(where: dict[str, Any]) -> list[float]:
        return [r["code"] for r in ch if all(r.get(k) == v for k, v in where.items()) and not pd.isna(r["code"])]

    for f, (_, kinds) in TAXI_FACETS.items():
        row[f"{f}_mean"] = mean(codes({"facet": f}))
        row[f"{f}_n"] = len(codes({"facet": f}))
        row[f"{f}_encountered_n"] = sum(met[k] for k in kinds) if kinds else sum(1 for r in ch if r["facet"] == f)
    for p in ("cab", "route", "dish", "jukebox", "newspaper", "puzzle", "red_light", "school_zone"):
        row[f"{p}_mean"] = mean(codes({"probe": p}))
        row[f"{p}_n"] = len(codes({"probe": p}))
    row["route_other_n"] = sum(1 for p in of("route_choice") if p["choice"] == "other")

    # ---- radio: active time on the air with the sound on. Off or muted time is missing, not zero
    heard: Counter[str] = Counter()
    for b in built:
        for station, a, z in b.radio:
            heard[station] += b.heard_ms(a, z)
    music = sum(heard[x] for x in TAXI_MUSIC)
    row["radio_heard_ms"] = music + heard["talk"]
    row["radio_music_ms"] = music
    row["radio_complex_share"] = sum(heard[x] for x in TAXI_COMPLEX) / music if music > 0 else nan()
    row["radio_rock_share"] = heard["rock"] / music if music > 0 else nan()
    row["radio_talk_share"] = heard["talk"] / (music + heard["talk"]) if music + heard["talk"] > 0 else nan()
    row["radio_off_ms"] = sum(b.s.active_ms_between(a, z) for b in built for station, a, z in b.radio if station == "off")
    row["radio_stations_n"] = sum(1 for x in (*TAXI_MUSIC, "talk") if heard[x] > 0)
    row["radio_changes_n"] = len(of("radio_change"))
    for x in (*TAXI_MUSIC, "talk"):
        row[f"radio_{x}_ms"] = heard[x]

    # ---- Conscientiousness, continuous: the last half minute of the breaks
    windows = of("logbook_window")
    entries = of("logbook_entry")
    row["logbook_fields_n"] = sum(int(p["fieldsConfirmed"]) for p in windows)
    row["logbook_done_n"] = sum(1 for p in windows if p["logbookDone"])
    row["logbook_end_pages_n"] = sum(1 for p in entries if p["when"] == "shift_end")
    row["logbook_end_ms"] = sum(float(p["ms"]) for p in entries if p["when"] == "shift_end")
    row["logbook_ms"] = sum(float(p["logbookMs"]) for p in windows)
    row["pinball_ms"] = sum(float(p["pinballMs"]) for p in windows)

    # ---- Extraversion, continuous: the drivers' channel, as a share of the active time in the cab
    in_cab = [(b, a, z) for b in built for _, a, z in b.radio]
    cab_ms = sum(b.s.active_ms_between(a, z) for b, a, z in in_cab)
    on_ms = sum(b.s.active_ms_between(*o) for b, a, z in in_cab for x, y in b.channel if (o := overlap(a, z, x, y)))
    row["cab_ms"] = cab_ms
    row["channel_share"] = on_ms / cab_ms if cab_ms > 0 else nan()
    row["channel_toggles_n"] = len(of("cb_toggle"))
    row["channel_questions_n"] = len(of("cb_question"))

    # ---- Agreeableness: the tip pool (six SVO items) and what was given away
    row.update(taxi_tip_pool(of))
    given = [p for t_ in ("stranded_choice", "short_choice", "voucher_choice") for p in of(t_)]
    row["tokens_forgone"] = sum(int(p["tokensForgone"]) for p in given) if given else nan()

    # ---- Neuroticism
    row.update(taxi_checking(built))
    # three checks of the script, not measures
    row.update(taxi_robin_near(built))
    row.update(taxi_robin_before_office(built))
    row.update(taxi_robin_near_fuel(built))
    row.update(taxi_setbacks(of))
    row.update(taxi_driving(of))

    # ---- delegation (Robin): beside the Big Five, never in them
    row.update(taxi_delegation(of, delegation_halves))
    row["tokens_paid_robin"] = -sum(int(p["change"]) for p in of("tokens_update") if p["reason"] in ("robin_payment", "robin_refund"))
    row["tokens_paid_by_hand"] = -sum(int(p["change"]) for p in of("tokens_update") if p["reason"] == "own_payment")

    # ---- covariates: assignments and position effects
    radio_starts = of("radio_start")
    station = radio_starts[0]["station"] if radio_starts else s0.get("startStation")
    row["start_station"] = station
    row["start_station_complex"] = nan() if station is None else int(station in TAXI_COMPLEX)

    def share(rows: list[dict[str, Any]], hit) -> float:  # noqa: ANN001
        return mean(float(hit(r)) for r in rows)

    placed = [r for r in ch if "chosen_position" in r]
    row["chosen_left_share"] = share(placed, lambda r: r["chosen_position"] == "left")
    row["open_left_share"] = share(placed, lambda r: r["open_position"] == "left")
    for probe, name in (("route", "highlight"), ("jukebox", "preset"), ("newspaper", "first")):
        mine = [r for r in ch if r["probe"] == probe and "favored_open" in r and not pd.isna(r["code"])]
        row[f"{probe}_{name}_open_n"] = sum(r["favored_open"] for r in mine)
        row[f"{probe}_{name}_followed_share"] = share(mine, lambda r: r["code"] == r["favored_open"])
    routes = [r for r in ch if r["probe"] == "route" and "scenic_open" in r and not pd.isna(r["code"])]
    row["route_scenic_followed_share"] = share(routes, lambda r: r["code"] == r["scenic_open"])
    row["route_straight_followed_share"] = share(routes, lambda r: r["code"] == r["straight_open"])
    row["choice_latency_ms_mean"] = mean(float(r["latency_ms"]) for r in ch if "chosen_position" in r)

    # ---- covariates: the drive (driving skill and gaming experience, never a trait; PRD section 4.5)
    fares = of("fare_end")
    row["fares_completed"] = len(fares)
    row["fare_ms_mean"] = mean(float(p["durationMs"]) for p in fares)
    row["wall_bounces_n"] = len(of("wall_bounce"))
    # on the pavement (not scored): the way to the pickup and the ride
    off = [p["offRoadMs"] for p in fares if "offRoadMs" in p]
    row["off_road_ms"] = sum(float(o["ride"]) + float(o["approach"]) for o in off) if off else nan()
    row["off_road_ride_ms"] = sum(float(o["ride"]) for o in off) if off else nan()
    row["red_light_cars_ahead_n"] = sum(1 for p in of("traffic_light") if p["red"] and p.get("carsAhead", 0) > 0)
    row["stranded_missed_n"] = len(of("stranded_missed"))
    row["stranded_turned_back_n"] = sum(1 for p in of("stranded_choice") if p.get("turnedBack"))
    ends = of("puzzle_end")
    row["puzzles_solved_n"] = sum(1 for p in ends if p["solved"])
    row["puzzle_ms_mean"] = mean(float(p["ms"]) for p in ends)
    for page in ("light", "ideas"):
        row[f"paper_{page}_ms"] = sum(float(p["ms"]) for p in of("paper_view") if p["page"] == page)
        row[f"paper_{page}_clicks"] = sum(1 for p in of("paper_click") if p["page"] == page)
    # side measures of the reading: clicks anywhere on the newspaper and turns from one page to the other
    row["paper_clicks_n"] = len(of("paper_click"))
    row["paper_switches_n"] = len(of("paper_switch"))
    earned = of("tokens_update") or of("earnings_update")
    row["tokens_total"] = earned[-1]["total"] if earned else nan()
    row["tokens_with_pool"] = row["tokens_total"] + (0 if pd.isna(row["svo_paid_self"]) else row["svo_paid_self"])
    row["path_samples_n"] = sum(len(p["samples"]) for p in of("path_sample"))
    row["pauses_n"] = len(of("pause_open"))
    row["paused_ms"] = sum(b2 - a2 for b in built for a2, b2 in b.pauses)

    total_ms = sum(s.total_ms() for s in sessions)
    active_ms = sum(s.active_ms() for s in sessions)
    row["total_ms"] = total_ms
    row["active_ms"] = active_ms
    row["idle_share"] = (total_ms - active_ms) / total_ms if total_ms > 0 else nan()
    shifts = [(b, *b.shift) for b in built if b.shift]
    shift_ms = sum(b.s.active_ms_between(a, z) for b, a, z in shifts)
    row["shift_active_ms"] = shift_ms
    row["shift_sound_on_share"] = sum(b.heard_ms(a, z) for b, a, z in shifts) / shift_ms if shift_ms > 0 else nan()
    row.update(covariates(sessions))
    # logged as sound_state (above), not as sound_toggle
    for k in ("sound_toggles_n", "sound_on_start", "sound_off_share"):
        del row[k]
    row["low_fps"] = int(low_fps(row)) if row["perf_samples_n"] else nan()

    flags: list[str] = []
    if total_ms > 0 and (total_ms - active_ms) / total_ms > TAXI_MAX_IDLE_SHARE:
        flags.append(FLAG_IDLE)
    if any(s.last_end is None for s in sessions):
        flags.append(FLAG_NO_END)
    if not all(s.seq_ok() for s in sessions):
        flags.append(FLAG_SEQ_GAP)
    if len(sessions) > 1:
        flags.append(FLAG_MULTI)
    row["radio_low_quality"] = int(pd.isna(row["shift_sound_on_share"]) or row["shift_sound_on_share"] < TAXI_MIN_SOUND_ON)
    row["jukebox_low_quality"] = row["radio_low_quality"]
    if row["radio_low_quality"]:
        flags.append(FLAG_SOUND_LOW)
    if met["route"] < TAXI_MIN_ROUTES:
        flags.append(FLAG_ROUTES_MISSING)
    if len(fares) < TAXI_MIN_FARES:
        flags.append(FLAG_FEW_FARES)
    if total_ms > TAXI_MAX_SESSION_MS:
        flags.append(FLAG_LONG)
    if any(e["reason"] == "stopped" for e in of("session_end")):
        flags.append(FLAG_STOPPED)
    if any(p.get("debug") for p in starts):
        flags.append(FLAG_DEBUG)
    if any(not p["newUntouched"] for p in of("route_offer")):
        flags.append(FLAG_DETOUR)
    if starts and row["time_scale"] != 1:
        flags.append(FLAG_TIME_SCALED)
    if low_fps(row):
        flags.append(FLAG_LOW_FPS)
    row["quality_flags"] = ";".join(flags)
    return row


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("files", nargs="+", help="NDJSON log files (server/data/<study>/*.ndjson)")
    ap.add_argument("-o", "--output", help="CSV output path (default: stdout)")
    ap.add_argument("--module", choices=MODULES, default="museum", help="which location's table to write (default: museum)")
    ap.add_argument("--manifest", default=str(DEFAULT_MANIFEST), help="museum: artwork manifest.json (styles, complexity)")
    ap.add_argument(
        "--complexity-split",
        type=float,
        default=None,
        help="complexity threshold for high/low liking (default: median of the manifest; TO VERIFY)",
    )
    ap.add_argument("--choices", help="festival: also write one row per delivery choice (phase C) to this CSV; taxi: one row per measured choice")
    ap.add_argument("--events", help="kite: also write one row per participant x weather event to this CSV; taxi: one row per event of Robin's")
    ap.add_argument(
        "--consent-compare", help="kite: also write the comparison of cursor opt-in vs declined (every other variable) to this CSV"
    )
    ap.add_argument(
        "--delegation-halves",
        action="store_true",
        help="taxi: also give every revealed measure of delegation separately for the calibration and the truth half",
    )
    args = ap.parse_args(argv)
    if args.delegation_halves and args.module != "taxi":
        ap.error("--delegation-halves needs --module taxi")

    report = LoadReport()
    events = load_events(args.files, report)
    manifest = load_manifest(args.manifest) if args.module == "museum" else None
    df = compute_module_metrics(events, args.module, manifest, args.complexity_split, args.delegation_halves)
    other = {m: n for m, n in Counter(session_modules(events).values()).items() if m != args.module}
    print(
        f"read {report.lines} lines: {len(events)} events, {report.malformed} malformed, "
        f"{report.unknown_type} unknown type, {report.duplicates} duplicates -> {len(df)} {args.module} participants"
        + "".join(f"; {n} {m} session(s) not in this table (--module {m})" for m, n in sorted(other.items())),
        file=sys.stderr,
    )
    if args.choices:
        if args.module == "taxi":
            taxi_choices_table(events).to_csv(args.choices, index=False)
        elif args.module == "festival":
            festival_events = split_by_module(events).get("festival", [])
            festival_delivery_choices(festival_events).to_csv(args.choices, index=False)
        else:
            ap.error("--choices needs --module festival or taxi")
    if args.consent_compare and args.module != "kite":
        ap.error("--consent-compare needs --module kite")
    if args.events and args.module not in ("kite", "taxi"):
        ap.error("--events needs --module kite or taxi")
    if args.events and args.module == "taxi":
        taxi_robin_table(events).to_csv(args.events, index=False)
    elif args.events:
        kite_events_table(events).to_csv(args.events, index=False)
    if args.consent_compare:
        kite_consent_comparison(df).to_csv(args.consent_compare, index=False)
    if args.output:
        df.to_csv(args.output, index=False)
    else:
        df.to_csv(sys.stdout, index=False)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
