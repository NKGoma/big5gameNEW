"""Tests for compute_metrics.py:  python3 -m unittest discover -s analysis"""

from __future__ import annotations

import io
import json
import math
import re
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

import pandas as pd

import compute_metrics as cm

ROOT = Path(__file__).resolve().parent.parent
STYLES = cm.STYLES


def make_manifest(with_complexity: bool = True) -> dict:
    arts = []
    for i in range(24):
        arts.append(
            {
                "id": f"aw_{i + 1:02d}",
                "style": STYLES[i // 6],
                # 1..24, so the median is 12.5: aw_01..aw_12 are low, aw_13..aw_24 high
                "complexity": float(i + 1) if with_complexity else None,
            }
        )
    return {"version": "test-1", "artworks": arts}


ALL_IDS = [f"aw_{i + 1:02d}" for i in range(24)]


class Log:
    """Builds one session's events with a running seq and an explicit clock."""

    def __init__(self, mode: str, pid: str = "p1", session: str = "s1", study: str = "st", start_wall: str = "2026-01-01T10:00:00.000Z"):
        self.mode, self.pid, self.session, self.study = mode, pid, session, study
        self.wall = start_wall
        self.t = 0.0
        self.events: list[dict] = []

    def at(self, t: float) -> "Log":
        self.t = float(t)
        return self

    def log(self, type_: str, **payload) -> "Log":
        return self.logd(type_, payload)

    def logd(self, type_: str, payload: dict) -> "Log":
        """Like log, with the payload as a dict (for keys such as "self")."""
        self.events.append(
            {
                "v": 1,
                "studyId": self.study,
                "participantId": self.pid,
                "sessionId": self.session,
                "mode": self.mode,
                "seq": len(self.events),
                "t": self.t,
                "wall": self.wall,
                "type": type_,
                "payload": payload,
            }
        )
        return self

    def start(self) -> "Log":
        self.log("session_start", seed=1, appVersion="0.0.0", manifestVersion="test-1", config={})
        self.log("device_info", userAgent="x", viewportW=1280, viewportH=800, devicePixelRatio=1, pointerType="mouse")
        self.log("archive_order", order=ALL_IDS)
        self.log("consent_given", consentVersion="v")
        return self

    def phase(self, p: str) -> "Log":
        return self.log("phase_enter", phase=p)

    def view(self, aw: str, t_open: float, t_close: float, active: float, max_zoom: float = 1.0, source: str = "thumb") -> "Log":
        self.at(t_open).log("artwork_open", artworkId=aw, source=source)
        self.at(t_close).log("artwork_close", artworkId=aw, openMs=t_close - t_open, activeMs=active, maxZoom=max_zoom)
        return self

    def end(self, t: float, total: float | None = None, active: float | None = None) -> "Log":
        self.at(t).log("session_end", reason="finish", totalMs=total if total is not None else t, activeMs=active if active is not None else t)
        return self


def museum_open(log: Log, wall: list, favorites: list) -> Log:
    settings = {"wall": "warm-white", "lighting": "daylight", "frames": ["thin-black"] * 6, "furniture": []}
    return log.log("museum_open", wall=wall, favorites=favorites, settings=settings)


def rate_all(log: Log, value_of, t0: float = 1000.0, step: float = 3000.0) -> Log:
    for i, aw in enumerate(ALL_IDS):
        t = t0 + i * step
        log.at(t).log("rating_shown", artworkId=aw, index=i)
        log.at(t).log("artwork_open", artworkId=aw, source="thumb")
        log.at(t + 2000).log("rating_given", artworkId=aw, index=i, value=value_of(i), latencyMs=1900, changedWithin300ms=False)
        log.at(t + 2000).log("artwork_close", artworkId=aw, openMs=2000, activeMs=2000, maxZoom=1)
    return log


def metrics(*logs: Log, manifest: dict | None = None, **kw) -> pd.DataFrame:
    events = [e for lg in logs for e in lg.events]
    return cm.compute_metrics(events, manifest or make_manifest(), **kw)


def row(df: pd.DataFrame, pid: str = "p1") -> pd.Series:
    r = df[df["participant_id"] == pid]
    assert len(r) == 1, f"expected one row for {pid}, got {len(r)}"
    return r.iloc[0]


class ModeCTest(unittest.TestCase):
    def build(self) -> Log:
        lg = Log("C").start().at(100).phase("intro").at(2000).phase("museum")
        lg.at(3000).log("archive_toggle", open=True)
        for aw in ALL_IDS:
            lg.log("thumb_visible", artworkId=aw)
        lg.view("aw_01", 4000, 9000, active=5000, max_zoom=2.5)  # renaissance, zoomed
        lg.at(9500).log("favorite_toggle", artworkId="aw_01", on=True, **{"from": "inspect"})
        lg.view("aw_07", 10000, 12000, active=2000)  # impressionism
        lg.view("aw_01", 13000, 14000, active=1000, max_zoom=1.5, source="arrow")  # revisit
        lg.view("aw_13", 15000, 18000, active=3000, source="slot")  # cubism
        lg.at(19000).log("slot_place", artworkId="aw_01", slot=0, source="drag", replacedArtworkId=None)
        lg.at(20000).log("slot_place", artworkId="aw_07", slot=0, source="tap", replacedArtworkId="aw_01")
        lg.at(21000).log("slot_swap", slotA=0, slotB=1)
        lg.at(22000).log("slot_remove", artworkId="aw_07", slot=1)
        lg.at(23000).log("customize", target="wall", value="sage")
        lg.at(23500).log("customize", target="wall", value="sage")
        lg.at(24000).log("customize", target="lighting", value="spotlights")
        # 30 s idle in the museum phase
        lg.at(40000).log("idle_start")
        lg.at(70000).log("idle_end")
        lg.at(71000).log("open_confirm", confirmed=False)
        lg.at(72000).log("open_confirm", confirmed=True)
        lg.log("autofill", trigger="on_open", filled=[{"slot": i, "artworkId": a} for i, a in enumerate(["aw_19", "aw_02", "aw_03", "aw_04", "aw_05", "aw_06"])])
        for i, a in enumerate(["aw_19", "aw_02", "aw_03", "aw_04", "aw_05", "aw_06"]):
            lg.log("slot_place", artworkId=a, slot=i, source="auto", replacedArtworkId=None)
        museum_open(lg, ["aw_19", "aw_02", "aw_03", "aw_04", "aw_05", "aw_06"], ["aw_01"])
        lg.phase("opening").at(75000).log("walkthrough_skip").phase("walkthrough")
        lg.at(80000).log("save_image").at(85000).phase("end")
        return lg.end(86000, total=86000, active=56000)

    def test_breadth_depth_preference_customization(self):
        r = row(metrics(self.build()))
        self.assertEqual(r["mode"], "C")
        self.assertEqual(r["n_unique_opened"], 3)
        self.assertEqual(r["n_styles_opened"], 3)
        self.assertAlmostEqual(r["style_entropy_opened"], math.log2(3))
        # aw_01: 5000+1000, aw_07: 2000, aw_13: 3000
        self.assertAlmostEqual(r["mean_active_view_ms"], (6000 + 2000 + 3000) / 3)
        self.assertAlmostEqual(r["revisit_rate"], 1 / 3)
        self.assertAlmostEqual(r["zoom_rate"], 1 / 3)
        self.assertAlmostEqual(r["mean_max_zoom"], (2.5 + 1 + 1) / 3)
        self.assertAlmostEqual(r["share_renaissance_displayed"], 5 / 6)
        self.assertAlmostEqual(r["share_japanese_displayed"], 1 / 6)
        self.assertAlmostEqual(r["share_renaissance_favorited"], 1.0)
        self.assertEqual(r["n_favorites"], 1)
        self.assertAlmostEqual(r["mean_complexity_displayed"], (19 + 2 + 3 + 4 + 5 + 6) / 6)
        self.assertAlmostEqual(r["mean_complexity_favorited"], 1.0)
        self.assertEqual(r["n_customize_events"], 3)
        self.assertEqual(r["n_distinct_settings_tried"], 2)
        self.assertEqual(r["n_rearrangements"], 3)  # replace, swap, remove
        self.assertEqual(r["used_autofill"], 0)
        self.assertEqual(r["autofill_on_open"], 1)
        self.assertEqual(r["archive_opened"], 1)
        self.assertEqual(r["n_thumbs_seen"], 24)
        self.assertEqual(r["quality_flags"], "")

    def test_thumb_visible_is_not_voluntary_and_partial_sighting_is_flagged(self):
        lg = Log("C").start().at(100).phase("intro").at(2000).phase("museum")
        lg.at(3000).log("archive_toggle", open=True)
        for aw in ALL_IDS[:12]:
            lg.log("thumb_visible", artworkId=aw)
        lg.log("thumb_visible", artworkId="aw_01")  # a repeat counts once
        lg.at(4000).log("open_confirm", confirmed=True)
        museum_open(lg, [None] * 6, [])
        lg.phase("opening").at(70000).phase("walkthrough").phase("end")
        r = row(metrics(lg.end(70000)))
        self.assertEqual(r["n_thumbs_seen"], 12)
        self.assertEqual(r["n_voluntary_events"], 1)  # the archive_toggle only
        self.assertEqual(r["quality_flags"], cm.FLAG_THUMBS)

    def test_archive_never_opened_is_not_flagged(self):
        lg = Log("C").start().at(100).phase("intro").at(2000).phase("museum")
        lg.at(3000).log("open_confirm", confirmed=True)
        museum_open(lg, [None] * 6, [])
        lg.phase("opening").at(70000).phase("walkthrough").phase("end")
        r = row(metrics(lg.end(70000)))
        self.assertEqual(r["archive_opened"], 0)
        self.assertEqual(r["n_thumbs_seen"], 0)
        self.assertNotIn(cm.FLAG_THUMBS, r["quality_flags"])

    def test_voluntary_events_and_active_time(self):
        r = row(metrics(self.build()))
        # archive_toggle, 4 opens, favorite, 2 places (not auto), swap, remove, 3 customize,
        # cancelled open_confirm, walkthrough_skip, save_image = 16; the confirmed open, the
        # automatic fill and placements, closes and lifecycle events are not voluntary
        self.assertEqual(r["n_voluntary_events"], 16)
        self.assertEqual(r["n_voluntary_events_museum"], 14)
        # museum phase 2000..72000 = 70 s minus 30 s idle
        self.assertAlmostEqual(r["active_ms_museum_phase"], 40000)
        self.assertEqual(r["active_ms_total"], 56000)
        self.assertEqual(r["total_ms"], 86000)
        self.assertEqual(r["n_idle_periods"], 1)
        self.assertEqual(r["device_pointer_type"], "mouse")
        self.assertEqual(r["quality_flags"], "")

    def test_liking_columns_are_empty_in_mode_c(self):
        r = row(metrics(self.build()))
        self.assertTrue(math.isnan(r["mean_liking"]))
        self.assertTrue(math.isnan(r["n_ratings"]))

    def test_autofill_button_and_no_opens(self):
        lg = Log("C").start().at(100).phase("intro").at(2000).phase("museum")
        lg.at(3000).log("autofill", trigger="button", filled=[{"slot": 0, "artworkId": "aw_01"}])
        lg.log("slot_place", artworkId="aw_01", slot=0, source="auto", replacedArtworkId=None)
        lg.at(4000).log("open_confirm", confirmed=True)
        museum_open(lg, ["aw_01", None, None, None, None, None], [])
        lg.phase("opening").at(70000).phase("walkthrough").phase("end")
        r = row(metrics(lg.end(70000)))
        self.assertEqual(r["used_autofill"], 1)
        self.assertEqual(r["n_voluntary_events"], 1)
        self.assertEqual(r["n_unique_opened"], 0)
        self.assertTrue(math.isnan(r["style_entropy_opened"]))
        self.assertTrue(math.isnan(r["mean_active_view_ms"]))
        self.assertTrue(math.isnan(r["share_renaissance_favorited"]))  # no favorites: undefined
        self.assertEqual(r["n_favorites"], 0)
        self.assertAlmostEqual(r["share_renaissance_displayed"], 1.0)


class LikingTest(unittest.TestCase):
    def test_mode_a_liking_by_style_and_complexity(self):
        lg = Log("A").start().at(100).phase("intro").at(500).phase("rating")
        rate_all(lg, lambda i: 1 + i // 6 + (1 if i % 6 >= 3 else 0))  # renaissance 1/2, impressionism 2/3, ...
        lg.at(80000).phase("end")
        r = row(metrics(lg.end(80000)))
        self.assertEqual(r["n_ratings"], 24)
        self.assertAlmostEqual(r["mean_liking_renaissance"], 1.5)
        self.assertAlmostEqual(r["mean_liking_impressionism"], 2.5)
        self.assertAlmostEqual(r["mean_liking_cubism"], 3.5)
        self.assertAlmostEqual(r["mean_liking_japanese"], 4.5)
        self.assertAlmostEqual(r["mean_liking"], 3.0)
        self.assertAlmostEqual(r["mean_liking_low_complexity"], 2.0)  # aw_01..aw_12
        self.assertAlmostEqual(r["mean_liking_high_complexity"], 4.0)  # aw_13..aw_24
        # rating screens are required: no voluntary breadth in Mode A
        self.assertTrue(math.isnan(r["n_unique_opened"]))
        self.assertTrue(math.isnan(r["n_voluntary_events"]))
        self.assertEqual(r["quality_flags"], "")

    def test_complexity_split_override_and_missing_complexity(self):
        lg = Log("A").start().at(500).phase("rating")
        rate_all(lg, lambda i: 7 if i >= 20 else 1)
        lg.end(80000)
        r = row(metrics(lg, complexity_split=20.5))
        self.assertAlmostEqual(r["mean_liking_high_complexity"], 7.0)
        self.assertAlmostEqual(r["mean_liking_low_complexity"], 1.0)
        r = row(metrics(lg, manifest=make_manifest(with_complexity=False)))
        self.assertTrue(math.isnan(r["mean_liking_high_complexity"]))
        self.assertTrue(math.isnan(r["mean_liking_low_complexity"]))

    def test_mode_b_rating_screens_are_not_voluntary(self):
        lg = Log("B").start().at(100).phase("intro").at(500).phase("rating")
        rate_all(lg, lambda i: 4)
        lg.at(5000).log("zoom", artworkId="aw_01", fromScale=1, toScale=2, input="wheel")  # voluntary
        lg.at(80000).phase("museum")
        lg.view("aw_05", 81000, 83000, active=2000)
        lg.at(84000).log("open_confirm", confirmed=True)
        lg.log("autofill", trigger="on_open", filled=[])
        museum_open(lg, ["aw_01", "aw_02", "aw_03", "aw_04", "aw_05", "aw_06"], [])
        lg.phase("opening").phase("walkthrough").at(90000).phase("end")
        r = row(metrics(lg.end(90000)))
        self.assertEqual(r["n_unique_opened"], 1)
        self.assertEqual(r["n_voluntary_events"], 2)  # zoom on a rating screen + one museum open
        self.assertEqual(r["n_voluntary_events_museum"], 1)
        self.assertEqual(r["autofill_on_open"], 0)  # nothing to fill
        self.assertAlmostEqual(r["mean_liking"], 4.0)
        self.assertEqual(r["quality_flags"], "")


class QualityFlagsTest(unittest.TestCase):
    def test_short_idle_missing_end_and_seq_gap(self):
        lg = Log("C").start().at(100).phase("museum")
        lg.at(1000).log("idle_start")
        lg.at(30000).log("archive_toggle", open=True)
        del lg.events[3]  # gap in seq
        r = row(metrics(lg))
        flags = r["quality_flags"].split(";")
        for f in ("short_session", "mostly_idle", "missing_session_end", "seq_gap", "no_museum_open"):
            self.assertIn(f, flags)
        # without session_end, active time is reconstructed from idle_start/idle_end
        self.assertAlmostEqual(r["active_ms"], 1000)
        self.assertAlmostEqual(r["total_ms"], 30000)

    def test_incomplete_ratings_and_manifest_mismatch(self):
        lg = Log("A").start().at(500).phase("rating")
        lg.at(1000).log("rating_given", artworkId="aw_01", index=0, value=3, latencyMs=900, changedWithin300ms=False)
        lg.end(70000)
        man = make_manifest()
        man["version"] = "other"
        flags = row(metrics(lg, manifest=man))["quality_flags"].split(";")
        self.assertIn("incomplete_ratings", flags)
        self.assertIn("manifest_version_mismatch", flags)

    def test_multiple_sessions_are_one_participant_and_last_rating_wins(self):
        a = Log("A", session="s1", start_wall="2026-01-01T10:00:00.000Z").start().at(500).phase("rating")
        a.at(1000).log("rating_given", artworkId="aw_01", index=0, value=2, latencyMs=900, changedWithin300ms=False)
        a.at(40000).log("session_end", reason="pagehide", totalMs=40000, activeMs=40000)
        b = Log("A", session="s2", start_wall="2026-01-01T10:01:00.000Z").start().at(500).phase("rating")
        rate_all(b, lambda i: 6)
        b.end(80000)
        df = metrics(b, a)  # input order does not matter
        self.assertEqual(len(df), 1)
        r = row(df)
        self.assertEqual(r["n_sessions"], 2)
        self.assertAlmostEqual(r["mean_liking"], 6.0)
        self.assertEqual(r["total_ms"], 120000)
        self.assertIn("multiple_sessions", r["quality_flags"].split(";"))


class LoadingTest(unittest.TestCase):
    def test_malformed_unknown_and_duplicates(self):
        lg = Log("C").start().end(70000)
        lines = [json.dumps(e) for e in lg.events]
        lines += [lines[0], "{not json", json.dumps({"type": "x"}), json.dumps({**lg.events[0], "seq": 99, "type": "mystery"})]
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "a.ndjson"
            p.write_text("\n".join(lines) + "\n\n", encoding="utf-8")
            rep = cm.LoadReport()
            events = cm.load_events([p], rep)
        self.assertEqual(len(events), len(lg.events))
        self.assertEqual(rep.duplicates, 1)
        self.assertEqual(rep.malformed, 2)
        self.assertEqual(rep.unknown_type, 1)

    def test_cli_writes_one_row_per_participant(self):
        logs = [Log("C", pid=f"p{i}", session=f"s{i}").start().end(70000) for i in range(3)]
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "a.ndjson"
            p.write_text("\n".join(json.dumps(e) for lg in logs for e in lg.events), encoding="utf-8")
            man = Path(d) / "manifest.json"
            man.write_text(json.dumps(make_manifest()), encoding="utf-8")
            out = Path(d) / "m.csv"
            with redirect_stderr(io.StringIO()), redirect_stdout(io.StringIO()):
                self.assertEqual(cm.main([str(p), "-o", str(out), "--manifest", str(man)]), 0)
            df = pd.read_csv(out)
        self.assertEqual(sorted(df["participant_id"]), ["p0", "p1", "p2"])


class SchemaSyncTest(unittest.TestCase):
    def test_known_types_match_the_shared_schema(self):
        src = (ROOT / "packages" / "schema" / "src" / "events.ts").read_text(encoding="utf-8")
        block = src[src.index("PayloadSchemas") : src.index("} as const", src.index("PayloadSchemas"))]
        types = set(re.findall(r"^  ([a-z0-9_]+): ", block, flags=re.M))
        self.assertEqual(types, set(cm.KNOWN_TYPES - cm.LEGACY_FESTIVAL_TYPES - cm.LEGACY_KITE_TYPES - cm.LEGACY_TAXI_TYPES))

    def test_styles_match_the_shared_schema(self):
        src = (ROOT / "packages" / "schema" / "src" / "manifest.ts").read_text(encoding="utf-8")
        m = re.search(r"STYLES = \[([^\]]+)\]", src)
        assert m
        self.assertEqual(tuple(re.findall(r'"([a-z]+)"', m.group(1))), cm.STYLES)


class SampleDataTest(unittest.TestCase):
    def test_sample_data_gives_a_clean_metrics_table(self):
        sample = sorted((ROOT / "analysis" / "sample_data").glob("dryrun.ndjson"))
        if not sample:
            self.skipTest("no sample data (run npm run dry-run)")
        events = cm.load_events(sample)
        df = cm.compute_metrics(events, cm.load_manifest(cm.DEFAULT_MANIFEST))
        self.assertGreaterEqual(len(df), 10)
        self.assertEqual(df["participant_id"].is_unique, True)
        self.assertEqual(list(df["quality_flags"].fillna("")), [""] * len(df))

    def test_workshop_sample_data_gives_a_clean_table_matching_the_bots(self):
        sample = ROOT / "analysis" / "sample_data" / "workshop_dryrun.ndjson"
        if not sample.exists():
            self.skipTest("no workshop sample data (run npm run dry-run -- --app workshop)")
        events = cm.load_events([sample])
        df = cm.compute_module_metrics(events, "workshop").set_index("participant_id")
        self.assertEqual(len(df), 10)
        self.assertTrue((df["n_stations_left"] == 3).all())
        self.assertTrue((df["festival_reached"] == 1).all())
        for pid, flags in df["quality_flags"].fillna("").items():
            # only the speedrun-like bots may be short; nothing else is expected
            self.assertTrue(set(filter(None, flags.split(";"))) <= {cm.FLAG_SHORT}, f"{pid}: {flags}")
        # never tidied vs tidied everything after the test
        # (wdry02 makes its items after tidying, so the saw and hammer stay out where it made one)
        self.assertEqual(df.loc["wdry01", "tool_return_rate_mean"], 0)
        self.assertEqual(df.loc["wdry09", "tool_return_rate_mean"], 1)
        self.assertEqual(df.loc["wdry09", "scrap_clearance_mean"], 1)
        self.assertEqual(df.loc["wdry09", "tidy_before_test_mean"], 0)
        self.assertTrue(math.isnan(df.loc["wdry01", "tidy_before_test_mean"]))
        self.assertGreater(df.loc["wdry03", "tidy_before_test_mean"], 0.9)
        # requests: declined all, accepted all and made them
        self.assertEqual((df.loc["wdry01", "n_accepted"], df.loc["wdry02", "n_fulfilled"]), (0, 3))
        self.assertEqual(df.loc["wdry06", "fulfil_rate_accepted"], 0)
        # sanding, the train set, the planning aids
        self.assertEqual(df.loc["wdry09", "sanding_any_mean"], 1)
        self.assertEqual(df.loc["wdry01", "sanding_strokes_mean"], 0)
        self.assertGreater(df.loc["wdry06", "trainset_active_ms_window"], 60_000)
        self.assertEqual(df.loc["wdry01", "trainset_entered_in_window"], 0)
        self.assertEqual(df.loc["wdry07", "fetched_ridge_before_walls"], 1)
        self.assertEqual(df.loc["wdry08", "fetched_ridge_before_walls"], 0)
        self.assertTrue(math.isnan(df.loc["wdry01", "checklist_opened"]))
        self.assertGreaterEqual(df.loc["wdry05", "n_idle_periods"], 1)
        # only the bot that looks away is ever idle: watching the test, the walks, the festival and
        # the train set counts as active (wdry07 was marked idle 15 s into the festival before)
        self.assertEqual(df.drop(index="wdry05")["n_idle_periods"].sum(), 0)
        # sanding stays out of the residue: wdry09 sands 6 scraps a station and still clears all saw scraps
        self.assertEqual(df.loc["wdry09", "sanding_scraps_mean"], 6)
        self.assertEqual(df.loc["wdry09", "extra_tools_out_mean"], 0)
        self.assertLessEqual(df["build_active_ms_excl_trainset_total"].max(), df["build_active_ms_total"].max())
        self.assertTrue((df["build_active_ms_excl_trainset_total"] <= df["build_active_ms_total"]).all())
        # the client's active time is rebuilt from idle_start / idle_end
        by_session: dict[str, list[dict]] = {}
        for e in events:
            by_session.setdefault(e["sessionId"], []).append(e)
        for sid, evs in by_session.items():
            s = cm.Session.build(sid, evs)
            assert s.last_end is not None
            self.assertAlmostEqual(s.active_ms_between(0, s.end_t), s.last_end["payload"]["activeMs"], delta=250)

    def test_reconstructed_active_time_matches_the_client(self):
        sample = sorted((ROOT / "analysis" / "sample_data").glob("dryrun.ndjson"))
        if not sample:
            self.skipTest("no sample data (run npm run dry-run)")
        by_session: dict[str, list[dict]] = {}
        for e in cm.load_events(sample):
            by_session.setdefault(e["sessionId"], []).append(e)
        n_idle = 0
        for sid, evs in by_session.items():
            s = cm.Session.build(sid, evs)
            end = s.last_end
            assert end is not None
            n_idle += len(s.inactive)
            # same quantity, computed in the browser and rebuilt from idle_start / idle_end
            self.assertAlmostEqual(s.active_ms_between(0, s.end_t), end["payload"]["activeMs"], delta=250)
        self.assertGreater(n_idle, 0, "the sample should contain idle periods")




def workshop_snapshot(
    station: int,
    trigger: str,
    stored: int,
    home: int,
    tins_open: int,
    remaining: int,
    after_test: float | None,
    sanding: tuple[int, int, bool] = (0, 0, False),
) -> dict:
    """`sanding`: (sanding scraps spawned, of them not in the bin, the sanding block off its hook)."""
    return {
        "stationId": station,
        "trigger": trigger,
        "toolsRequired": 4,
        "requiredToolsStored": stored,
        "requiredToolsOnHomeHook": home,
        "extraToolsOut": 1,
        "toolLocations": {"hammer": "hook", "screwdriver": "bench", "brush": "toy", "clamp": "hook", "saw": "hook", "sanding_block": "hook"},
        "tinsOpen": tins_open,
        "scrapsSpawned": 6,
        "scrapsRemaining": remaining,
        "clutterItems": (4 - stored) + 1 + tins_open + remaining,
        "sandingScrapsSpawned": sanding[0],
        "sandingScrapsRemaining": sanding[1],
        "sandingBlockOut": sanding[2],
        "msSinceTestPressed": after_test,
    }


def workshop_log(pid: str = "w1", session: str = "ws1", leave: bool = True, end: float = 200_000) -> Log:
    lg = Log("W", pid=pid, session=session)
    lg.log("session_start", module="workshop", seed=1, appVersion="0.0.0", config={})
    lg.log("device_info", userAgent="x", viewportW=1280, viewportH=800, devicePixelRatio=1, pointerType="mouse")
    lg.log("consent_given", consentVersion="v")
    lg.at(100).phase("intro").at(2000).phase("station").log("station_enter", stationId=1)
    lg.at(60_000).log("test_pressed", stationId=1).log("snapshot", **workshop_snapshot(1, "test", 0, 0, 2, 6, 0))
    lg.at(70_000).log("idle_start").at(80_000).log("idle_end")
    if leave:
        lg.at(90_000).log("snapshot", **workshop_snapshot(1, "leave", 3, 2, 1, 2, 30_000)).log("station_leave", stationId=1)
    lg.phase("end")
    return lg.end(end, total=end, active=end - 10_000)


def workshop_full_log(
    pid: str = "w2",
    session: str = "ws2",
    end_snapshot: bool = True,
    commitments: bool = False,
    sanding: bool = False,
    trainset: bool = False,
    planning: str | None = None,
) -> Log:
    """Three stations with walks between them, then the festival (M2). Station s stores s tools."""
    lg = Log("W", pid=pid, session=session)
    config = {"modules": {"planningAids": True}} if planning else {}
    lg.log("session_start", module="workshop", seed=1, appVersion="0.0.0", config=config)
    lg.log("device_info", userAgent="x", viewportW=1280, viewportH=800, devicePixelRatio=1, pointerType="mouse")
    lg.log("consent_given", consentVersion="v")
    lg.at(100).phase("intro")
    # with commitments: each request on arrival (top at station 1, whistle at 2, yoyo at 3);
    # top accepted (made at stations 1 and 2), whistle declined, yoyo accepted (started, not made)
    t = 2000
    for st in (1, 2, 3):
        lg.at(t).phase("station").log("station_enter", stationId=st)
        if commitments:
            rid = ("top", "whistle", "yoyo")[st - 1]
            wait = 500 if st == 1 else 4000
            lg.at(t + 10).log("commitment_offer", requestId=rid, answerOrder="decline_first")
            lg.at(t + 10 + wait).log("commitment_response", requestId=rid, accepted=st != 2)
        if commitments and st == 1:
            lg.at(t + 30_000).log("commitment_step", requestId="top", stationId=1, step=1, toolId="saw")
        if commitments and st == 2:
            lg.at(t + 30_000).log("commitment_step", requestId="top", stationId=2, step=2, toolId="hammer")
            lg.log("commitment_fulfilled", requestId="top", stationId=2)
        if commitments and st == 3:
            lg.at(t + 30_000).log("commitment_step", requestId="yoyo", stationId=3, step=1, toolId="saw")
        if trainset and st == 2:
            # wheels at +10 s, the train set arrives; played with for 30 s; back to building at +45 s
            lg.at(t + 5_000).log("step_complete", stationId=2, step="saw_body", toolId="saw")
            lg.at(t + 10_000).log("step_complete", stationId=2, step="attach_wheels", toolId="screwdriver")
            lg.log("trainset_arrive", stationId=2, afterStep="wheels")
            lg.at(t + 12_000).log("trainset_enter", stationId=2).log("trainset_action", stationId=2, action="go")
            lg.at(t + 42_000).log("trainset_exit", stationId=2, activeMs=30_000, ms=30_000)
            lg.at(t + 45_000).log("tool_pickup", toolId="hammer", stationId=2, **{"from": "hook"})
            lg.log("step_complete", stationId=2, step="fit_chimney", toolId="hammer")
            lg.at(t + 50_000).log("step_complete", stationId=2, step="paint", toolId="brush")
        if trainset and st == 3:
            lg.at(t + 20_000).log("trainset_enter", stationId=3)
            lg.at(t + 30_000).log("trainset_exit", stationId=3, activeMs=10_000, ms=10_000)
        if planning and st == 3:
            # the checklist for 3 s, the blueprint for 2 s, before building; the ridge piece taken
            # before the walls ("early") or only when the roof needs it ("late")
            lg.at(t + 1_000).log("planning_aid_open", aid="checklist", stationId=3)
            lg.at(t + 4_000).log("planning_aid_close", aid="checklist", stationId=3, activeMs=3_000, ms=3_000)
            lg.at(t + 5_000).log("planning_aid_open", aid="blueprint", stationId=3)
            lg.at(t + 7_000).log("planning_aid_close", aid="blueprint", stationId=3, activeMs=2_000, ms=2_000)
            if planning == "early":
                lg.at(t + 8_000).log("ridge_move", stationId=3, **{"from": "sill", "to": "bench"})
            lg.at(t + 10_000).log("step_complete", stationId=3, step="saw_walls", toolId="saw")
            lg.at(t + 15_000).log("step_complete", stationId=3, step="assemble_walls", toolId="clamp")
            if planning == "late":
                lg.at(t + 18_000).log("ridge_move", stationId=3, **{"from": "sill", "to": "floor"})
            lg.at(t + 20_000).log("step_complete", stationId=3, step="fit_roof", toolId="hammer")
        if sanding:
            # the cue at every station; sanding at stations 1 (12 strokes, 2 scraps) and 3 (3 strokes)
            lg.at(t + 40_000).log("sanding_cue", stationId=st)
            if st in (1, 3):
                n = 12 if st == 1 else 3
                lg.at(t + 41_000).log("tool_pickup", toolId="sanding_block", stationId=st, **{"from": "hook"})
                lg.at(t + 42_000).log("sanding_stroke", stationId=st, strokes=n - 2)
                if st == 1:
                    lg.log("scrap_spawn", stationId=st, count=2, source="sanding")
                lg.at(t + 45_000).log("sanding_stroke", stationId=st, strokes=2)
                lg.log("tool_drop", toolId="sanding_block", stationId=st, to="bench", homeHook=False)
        lg.at(t + 60_000).log("test_pressed", stationId=st).log("snapshot", **workshop_snapshot(st, "test", 0, 0, 2, 6, 0))
        # with sanding: station 1 leaves 1 of its 2 sanding scraps and the block on the bench; station 3 the block
        left_sanding = {1: (2, 1, True), 3: (0, 0, True)}.get(st, (0, 0, False)) if sanding else (0, 0, False)
        lg.at(t + 70_000).log(
            "snapshot", **workshop_snapshot(st, "leave", st, 0, 2 - (st == 3) * 2, 6, 10_000, left_sanding)
        ).log("station_leave", stationId=st)
        if st < 3:
            lg.phase("walk")
        t += 75_000
    lg.at(t).phase("festival")
    if end_snapshot:
        lg.log("snapshot", **workshop_snapshot(3, "end", 3, 0, 0, 6, 11_500))
    lg.log("festival_start", fulfilledRequests=["top"] if commitments else [])
    lg.at(t + 12_000).phase("end")
    return lg.end(t + 13_000, total=t + 13_000, active=t + 13_000)


class ModuleSplitTest(unittest.TestCase):
    def test_sessions_are_split_by_module_and_a_missing_module_is_museum(self):
        museum = Log("C", pid="m1", session="ms1").start()  # session_start without "module" (older logs)
        museum.at(2000).phase("museum").at(3000).log("open_confirm", confirmed=True)
        museum_open(museum, [None] * 6, [])
        museum.end(70_000)
        events = museum.events + workshop_log().events
        self.assertEqual(cm.session_modules(events), {"ms1": "museum", "ws1": "workshop"})
        m = cm.compute_module_metrics(events, "museum", make_manifest())
        w = cm.compute_module_metrics(events, "workshop")
        self.assertEqual(list(m["participant_id"]), ["m1"])
        self.assertEqual(list(w["participant_id"]), ["w1"])
        # the default museum table is unchanged by workshop sessions in the same files
        self.assertEqual(list(cm.compute_metrics(events, make_manifest())["participant_id"]), ["m1"])

    def test_workshop_station_residue_from_the_leave_snapshot(self):
        r = row(cm.compute_module_metrics(workshop_log().events, "workshop"), "w1")
        self.assertEqual(r["mode"], "W")
        self.assertAlmostEqual(r["tool_return_rate_s1"], 0.75)
        self.assertAlmostEqual(r["home_hook_rate_s1"], 0.5)
        self.assertAlmostEqual(r["tins_closed_rate_s1"], 0.5)
        self.assertAlmostEqual(r["scrap_clearance_s1"], 1 - 2 / 6)
        self.assertEqual(r["extra_tools_out_s1"], 1)
        self.assertEqual(r["clutter_items_s1"], 1 + 1 + 1 + 2)
        self.assertEqual(r["ms_after_test_s1"], 30_000)
        self.assertAlmostEqual(r["active_ms_after_test_s1"], 30_000 - 10_000)  # 10 s idle after the test
        self.assertTrue(math.isnan(r["tool_return_rate_s2"]))  # this log stops after station 1
        self.assertEqual(r["quality_flags"], "")

    def test_workshop_three_stations_per_station_and_mean(self):
        r = row(cm.compute_module_metrics(workshop_full_log().events, "workshop"), "w2")
        self.assertEqual([r[f"tool_return_rate_s{s}"] for s in (1, 2, 3)], [0.25, 0.5, 0.75])
        self.assertAlmostEqual(r["tool_return_rate_mean"], 0.5)
        self.assertAlmostEqual(r["tins_closed_rate_mean"], (0 + 0 + 1) / 3)
        self.assertAlmostEqual(r["scrap_clearance_mean"], 0)
        self.assertEqual(r["ms_after_test_mean"], 10_000)
        for var in cm.WORKSHOP_STATION_VARS:
            self.assertIn(var + "_mean", r)
        self.assertEqual(r["n_stations_left"], 3)
        self.assertEqual(r["festival_reached"], 1)
        self.assertEqual(r["quality_flags"], "")

    def test_workshop_commitments_accepting_and_fulfilling_kept_apart(self):
        r = row(cm.compute_module_metrics(workshop_full_log(commitments=True).events, "workshop"), "w2")
        self.assertEqual(r["n_offered"], 3)
        self.assertEqual(r["n_accepted"], 2)
        self.assertAlmostEqual(r["accept_rate"], 2 / 3)
        self.assertEqual(r["n_fulfilled"], 1)
        self.assertEqual(r["n_started"], 2)
        self.assertAlmostEqual(r["fulfil_rate_accepted"], 0.5)
        # top: offered on arrival at station 1, "Sure" at 2.51 s, made at station 2 (t = 77 s + 30 s)
        self.assertAlmostEqual(r["fulfil_latency_ms"], 107_000 - 2_510)
        self.assertAlmostEqual(r["response_ms"], (500 + 4_000 + 4_000) / 3)
        self.assertEqual(r["answer_order_accept_first"], 0)  # "Sorry, not this time" was on the left
        self.assertEqual((r["accepted_top"], r["accepted_whistle"], r["accepted_yoyo"]), (1, 0, 1))
        self.assertEqual(r["fulfilled_top"], 1)
        self.assertTrue(math.isnan(r["fulfilled_whistle"]))  # declined: not a fulfilment opportunity
        self.assertEqual(r["fulfilled_yoyo"], 0)
        self.assertEqual(r["quality_flags"], "")

    def test_workshop_sanding_per_station_and_mean(self):
        r = row(cm.compute_module_metrics(workshop_full_log(sanding=True).events, "workshop"), "w2")
        self.assertEqual([r[f"sanding_strokes_s{s}"] for s in (1, 2, 3)], [12, 0, 3])
        self.assertEqual([r[f"sanding_any_s{s}"] for s in (1, 2, 3)], [1, 0, 1])
        self.assertAlmostEqual(r["sanding_strokes_mean"], 5)
        self.assertEqual([r[f"sanding_active_ms_s{s}"] for s in (1, 2, 3)], [4000, 0, 4000])
        self.assertEqual(r["sanding_active_ms_total"], 8000)
        self.assertEqual([r[f"sanding_scraps_s{s}"] for s in (1, 2, 3)], [2, 0, 0])
        # reported apart from the residue, which counts the saw's scraps and the extra tool only
        self.assertEqual([r[f"sanding_scraps_remaining_s{s}"] for s in (1, 2, 3)], [1, 0, 0])
        self.assertEqual([r[f"sanding_block_out_s{s}"] for s in (1, 2, 3)], [1, 0, 1])
        self.assertEqual([r[f"scrap_clearance_s{s}"] for s in (1, 2, 3)], [0, 0, 0])
        self.assertEqual([r[f"extra_tools_out_s{s}"] for s in (1, 2, 3)], [1, 1, 1])
        self.assertEqual(r["quality_flags"], "")

    def test_workshop_without_the_sanding_cue_sanding_is_missing_not_zero(self):
        r = row(cm.compute_module_metrics(workshop_full_log().events, "workshop"), "w2")
        for col in ("sanding_strokes_s1", "sanding_any_mean", "sanding_active_ms_total", "sanding_scraps_s3", "sanding_scraps_remaining_s1", "sanding_block_out_mean"):
            self.assertTrue(math.isnan(r[col]), col)

    def test_workshop_trainset_window_and_totals(self):
        r = row(cm.compute_module_metrics(workshop_full_log(trainset=True).events, "workshop"), "w2")
        # arrival at 87 s; window 180 s (default): both visits (30 s at station 2, 10 s at station 3) fall in it
        self.assertEqual(r["trainset_ms_window"], 40_000)
        self.assertEqual(r["trainset_active_ms_window"], 40_000)
        self.assertEqual(r["trainset_entered_in_window"], 1)
        self.assertEqual(r["ms_to_first_trainset"], 2_000)
        self.assertEqual(r["ms_to_return_to_build"], 35_000)
        self.assertEqual(r["project_completed_in_window"], 1)
        # the session ends at 240 s, before the window does (267 s)
        self.assertEqual(r["trainset_window_truncated"], 1)
        self.assertEqual((r["trainset_visits"], r["trainset_actions"]), (2, 1))
        self.assertEqual((r["trainset_active_ms_s2"], r["trainset_active_ms_s3"]), (30_000, 10_000))
        self.assertEqual(r["quality_flags"], "")

    def test_workshop_trainset_window_comes_from_the_config(self):
        lg = workshop_full_log(trainset=True)
        lg.events[0]["payload"]["config"] = {"disciplineWindowMs": 20_000}
        r = row(cm.compute_module_metrics(lg.events, "workshop"), "w2")
        # window 87-107 s: 18 s of the first visit (89-107 s); the locomotive was finished after it
        self.assertEqual(r["trainset_ms_window"], 18_000)
        self.assertEqual(r["project_completed_in_window"], 0)
        self.assertEqual(r["trainset_window_truncated"], 0)
        self.assertEqual(r["trainset_ms_total"], 40_000)

    def test_workshop_without_the_train_set_its_columns_are_missing(self):
        r = row(cm.compute_module_metrics(workshop_full_log().events, "workshop"), "w2")
        for col in ("trainset_ms_window", "ms_to_return_to_build", "project_completed_in_window", "trainset_visits"):
            self.assertTrue(math.isnan(r[col]), col)

    def test_workshop_planning_aids_kept_apart_and_ridge_timing(self):
        early = row(cm.compute_module_metrics(workshop_full_log(planning="early").events, "workshop"), "w2")
        self.assertEqual((early["checklist_opened"], early["checklist_opens"], early["checklist_ms"]), (1, 1, 3_000))
        self.assertEqual((early["blueprint_opened"], early["blueprint_ms"], early["blueprint_active_ms"]), (1, 2_000, 2_000))
        self.assertEqual(early["aid_opened_before_building"], 1)
        self.assertEqual(early["fetched_ridge_before_walls"], 1)
        self.assertEqual(early["ms_to_ridge_fetch"], 8_000)
        late = row(cm.compute_module_metrics(workshop_full_log(planning="late").events, "workshop"), "w2")
        self.assertEqual(late["fetched_ridge_before_walls"], 0)
        self.assertEqual(late["ms_to_ridge_fetch"], 18_000)
        self.assertEqual(late["quality_flags"], "")

    def test_workshop_tidy_before_test_build_time_and_paint(self):
        lg = Log("W", pid="w3", session="ws3")
        lg.log("session_start", module="workshop", seed=1, appVersion="0.0.0", config={})
        lg.log("consent_given", consentVersion="v")
        lg.at(1000).phase("station").log("station_enter", stationId=1)
        # before Test: a tool on a hook and a tin closed (2); after: 3 scraps swept and a tin closed (4)
        lg.at(5000).log("tool_drop", toolId="saw", stationId=1, to="hook", homeHook=True)
        lg.at(6000).log("tool_drop", toolId="hammer", stationId=1, to="bench", homeHook=False)
        lg.at(7000).log("tin_toggle", tin="fasteners", stationId=1, open=False)
        lg.at(8000).log("tin_toggle", tin="paint", stationId=1, open=True)
        lg.log("paint_choice", stationId=1, part="hull", color="red")
        lg.log("paint_choice", stationId=1, part="hull", color="blue")
        lg.log("paint_choice", stationId=1, part="sail", color="blue")
        lg.at(31_000).log("test_pressed", stationId=1)
        lg.at(40_000).log("scrap_clear", stationId=1, count=3, method="sweep")
        lg.log("tin_toggle", tin="paint", stationId=1, open=False)
        lg.at(45_000).log("station_leave", stationId=1)
        lg.end(46_000)
        r = row(cm.compute_module_metrics(lg.events, "workshop"), "w3")
        self.assertAlmostEqual(r["tidy_before_test_s1"], 2 / 6)
        self.assertEqual(r["tidy_before_test_mean"], r["tidy_before_test_s1"])
        self.assertTrue(math.isnan(r["tidy_before_test_s2"]))
        self.assertEqual(r["build_active_ms_s1"], 30_000)
        self.assertEqual(r["build_active_ms_total"], 30_000)
        self.assertEqual(r["build_active_ms_excl_trainset_s1"], 30_000)  # no train set: the same
        self.assertEqual((r["paint_variety"], r["paint_changes"]), (1, 1))

    def test_workshop_without_planning_aids_their_columns_are_missing(self):
        r = row(cm.compute_module_metrics(workshop_full_log().events, "workshop"), "w2")
        for col in cm.PLANNING_COLS:
            self.assertTrue(math.isnan(r[col]), col)

    def test_workshop_without_offers_dutifulness_is_missing_not_zero(self):
        r = row(cm.compute_module_metrics(workshop_full_log().events, "workshop"), "w2")
        for col in ("n_offered", "n_accepted", "n_fulfilled", "fulfil_rate_accepted", "accepted_top", "fulfilled_top", "answer_order_accept_first"):
            self.assertTrue(math.isnan(r[col]), col)

    def test_workshop_mean_skips_stations_not_left(self):
        r = row(cm.compute_module_metrics(workshop_log().events, "workshop"), "w1")
        self.assertAlmostEqual(r["tool_return_rate_mean"], 0.75)  # station 1 only
        self.assertEqual(r["n_stations_left"], 1)
        self.assertEqual(r["festival_reached"], 0)

    def test_workshop_flags_a_festival_without_the_end_snapshot(self):
        r = row(cm.compute_module_metrics(workshop_full_log(end_snapshot=False).events, "workshop"), "w2")
        self.assertEqual(r["quality_flags"], cm.FLAG_MISSING_SNAPSHOTS)

    def test_workshop_flags_missing_snapshots_and_short_sessions(self):
        r = row(cm.compute_module_metrics(workshop_log(leave=False, end=110_000).events, "workshop"), "w1")
        self.assertTrue(math.isnan(r["tool_return_rate_s1"]))
        self.assertEqual(r["quality_flags"].split(";"), [cm.FLAG_SHORT, cm.FLAG_MISSING_SNAPSHOTS])

    def test_workshop_short_session_is_under_two_minutes(self):
        self.assertEqual(cm.WORKSHOP_SHORT_SESSION_MS, 120_000)
        for end, flagged in ((119_000, True), (120_000, False), (150_000, False)):
            r = row(cm.compute_module_metrics(workshop_log(end=end).events, "workshop"), "w1")
            self.assertEqual(cm.FLAG_SHORT in r["quality_flags"].split(";"), flagged, end)
        # a flag is for review: the row and its measures are still computed
        self.assertEqual(r["tool_return_rate_s1"], 0.75)

    def test_workshop_build_time_without_the_train_set(self):
        r = row(cm.compute_module_metrics(workshop_full_log(trainset=True).events, "workshop"), "w2")
        # each station: 60 s from arriving to Test; 30 s at the train set at station 2, 10 s at station 3
        self.assertEqual([r[f"build_active_ms_s{s}"] for s in (1, 2, 3)], [60_000, 60_000, 60_000])
        self.assertEqual([r[f"build_active_ms_excl_trainset_s{s}"] for s in (1, 2, 3)], [60_000, 30_000, 50_000])
        self.assertEqual(r["build_active_ms_excl_trainset_total"], 140_000)
        self.assertAlmostEqual(r["build_active_ms_excl_trainset_mean"], 140_000 / 3)
        self.assertEqual(r["build_active_ms_total"], 180_000)

    def test_workshop_tidying_before_test_leaves_sanding_out(self):
        lg = Log("W", pid="w4", session="ws4")
        lg.log("session_start", module="workshop", seed=1, appVersion="0.0.0", config={})
        lg.log("consent_given", consentVersion="v")
        lg.at(1000).phase("station").log("station_enter", stationId=1)
        lg.at(5000).log("tool_drop", toolId="saw", stationId=1, to="hook", homeHook=True)
        lg.at(6000).log("tool_drop", toolId="sanding_block", stationId=1, to="hook", homeHook=True)
        lg.at(7000).log("scrap_clear", stationId=1, count=3, method="sweep", sanding=2)
        lg.at(31_000).log("test_pressed", stationId=1)
        lg.at(40_000).log("scrap_clear", stationId=1, count=2, method="sweep", sanding=0)
        lg.at(45_000).log("station_leave", stationId=1)
        lg.end(46_000)
        r = row(cm.compute_module_metrics(lg.events, "workshop"), "w4")
        self.assertAlmostEqual(r["tidy_before_test_s1"], 2 / 4)  # the saw and one saw scrap before; two after

    def test_cli_module_option(self):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "w.ndjson"
            f.write_text("\n".join(json.dumps(e) for e in workshop_log().events) + "\n", encoding="utf-8")
            out = Path(d) / "out.csv"
            err = io.StringIO()
            with redirect_stderr(err):
                self.assertEqual(cm.main([str(f), "--module", "workshop", "-o", str(out)]), 0)
            self.assertEqual(len(pd.read_csv(out)), 1)
            self.assertIn("1 workshop participants", err.getvalue())
            with redirect_stderr(err):
                cm.main([str(f), "-o", str(out)])
            self.assertIn("1 workshop session(s) not in this table", err.getvalue())


def festival_day1_log(pid: str = "f1", session: str = "fs1", social: bool = True, time_scale: float = 1, finale: bool = True, deferred_ms: int = 25_000) -> Log:
    """A day 1 afternoon: one attraction run (switched to the free spot when social), a quiet
    scene left at the bell, three invitations, three decisions, the bell and the sunset."""
    lg = Log("F", pid=pid, session=session)
    lg.log("session_start", module="festival", day=1, seed=1, appVersion="0.0.0", config={"timeScale": time_scale})
    lg.log("device_info", userAgent="x", viewportW=1280, viewportH=800, devicePixelRatio=1, pointerType="mouse")
    lg.log("consent_given", consentVersion="v")
    lg.at(100).phase("intro").log("day_start", day=1, spotOrder=["solo", "group", "companion"], profile="customized")
    lg.at(200).phase("customize").at(5_000).log("boat_customize", boatColor="teal", lanternColor="amber", sail="classic", ms=4_800, changes=2)
    lg.phase("afternoon").log("dock_arrive", dockId="square")
    for k in range(5):
        lg.at(6_000 + k * 1_000).log("position_sample", x=0.5, y=0.3, nearestVillagerDist=0.1, villagersWithinR=1 if k < 2 else 0)
    cfg = "group" if social else "solo"
    lg.at(20_000).log("activity_spot_choose", activityId="picnic", configuration=cfg, occupantsIds=["picnic_2"] if social else [], midActivity=False)
    lg.log("opportunity_encountered", opportunityId="contact:aki:picnic:1", kind="contact_initiation", context={})
    if social:
        lg.at(30_000).log("activity_spot_choose", activityId="picnic", configuration="solo", occupantsIds=[], midActivity=True)
        lg.log("contact_initiate", villagerId="aki", activityId="picnic").log("companion_join", villagerId="aki", by="player")
    lg.at(80_000).log("activity_complete", activityId="picnic", configuration=cfg, durationMs=60_000, activeMs=60_000, switched=social)
    for k, at in enumerate((90_000, 330_000, 480_000)):
        lg.at(at).log("invitation_offer", inviteId=k + 1, villagerId="bea", buttonOrder="accept_first", deferredMs=0, where="map")
        lg.at(at + 1_500).log("invitation_response", inviteId=k + 1, accepted=social, latencyMs=1_500)
    for k, at in enumerate((210_000, 390_000, 540_000)):
        lg.at(at).log(
            "group_decision_offer",
            decisionId=k + 1,
            villagerIds=["cal", "dina"],
            pair=["boat_pond", "picnic"],
            options=["boat_pond", "picnic"],
            fallback=False,
            deferredMs=deferred_ms if k == 2 else 0,
            where="map",
        )
        lg.at(at + 2_000).log("group_decision_response", decisionId=k + 1, choice="suggestA" if social and k < 2 else "none", destination="boat_pond", latencyMs=2_000)
        lg.at(at + 60_000).log("group_follow", decisionId=k + 1, followed=social and k == 0)
    lg.at(250_000).log("dock_arrive", dockId="lily_pond")
    lg.at(270_000).log("gathering_offer", deferredMs=0, where="activity", order=["group", "alone", "continued"])
    lg.at(271_000).log("gathering_response", joined="group" if social else "alone", latencyMs=1_000)
    lg.log("activity_leave", sceneId="lily_pond", configuration="solo", durationMs=21_000, activeMs=21_000, switched=False, stepIndex=3, reason="gathering")
    lg.at(600_000).phase("finale").log("finale_offer", deferredMs=0, where="map", order=["crowd", "quiet"])
    if finale:
        lg.at(610_000).log("finale_position", position="crowd" if social else "quiet", dockId="square" if social else "lily_pond", distanceToCrowd=0 if social else 0.26, latencyMs=2_000)
    lg.at(670_000).phase("end")
    return lg.end(670_000, total=670_000, active=670_000)


SVO_PUBLISHED = {
    1: ([85] * 9, [85, 76, 68, 59, 50, 41, 33, 24, 15]),
    2: ([85, 87, 89, 91, 93, 94, 96, 98, 100], [15, 19, 24, 28, 33, 37, 41, 46, 50]),
    3: ([50, 54, 59, 63, 68, 72, 76, 81, 85], [100, 98, 96, 94, 93, 91, 89, 87, 85]),
    4: ([50, 54, 59, 63, 68, 72, 76, 81, 85], [100, 89, 79, 68, 58, 47, 36, 26, 15]),
    5: ([100, 94, 88, 81, 75, 69, 63, 56, 50], [50, 56, 63, 69, 75, 81, 88, 94, 100]),
    6: ([100, 98, 96, 94, 93, 91, 89, 87, 85], [50, 54, 59, 63, 68, 72, 76, 81, 85]),
}


DELIVERY_MENU_1 = [
    {"crateId": "m01-far", "beneficiary": "other", "distance": "far", "tokens": 12, "dockId": "lily_pond"},
    {"crateId": "m01-near", "beneficiary": "self", "distance": "near", "tokens": 5, "dockId": "lanterns"},
    {"crateId": "m01-canal", "beneficiary": "self", "distance": "canal", "tokens": 8, "dockId": "painting"},
]
DELIVERY_MENU_2 = [
    {"crateId": "m02-near", "beneficiary": "other", "distance": "near", "tokens": 8, "dockId": "music"},
    {"crateId": "m02-canal", "beneficiary": "self", "distance": "canal", "tokens": 12, "dockId": "willow_bend"},
    {"crateId": "m02-far", "beneficiary": "other", "distance": "far", "tokens": 5, "dockId": "boat_pond"},
]


def log_deliveries(lg: Log, picks: list[str], t0: float = 70_000, sunset: float = 0) -> Log:
    """Phase C: menu k (1, 2, then 1 again as menu 3) answered with picks[k] (a crate's distance,
    or "rest"); every delivered crate lights its dock; the last crate is delivered at sunset (at
    `sunset` if later than the last trip)."""
    lg.at(t0).phase("delivery").log("phase_start", phase="delivery").log("dock_arrive", dockId="railway")
    t = t0
    for k, pick in enumerate(picks):
        menu_id = k + 1
        crates = [dict(c, crateId=f"m{menu_id:02d}-{c['distance']}") for c in (DELIVERY_MENU_1 if k % 2 == 0 else DELIVERY_MENU_2)]
        lg.at(t).log("delivery_menu_shown", menuId=menu_id, crates=crates)
        t += 3_000
        pos = None if pick == "rest" else next(i for i, c in enumerate(crates) if c["distance"] == pick)
        lg.at(t).log("delivery_choice", menuId=menu_id, choice="rest" if pos is None else crates[pos]["crateId"], position=pos, latencyMs=3_000)
        if pos is None:
            t += 30_000
            lg.at(t).log("delivery_rest_end", menuId=menu_id, durationMs=30_000, bySunset=False)
            continue
        c = crates[pos]
        last = k == len(picks) - 1
        t += 10_000 if last else 20_000
        lg.at(t).log(
            "delivery_complete",
            crateId=c["crateId"],
            menuId=menu_id,
            beneficiary=c["beneficiary"],
            distance=c["distance"],
            tokens=c["tokens"],
            tripMs=10_000 if last else 20_000,
            auto=last,
        )
        lg.log("canal_lit", dockId=c["dockId"], crateId=c["crateId"])
        t += 20_000
    lg.at(max(t, sunset)).phase("parade")
    return lg


def festival_day2_log(
    pid: str = "f1",
    session: str = "fd2",
    picks: dict[int, int] | None = None,
    items: int = 6,
    summary: bool = True,
    deliveries: list[str] | None = None,
    wall: str = "2026-01-01T10:00:00.000Z",
) -> Log:
    """Day 2 up to the summary: the six manifests answered with `picks` (data-file option index),
    then the deliveries (see log_deliveries)."""
    picks = picks or {k: 0 for k in range(1, 7)}
    lg = Log("F", pid=pid, session=session, start_wall=wall)
    lg.log("session_start", module="festival", day=2, seed=1, appVersion="0.0.0", config={})
    lg.at(100).phase("intro").log("day_start", day=2, spotOrder=["solo", "group", "companion"], profile="loaded")
    lg.at(1_000).phase("disclosure").at(5_000).phase("dock")
    log_svo(lg, picks, items)
    if deliveries:
        log_deliveries(lg, deliveries)
    end = max(80_000.0, lg.t + 10_000)
    if summary:
        lg.at(end - 10_000).phase("summary").log("bonus_summary", selfTokens=100, otherTokens=50)
    lg.at(end).phase("end")
    return lg.end(end, total=end, active=end)


def log_svo(lg: Log, picks: dict[int, int], items: int, t0: float = 5_000) -> Log:
    """The six SVO items in a fixed order (3, 1, 6, 2, 5, 4; even items reversed), answered with
    `picks` (data-file option index); item 6 is paid."""
    order = [3, 1, 6, 2, 5, 4]
    for k, item in enumerate(order[:items]):
        selves, others = SVO_PUBLISHED[item]
        reversed_ = item % 2 == 0
        opts = [{"self": a, "other": b} for a, b in zip(selves, others)]
        shown = list(reversed(opts)) if reversed_ else opts
        lg.at(t0 + k * 10_000).log("svo_item_shown", item=item, order=k + 1, direction="reversed" if reversed_ else "forward", options=shown)
        i = picks[item]
        lg.at(t0 + k * 10_000 + 4_000).logd(
            "svo_item_answer",
            {
                "item": item,
                "order": k + 1,
                "direction": "reversed" if reversed_ else "forward",
                "optionIndex": 8 - i if reversed_ else i,
                "itemOptionIndex": i,
                "self": selves[i],
                "other": others[i],
                "changes": 1,
                "latencyMs": 4_000,
            },
        )
    if items == 6:
        paid = 6
        lg.logd("svo_paid_item", {"item": paid, "self": SVO_PUBLISHED[paid][0][picks[paid]], "other": SVO_PUBLISHED[paid][1][picks[paid]]})
    return lg


def log_lantern_making(lg: Log, social: bool, deferred_ms: int, t0: float = 6_000) -> Log:
    """Phase A of Lantern Night (9 min from t0): a picnic run (switched to the free spot when
    social), then the group's destination (social, decision 1 followed) or the lily pond (solo),
    the float test, three invitations and three decisions; the bell finishes the lantern (2 made)."""
    lg.at(t0).phase("making").log("phase_start", phase="making", spotOrder=["solo", "group", "companion"])
    lg.log("dock_arrive", dockId="square")
    for k in range(5):
        lg.at(t0 + k * 1_000).log("position_sample", x=0.5, y=0.3, nearestVillagerDist=0.1, villagersWithinR=1 if k < 2 else 0)
    cfg = "group" if social else "solo"
    lg.at(20_000).log("activity_spot_choose", activityId="picnic", configuration=cfg, occupantsIds=["picnic_2"] if social else [], midActivity=False)
    lg.log("opportunity_encountered", opportunityId="contact:aki:picnic:1", kind="contact_initiation", context={})
    if social:
        lg.at(30_000).log("activity_spot_choose", activityId="picnic", configuration="solo", occupantsIds=[], midActivity=True)
        lg.log("contact_initiate", villagerId="aki", activityId="picnic").log("companion_join", villagerId="aki", by="player")
    lg.at(80_000).log("activity_complete", activityId="picnic", configuration=cfg, durationMs=60_000, activeMs=60_000, switched=social)
    lg.log("lantern_piece", sourceId="picnic", sourceType="attraction", configuration=cfg, pieceIndex=1, isNew=True)
    for k, at in enumerate((66_000, 261_000, 396_000)):
        lg.at(at + (500 if k == 0 else 0)).log("invitation_offer", inviteId=k + 1, villagerId="bea", buttonOrder="accept_first", deferredMs=0, where="map")
        lg.at(at + 1_500).log("invitation_response", inviteId=k + 1, accepted=social, latencyMs=1_000 if k == 0 else 1_500)
    for k, at in enumerate((126_000, 321_000, 456_000)):
        lg.at(at).log(
            "group_decision_offer",
            decisionId=k + 1,
            villagerIds=["cal", "dina"],
            pair=["boat_pond", "picnic"] if k < 2 else ["lanterns", "painting"],
            options=["boat_pond", "picnic"] if k < 2 else ["lanterns", "painting"],
            fallback=k == 2,
            bothUseful=k < 2,
            deferredMs=deferred_ms if k == 2 else 0,
            where="map",
        )
        lg.at(at + 2_000).log("group_decision_response", decisionId=k + 1, choice="suggestA" if social and k < 2 else "none", destination="boat_pond" if k < 2 else "lanterns", latencyMs=2_000)
        lg.at(at + 10_000).log("group_follow", decisionId=k + 1, followed=social and k == 0)
    if social:  # the group's destination: a piece the player did not choose the source of
        lg.at(140_000).log("activity_spot_choose", activityId="boat_pond", configuration="group", occupantsIds=["cal", "dina"], midActivity=False)
        lg.at(200_000).log("activity_complete", activityId="boat_pond", configuration="group", durationMs=60_000, activeMs=60_000, switched=False)
        lg.log("lantern_piece", sourceId="boat_pond", sourceType="attraction", configuration="group", pieceIndex=2, isNew=True)
    else:
        lg.at(140_000).log("dock_arrive", dockId="lily_pond")
        lg.at(200_000).log("quiet_complete", dockId="lily_pond", durationMs=60_000, activeMs=60_000)
        lg.log("lantern_piece", sourceId="lily_pond", sourceType="quiet", configuration="solo", pieceIndex=2, isNew=True)
    lg.at(201_000).log("float_test_offer", deferredMs=0, where="map", buttonOrder="social_first")
    lg.log("opportunity_encountered", opportunityId="float_test", kind="float_test", context={})
    lg.at(203_000).log("float_test_response", choice="group" if social else "alone", latencyMs=2_000, buttonOrder="social_first")
    lg.at(t0 + 540_000).log("making_end", deferredMs=0, where="map")
    lg.log("lantern_complete", pieces=4, autoCompleted=2)
    return lg


def lantern_night_log(
    pid: str = "f1",
    session: str = "fs1",
    social: bool = True,
    time_scale: float = 1,
    deferred_ms: int = 25_000,
    picks: dict[int, int] | None = None,
    deliveries: list[str] | None = None,
    finale: bool = True,
    wall: str = "2026-01-01T10:00:00.000Z",
) -> Log:
    """A whole Lantern Night session: customize, phase A (log_lantern_making), the treasurer's six
    choices, phase C (5 min; deliveries as in log_deliveries) and the parade finale."""
    lg = Log("F", pid=pid, session=session, start_wall=wall)
    lg.log("session_start", module="festival", seed=1, appVersion="0.0.0", config={"timeScale": time_scale})
    lg.log("device_info", userAgent="x", viewportW=1280, viewportH=800, devicePixelRatio=1, pointerType="mouse")
    lg.log("consent_given", consentVersion="v")
    lg.at(100).phase("intro")
    lg.at(200).phase("customize").log("phase_start", phase="customize")
    lg.at(5_000).log("boat_customize", boatColor="teal", lanternColor="amber", sail="classic", ms=4_800, changes=2)
    log_lantern_making(lg, social, deferred_ms)
    lg.at(546_000).phase("treasurer").log("phase_start", phase="treasurer")
    log_svo(lg, picks or {k: 0 for k in range(1, 7)}, 6, t0=555_000)
    log_deliveries(lg, deliveries or ["near", "rest", "far"], t0=620_000, sunset=920_000)
    lg.log("phase_start", phase="parade")
    if finale:
        lg.at(922_000).log("finale_position", position="flotilla" if social else "quiet_bank", latencyMs=2_000, buttonOrder="solo_first")
    lg.at(990_000).phase("summary").log("bonus_summary", selfTokens=100, otherTokens=50)
    lg.at(1_000_000).phase("end")
    return lg.end(1_000_000, total=1_000_000, active=1_000_000)


class LanternNightTest(unittest.TestCase):
    def test_social_session(self):
        r = row(cm.compute_module_metrics(lantern_night_log().events, "festival"), "f1")
        self.assertEqual(r["activity_starts"], 2)
        self.assertEqual(r["company_seeking"], 1.0)
        self.assertEqual(r["n_moves_to_free_spot"], 1)
        self.assertEqual(r["contact_initiation"], 1.0)
        self.assertEqual(r["invitation_acceptance"], 1.0)
        self.assertAlmostEqual(r["speaking_up"], 2 / 3)
        self.assertAlmostEqual(r["group_follow_rate"], 1 / 3)
        self.assertEqual(r["float_test_group"], 1)
        self.assertEqual(r["float_test_button_order"], "social_first")
        self.assertEqual(r["finale_flotilla"], 1)
        self.assertEqual(r["finale_button_order"], "solo_first")
        self.assertAlmostEqual(r["time_near_others"], 0.4)
        # picnic: 10 s at the group spot, then 50 s at the free spot; the boat pond 60 s with the group
        self.assertEqual(r["active_ms_social"], 70_000)
        self.assertEqual(r["active_ms_solo"], 50_000)
        self.assertEqual(r["active_ms_quiet"], 0)
        # pieces: picnic (chosen), the boat pond (the group's destination, not chosen)
        self.assertEqual(r["pieces_made"], 2)
        self.assertEqual(r["pieces_from_group_destination"], 1)
        self.assertEqual(r["quiet_source_share"], 0.0)
        self.assertEqual(r["lantern_auto_completed"], 2)
        self.assertEqual(r["stalls_visited"], 2)
        self.assertEqual((r["decision1_both_useful"], r["decision2_both_useful"], r["decision3_both_useful"]), (1, 1, 0))
        self.assertEqual(r["moments_encountered"], 7)
        self.assertEqual(r["making_active_ms"], 540_000)
        self.assertEqual(r["delivery_active_ms"], 300_000)
        self.assertEqual(r["button_order"], "accept_first")
        self.assertEqual(r["customize_ms"], 4_800)
        self.assertEqual(r["spot_order"], "solo,group,companion")
        self.assertEqual(r["svo_n_items"], 6)
        self.assertEqual(r["canal_lit_n"], 2)
        self.assertEqual(r["quality_flags"], "moment_late")  # decision 3 waited 25 s

    def test_solo_session(self):
        r = row(cm.compute_module_metrics(lantern_night_log(social=False).events, "festival"), "f1")
        self.assertEqual(r["company_seeking"], 0.0)
        self.assertEqual(r["contact_initiation"], 0.0)  # one opportunity, not taken
        self.assertEqual(r["invitation_acceptance"], 0.0)
        self.assertEqual(r["speaking_up"], 0.0)
        self.assertEqual(r["float_test_group"], 0)
        self.assertEqual(r["finale_flotilla"], 0)
        self.assertEqual(r["active_ms_solo"], 60_000)
        self.assertEqual(r["active_ms_quiet"], 60_000)
        self.assertEqual(r["active_ms_social"], 0)
        # pieces: the picnic and the lily pond, both chosen: half from a quiet spot
        self.assertEqual(r["pieces_from_group_destination"], 0)
        self.assertEqual(r["quiet_source_share"], 0.5)
        self.assertEqual(r["stalls_visited"], 1)

    def test_moment_shown_at_the_pause_cap_is_not_late(self):
        # mid-step, a moment waits at most 20 s and is then shown: timer jitter is not lateness
        r = row(cm.compute_module_metrics(lantern_night_log(deferred_ms=20_040).events, "festival"), "f1")
        self.assertEqual(r["quality_flags"], "")

    def test_flags(self):
        r = row(cm.compute_module_metrics(lantern_night_log(time_scale=6, deferred_ms=0).events, "festival"), "f1")
        # at a development speed the phase lengths count in the participant's own time
        self.assertEqual(r["quality_flags"], "time_scaled")
        two = lantern_night_log(deferred_ms=0).events + lantern_night_log(session="fs2", deferred_ms=0).events
        r = row(cm.compute_module_metrics(two, "festival"), "f1")
        self.assertIn("multiple_sessions", r["quality_flags"].split(";"))

    def test_a_session_left_early(self):
        lg = Log("F", pid="f9", session="fs9")
        lg.log("session_start", module="festival", seed=1, appVersion="0.0.0", config={})
        lg.at(1_000).phase("making").log("phase_start", phase="making", spotOrder=["solo", "group", "companion"])
        lg.at(66_000).log("invitation_offer", inviteId=1, villagerId="bea", buttonOrder="accept_first", deferredMs=0, where="map")
        r = row(cm.compute_module_metrics(lg.at(70_000).events, "festival"), "f9")
        for col in ("company_seeking", "contact_initiation", "invitation_acceptance", "speaking_up", "group_follow_rate", "float_test_group", "finale_flotilla", "quiet_source_share"):
            self.assertTrue(math.isnan(r[col]), col)
        self.assertEqual(
            set(r["quality_flags"].split(";")),
            {"missing_session_end", "making_short", "moments_missing", "delivery_short", "svo_incomplete"},
        )

    def test_idle_session(self):
        events = lantern_night_log(deferred_ms=0).events
        events[-1]["payload"]["activeMs"] = 400_000
        r = row(cm.compute_module_metrics(events, "festival"), "f1")
        self.assertIn("mostly_idle", r["quality_flags"].split(";"))

    def test_led_sources(self):
        evs = lantern_night_log().events
        led = cm.festival_led_sources(evs)
        self.assertEqual([evs[i]["payload"]["sourceId"] for i in sorted(led)], ["boat_pond"])


class FestivalEveningTest(unittest.TestCase):
    def angle(self, picks: dict[int, int]) -> float:
        return row(cm.compute_module_metrics(lantern_night_log(picks=picks).events, "festival"), "f1")["svo_angle"]

    def test_svo_angle_matches_the_published_formula(self):
        # all-prosocial answers (the options where both get 85 or the joint maximum) give about 45 degrees
        prosocial = {1: 0, 2: 8, 3: 8, 4: 0, 5: 4, 6: 8}
        ms = sum(SVO_PUBLISHED[k][0][i] for k, i in prosocial.items()) / 6
        mo = sum(SVO_PUBLISHED[k][1][i] for k, i in prosocial.items()) / 6
        self.assertAlmostEqual(self.angle(prosocial), math.degrees(math.atan((mo - 50) / (ms - 50))))
        self.assertGreater(self.angle(prosocial), 22.45)
        # the most for the player every time: individualistic
        selfish = {k: max(range(9), key=lambda i: (SVO_PUBLISHED[k][0][i], -SVO_PUBLISHED[k][1][i])) for k in range(1, 7)}
        a = self.angle(selfish)
        self.assertLess(a, 22.45)
        r = row(cm.compute_module_metrics(lantern_night_log(picks=selfish, deferred_ms=0).events, "festival"), "f1")
        self.assertIn(r["svo_category"], ("individualistic", "competitive"))
        self.assertEqual(r["svo_n_items"], 6)
        self.assertEqual(r["svo_order"], "3,1,6,2,5,4")
        self.assertEqual(r["svo_reversed"], "6,2,4")
        self.assertEqual(r["svo_paid_item"], 6)
        self.assertEqual(r["bonus_self_tokens"], 100)
        self.assertEqual(r["quality_flags"], "")

    def test_categories(self):
        self.assertEqual(cm.svo_category(60.0), "altruistic")
        self.assertEqual(cm.svo_category(40.0), "prosocial")
        self.assertEqual(cm.svo_category(0.0), "individualistic")
        self.assertEqual(cm.svo_category(-20.0), "competitive")

    def test_incomplete_svo_is_flagged_and_the_angle_empty(self):
        r = row(cm.compute_module_metrics(festival_day2_log(items=4, summary=False).events, "festival"), "f1")
        self.assertTrue(math.isnan(r["svo_angle"]))
        self.assertIn("svo_incomplete", r["quality_flags"].split(";"))

    def test_deliveries(self):
        # menu 1: the near self crate; menu 2: rest; menu 3 (menu 1's crates): the far other crate, delivered at sunset
        r = row(cm.compute_module_metrics(lantern_night_log(deliveries=["near", "rest", "far"]).events, "festival"), "f1")
        self.assertEqual(r["deliveries_n"], 2)
        self.assertEqual(r["delivery_other_share"], 0.5)
        self.assertEqual(r["delivery_self_tokens"], 5)
        self.assertEqual(r["delivery_other_tokens"], 12)
        self.assertEqual(r["deliveries_auto"], 1)
        self.assertEqual(r["delivery_choices_n"], 3)
        self.assertEqual(r["delivery_rests_n"], 1)
        self.assertEqual(r["delivery_trip_ms_mean"], 20_000)
        self.assertEqual(r["canal_lit_n"], 2)
        self.assertEqual(r["docks_lit_n"], 2)
        r0 = row(cm.compute_module_metrics(festival_day2_log().events, "festival"), "f1")
        self.assertEqual(r0["deliveries_n"], 0)
        self.assertTrue(math.isnan(r0["delivery_other_share"]))

    def test_delivery_choice_rows(self):
        events = festival_day2_log(deliveries=["near", "rest", "far"]).events
        df = cm.festival_delivery_choices(cm.split_by_module(events)["festival"])
        self.assertEqual(list(df.columns), list(cm.DELIVERY_CHOICE_COLUMNS))
        self.assertEqual(len(df), 3)
        first = df.iloc[0]
        self.assertEqual(first["choice"], "m01-near")
        self.assertEqual(first["chosen_beneficiary"], "self")
        self.assertEqual(first["chosen_tokens"], 5)
        self.assertEqual(first["chosen_position"], 1)
        self.assertEqual(first["far_beneficiary"], "other")
        self.assertEqual(first["far_tokens"], 12)
        self.assertEqual(first["far_position"], 0)
        rest = df.iloc[1]
        self.assertEqual(rest["choice"], "rest")
        self.assertTrue(pd.isna(rest["chosen_beneficiary"]))
        self.assertEqual(rest["near_beneficiary"], "other")
        self.assertEqual(list(df["choice_index"]), [1, 2, 3])

    def test_choices_cli(self):
        with tempfile.TemporaryDirectory() as d:
            log = Path(d) / "log.ndjson"
            log.write_text("\n".join(json.dumps(e) for e in lantern_night_log(deliveries=["near", "far"]).events) + "\n")
            out, choices = Path(d) / "m.csv", Path(d) / "c.csv"
            self.assertEqual(cm.main([str(log), "--module", "festival", "-o", str(out), "--choices", str(choices)]), 0)
            self.assertEqual(len(pd.read_csv(choices)), 2)

    def test_old_two_day_logs_in_one_row(self):
        events = festival_day1_log().events + festival_day2_log().events
        df = cm.compute_module_metrics(events, "festival")
        self.assertEqual(len(df), 1)
        r = row(df, "f1")
        self.assertEqual(r["company_seeking"], 1.0)
        self.assertEqual(r["finale_flotilla"], 1)  # v1's "crowd"
        self.assertEqual(r["svo_n_items"], 6)
        self.assertIn("multiple_sessions", r["quality_flags"])


if __name__ == "__main__":
    unittest.main()


def with_inserted(events: list[dict], extra: list[tuple[float, str, dict]]) -> list[dict]:
    """Inserts (t, type, payload) events before session_end and renumbers seq."""
    body, end = events[:-1], events[-1]
    for t, type_, payload in extra:
        e = dict(body[-1], t=t, type=type_, payload=payload)
        body.append(e)
    body.sort(key=lambda e: e["t"])
    out = body + [end]
    return [dict(e, seq=k) for k, e in enumerate(out)]


class CovariateTest(unittest.TestCase):
    """Sound setting and frame rate: covariates in every table (not measured behaviors)."""

    def museum_log(self, sound: dict | None, toggles=(), fps=()) -> Log:
        lg = Log("C")
        payload = dict(seed=1, appVersion="0.0.0", manifestVersion="test-1", config={})
        if sound is not None:
            payload["sound"] = sound
        lg.logd("session_start", payload)
        lg.log("device_info", userAgent="x", viewportW=1280, viewportH=800, devicePixelRatio=1, pointerType="mouse")
        lg.log("archive_order", order=ALL_IDS).log("consent_given", consentVersion="v")
        for t, channel, on in toggles:
            lg.at(t).log("sound_toggle", channel=channel, on=on)
        for k, f in enumerate(fps):
            lg.at(10_000 * (k + 1)).log("perf_sample", medianFps=f, frames=300, windowMs=10_000)
        return lg.end(100_000)

    def test_sound_state_and_off_share(self):
        lg = self.museum_log({"effects": True, "ambience": False}, toggles=[(20_000, "effects", False), (45_000, "effects", True), (50_000, "ambience", True)])
        r = row(metrics(lg), "p1")
        self.assertEqual(r["sound_on_start"], 1)
        self.assertEqual(r["sound_toggles_n"], 3)
        self.assertAlmostEqual(r["sound_off_share"], 0.25)  # 25 s of 100 s
        self.assertAlmostEqual(r["ambience_on_share"], 0.5)  # on from 50 s

    def test_sound_off_from_the_start_counts_until_turned_on(self):
        lg = self.museum_log({"effects": False, "ambience": False}, toggles=[(40_000, "effects", True)])
        r = row(metrics(lg), "p1")
        self.assertEqual(r["sound_on_start"], 0)
        self.assertAlmostEqual(r["sound_off_share"], 0.4)
        self.assertAlmostEqual(r["ambience_on_share"], 0.0)

    def test_older_logs_have_missing_covariates_not_zeros(self):
        r = row(metrics(self.museum_log(None)), "p1")
        self.assertTrue(pd.isna(r["sound_on_start"]))
        self.assertTrue(pd.isna(r["sound_off_share"]))
        self.assertTrue(pd.isna(r["ambience_on_share"]))
        self.assertTrue(pd.isna(r["fps_median"]))
        self.assertEqual(r["perf_samples_n"], 0)
        self.assertNotIn("low_fps", r["quality_flags"])

    def test_low_fps_flag_needs_more_than_a_fifth_of_samples_below_30(self):
        ok = row(metrics(self.museum_log({"effects": True}, fps=[60, 59, 29, 60, 58])), "p1")  # 1 of 5 = 20%
        self.assertAlmostEqual(ok["fps_median"], 59.0)
        self.assertAlmostEqual(ok["low_fps_share"], 0.2)
        self.assertNotIn("low_fps", ok["quality_flags"])
        bad = row(metrics(self.museum_log({"effects": True}, fps=[60, 25, 29, 60, 58])), "p1")  # 40%
        self.assertIn("low_fps", bad["quality_flags"].split(";"))

    def test_festival_covariates(self):
        events = with_inserted(
            lantern_night_log(deferred_ms=0).events,
            [(100_000 + 10_000 * k, "perf_sample", {"medianFps": 20.0, "frames": 200, "windowMs": 10_000}) for k in range(3)]
            + [(200_000, "sound_toggle", {"channel": "all", "on": False})],
        )
        events[0]["payload"]["sound"] = {"all": True}
        r = row(cm.compute_module_metrics(events, "festival"), "f1")
        self.assertEqual(r["sound_on_start"], 1)
        self.assertEqual(r["sound_toggles_n"], 1)
        self.assertAlmostEqual(r["sound_off_share"], 800 / 1000)
        self.assertEqual(r["fps_median"], 20.0)
        self.assertEqual(r["quality_flags"], "low_fps")
