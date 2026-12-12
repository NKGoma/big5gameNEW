"""Tests for the Wind Traveller tables in compute_metrics.py:  python3 -m unittest discover -s analysis"""

from __future__ import annotations

import io
import json
import math
import tempfile
import unittest
from contextlib import redirect_stderr
from pathlib import Path

import pandas as pd

import compute_metrics as cm


class KiteLog:
    """One kite session: events are collected with their time and written in time order."""

    def __init__(self, pid: str = "k1", session: str = "ks1", version: str = "A", sequence: str = "S1", consent: bool | None = True, time_scale: float = 1):
        self.pid, self.session = pid, session
        self.items: list[tuple[float, int, str, dict]] = []
        self.add(0, "session_start", module="kite", seed=7, appVersion="0.1.0", config={"timeScale": time_scale}, version=version, sequence=sequence, sound={"all": True})
        self.add(1, "device_info", userAgent="x", viewportW=1280, viewportH=800, devicePixelRatio=1, pointerType="mouse")
        self.add(2, "consent_given", consentVersion="v")
        if consent is not None:
            self.add(3, "cursor_consent", given=consent)
        self.add(4_000, "kite_design", shape="delta", colors=["sky", "cream"], tail="bows", pattern="dots", designActiveMs=3_500)

    def add(self, t: float, type_: str, **payload) -> "KiteLog":
        self.items.append((float(t), len(self.items), type_, payload))
        return self

    def window(self, eid: str, w: str, a: float, b: float) -> "KiteLog":
        self.add(a, "window_mark", eventId=eid, window=w, edge="start")
        return self.add(b, "window_mark", eventId=eid, window=w, edge="end")

    def nu_su(self, eid: str, type_: str, outcome: str, t: float, landscape: str = "meadow", interrupt: bool = False, target: str = "windmill", photographed: bool = False) -> "KiteLog":
        """Baseline [t, t+30 s), cue [t+30, t+50), (interruption [t+50, t+58)), recovery 45 s."""
        self.window(eid, "baseline", t, t + 30_000)
        self.add(t + 30_000, "opportunity_encountered", opportunityId=f"weather:{eid}", kind="weather_event", context={"type": type_, "landscape": landscape, "sequence": "S1"})
        self.add(t + 30_000, "event_cue", eventId=eid, type=type_, landscape=landscape, sequence="S1", delayMs=0, target=target, targetPhotographed=photographed)
        self.window(eid, "cue", t + 30_000, t + 50_000)
        self.add(t + 50_000, "event_resolve", eventId=eid, outcome=outcome)
        r0 = t + 50_000
        if interrupt:
            self.add(r0, "interruption_start", eventId=eid, announced=True, delayMs=0, target=target, targetPhotographed=photographed)
            self.window(eid, "interruption", r0, r0 + 8_000)
            self.add(r0 + 8_000, "interruption_end", eventId=eid, announced=True)
            r0 += 8_000
        return self.window(eid, "recovery", r0, r0 + 45_000)

    def bi(self, eid: str, t: float, landscape: str = "meadow", target: str = "windmill", photographed: bool = False) -> "KiteLog":
        """Baseline [t, t+30 s), interruption [t+30, t+38), recovery 45 s."""
        self.window(eid, "baseline", t, t + 30_000)
        self.add(t + 30_000, "opportunity_encountered", opportunityId=f"weather:{eid}", kind="weather_event", context={"type": "BI", "landscape": landscape, "sequence": "S1"})
        self.add(t + 30_000, "interruption_start", eventId=eid, announced=False, delayMs=0, target=target, targetPhotographed=photographed)
        self.window(eid, "interruption", t + 30_000, t + 38_000)
        self.add(t + 38_000, "interruption_end", eventId=eid, announced=False)
        return self.window(eid, "recovery", t + 38_000, t + 83_000)

    def target(self, t: float, glide: int = 1_000) -> "KiteLog":
        return self.add(t, "kite_target", x=0.5, y=0.5, glideMs=glide)

    def snap(self, t: float, subject: str | None, retake: bool = False, covered: bool = False, kind: str = "wonder") -> "KiteLog":
        """A Snap press: a photo of `subject`, or nothing (None; `covered` for the misted target)."""
        taken = subject is not None and not covered
        return self.add(
            t,
            "photo_snap",
            subjectId=subject if subject and covered else (subject or "none"),
            subjectType=kind if taken else "none",
            landscape="meadow",
            inFramePct=1 if subject else 0.2,
            isRetake=retake,
            windowContext="none",
            covered=covered,
            movementType="snap",
        )

    def album(self, t: float, ms: float, done: int = 0) -> "KiteLog":
        self.add(t, "album_open", wondersDone=done)
        return self.add(t + ms, "album_close", openMs=int(ms), wondersDone=done)

    def card(self, t: float, ms: float) -> "KiteLog":
        self.add(t, "weather_card_open", textId="card_a")
        return self.add(t + ms, "weather_card_close", textId="card_a", openMs=int(ms))

    def cursor(self, t0: float, points: list[tuple[float, float, float]]) -> "KiteLog":
        """points: (t, x, y) absolute; written as one delta-encoded batch."""
        dt, xs, ys = [], [], []
        prev = None
        for t, x, y in points:
            xi, yi = round(x * 10_000), round(y * 10_000)
            dt.append(0 if prev is None else int(t - prev[0]))
            xs.append(xi if prev is None else xi - prev[1])
            ys.append(yi if prev is None else yi - prev[2])
            prev = (t, xi, yi)
        return self.add(t0, "cursor_batch", t0=int(points[0][0]), hz=30, dt=dt, x=xs, y=ys)

    def end(self, t: float, reason: str = "finish", active: float | None = None) -> "KiteLog":
        return self.add(t, "session_end", reason=reason, totalMs=int(t), activeMs=int(t if active is None else active))

    def events(self) -> list[dict]:
        out = []
        for seq, (t, _, type_, payload) in enumerate(sorted(self.items, key=lambda i: (i[0], i[1]))):
            out.append(
                {
                    "v": 1,
                    "studyId": "st",
                    "participantId": self.pid,
                    "sessionId": self.session,
                    "mode": "K",
                    "seq": seq,
                    "t": t,
                    "wall": "2026-12-09T10:00:00.000Z",
                    "type": type_,
                    "payload": payload,
                }
            )
        return out


def full_log(**kw) -> KiteLog:
    """10 windows (4 NU, 4 SU of which 2 into an interruption, 2 BI) in the meadow."""
    lg = KiteLog(**kw)
    lg.add(10_000, "landscape_enter", landscape="meadow")
    t = 10_000.0
    plan = [("e01", "NU", "pleasant", False), ("e02", "SU", "calm", False), ("e03", "BI", None, False), ("e04", "SU", "interruption", True),
            ("e05", "NU", "none", False), ("e06", "SU", "calm", False), ("e07", "BI", None, False), ("e08", "NU", "pleasant", False),
            ("e09", "SU", "interruption", True), ("e10", "NU", "none", False)]
    for eid, type_, outcome, interrupt in plan:
        if type_ == "BI":
            lg.bi(eid, t)
            t += 83_000
        else:
            lg.nu_su(eid, type_, outcome, t, interrupt=interrupt)
            t += 103_000 if interrupt else 95_000
    lg.add(t, "landscape_leave", landscape="meadow")
    lg.end(t + 5_000)
    return lg


def rows(lg: KiteLog) -> pd.DataFrame:
    return cm.kite_events_table(lg.events()).set_index("event_id")


class KiteEventRowsTest(unittest.TestCase):
    def test_one_row_per_window_in_schedule_order(self):
        ev = rows(full_log())
        self.assertEqual(list(ev.index), [f"e{i:02d}" for i in range(1, 11)])
        self.assertEqual(list(ev["position"]), list(range(1, 11)))
        self.assertEqual(ev["type"].value_counts().to_dict(), {"NU": 4, "SU": 4, "BI": 2})
        self.assertTrue((ev["completed"] == 1).all())
        self.assertEqual(ev.loc["e04", "outcome"], "interruption")
        self.assertEqual(ev.loc["e04", "announced"], 1)
        self.assertEqual(ev.loc["e03", "outcome"], "interruption")
        self.assertEqual(ev.loc["e03", "announced"], 0)
        self.assertTrue(math.isnan(ev.loc["e01", "announced"]))
        self.assertEqual(ev.loc["e01", "baseline_ms"], 30_000)
        self.assertEqual(ev.loc["e01", "cue_ms"], 20_000)
        self.assertEqual(ev.loc["e01", "recovery_ms"], 45_000)
        self.assertEqual(ev.loc["e04", "interruption_ms"], 8_000)

    def test_checks_per_window_and_card_time(self):
        lg = KiteLog()
        lg.add(10_000, "landscape_enter", landscape="meadow")
        lg.nu_su("e01", "SU", "calm", 10_000)
        lg.card(15_000, 2_000)  # baseline
        lg.card(42_000, 3_000)  # cue
        lg.card(58_000, 4_000)  # cue, open across the resolution: 2 s in the cue, 2 s in recovery
        lg.card(70_000, 1_000)  # recovery
        lg.end(120_000)
        ev = rows(lg)
        self.assertEqual(ev.loc["e01", "checks_baseline"], 1)
        self.assertEqual(ev.loc["e01", "checks_cue"], 2)
        self.assertEqual(ev.loc["e01", "checks_recovery"], 1)
        self.assertEqual(ev.loc["e01", "card_open_ms_cue"], 5_000)
        self.assertEqual(ev.loc["e01", "card_open_ms_recovery"], 3_000)
        # windows an event does not have are empty, not zero
        self.assertTrue(math.isnan(ev.loc["e01", "checks_interruption"]))

    def test_flight_rate_change_against_own_baseline(self):
        lg = KiteLog()
        lg.add(10_000, "landscape_enter", landscape="meadow")
        lg.nu_su("e01", "SU", "calm", 10_000)
        for t in (12_000, 14_000, 16_000, 18_000, 20_000, 22_000):  # 6 in 30 s: 12 per minute
            lg.target(t)
        lg.target(41_000)  # 1 in the 20 s cue window: 3 per minute
        lg.end(120_000)
        ev = rows(lg)
        self.assertAlmostEqual(ev.loc["e01", "target_rate_cue"], 3.0)
        self.assertAlmostEqual(ev.loc["e01", "flight_rate_change"], -9.0)
        # no targets in the baseline: the difference is still defined (no division by zero)
        lg = KiteLog()
        lg.add(10_000, "landscape_enter", landscape="meadow")
        lg.nu_su("e01", "SU", "calm", 10_000)
        lg.target(41_000)
        lg.end(120_000)
        ev = rows(lg)
        self.assertAlmostEqual(ev.loc["e01", "target_rate_baseline"], 0.0)
        self.assertAlmostEqual(ev.loc["e01", "flight_rate_change"], 3.0)

    def test_bi_has_no_cue_window(self):
        lg = KiteLog()
        lg.add(10_000, "landscape_enter", landscape="meadow")
        lg.bi("e01", 10_000)
        lg.end(100_000)
        ev = rows(lg)
        for c in ("cue_ms", "checks_cue", "targets_cue", "target_rate_cue", "flight_rate_change", "cue_longest_no_target_ms"):
            self.assertTrue(math.isnan(ev.loc["e01", c]), c)

    def test_targets_pace_and_longest_stretch_without_a_target(self):
        lg = KiteLog()
        lg.add(10_000, "landscape_enter", landscape="meadow")
        lg.nu_su("e01", "NU", "none", 10_000)
        for t in (12_000, 20_000, 30_000):  # 3 in the baseline (30 s): 6 per minute
            lg.target(t)
        for t in (44_000, 46_000):  # cue [40, 60): longest stretch 46 -> 60 = 14 s
            lg.target(t)
        for t in (65_000, 75_000, 85_000, 95_000, 100_000, 104_000):  # 6 in 45 s: 8 per minute
            lg.target(t)
        lg.add(70_000, "viewpoint_move", **{"from": 0, "to": 1})
        lg.end(120_000)
        ev = rows(lg)
        self.assertEqual(ev.loc["e01", "targets_baseline"], 3)
        self.assertEqual(ev.loc["e01", "targets_cue"], 2)
        self.assertEqual(ev.loc["e01", "targets_recovery"], 6)
        self.assertAlmostEqual(ev.loc["e01", "target_rate_baseline"], 6.0)
        self.assertAlmostEqual(ev.loc["e01", "target_rate_recovery"], 8.0)
        self.assertAlmostEqual(ev.loc["e01", "pace_change"], 2.0)
        # 2 targets in the 20 s cue window: 6 per minute, the same as the baseline
        self.assertAlmostEqual(ev.loc["e01", "target_rate_cue"], 6.0)
        self.assertAlmostEqual(ev.loc["e01", "flight_rate_change"], 0.0)
        self.assertEqual(ev.loc["e01", "cue_longest_no_target_ms"], 14_000)
        self.assertEqual(ev.loc["e01", "viewpoint_moves_recovery"], 1)
        self.assertEqual(ev.loc["e01", "viewpoint_moves_baseline"], 0)

    def test_interruption_inputs_switches_and_recovery_latency(self):
        lg = KiteLog()
        lg.add(10_000, "landscape_enter", landscape="meadow")
        lg.nu_su("e01", "SU", "interruption", 10_000, interrupt=True)  # interruption [60, 68)
        lg.add(61_000, "interruption_input", eventId="e01", count=3)
        lg.add(62_000, "interruption_input", eventId="e01", count=1)
        lg.add(63_000, "viewpoint_move", **{"from": 0, "to": 2})
        lg.card(64_000, 500)
        lg.add(65_000, "journal_view", pages=1, pictures=0, where="trip")
        lg.target(71_500)
        lg.end(120_000)
        ev = rows(lg)
        self.assertEqual(ev.loc["e01", "int_inputs"], 4)
        self.assertAlmostEqual(ev.loc["e01", "int_input_rate"], 0.5)
        self.assertEqual(ev.loc["e01", "int_switches"], 3)
        self.assertEqual(ev.loc["e01", "recovery_latency_ms"], 3_500)

    def test_no_target_after_an_interruption_leaves_the_latency_empty(self):
        lg = KiteLog()
        lg.add(10_000, "landscape_enter", landscape="meadow")
        lg.bi("e01", 10_000)
        lg.add(93_000, "landscape_leave", landscape="meadow")
        lg.add(96_000, "landscape_enter", landscape="coast")
        lg.target(97_000)
        lg.end(100_000)
        ev = rows(lg)
        self.assertEqual(ev.loc["e01", "int_inputs"], 0)
        self.assertTrue(math.isnan(ev.loc["e01", "recovery_latency_ms"]))

    def test_pause_and_idle_are_not_window_time(self):
        lg = KiteLog()
        lg.add(10_000, "landscape_enter", landscape="meadow")
        # the pause menu for 10 s and idle for 5 s inside the baseline: the window spans 45 s of
        # session time but 30 s of landscape clock
        lg.window("e01", "baseline", 10_000, 55_000)
        lg.add(15_000, "pause_open")
        lg.add(25_000, "pause_close", pausedMs=10_000)
        lg.add(30_000, "idle_start")
        lg.add(35_000, "idle_end")
        lg.add(55_000, "opportunity_encountered", opportunityId="weather:e01", kind="weather_event", context={"type": "BI", "landscape": "meadow", "sequence": "S1"})
        lg.add(55_000, "interruption_start", eventId="e01", announced=False, delayMs=0)
        lg.window("e01", "interruption", 55_000, 63_000)
        lg.window("e01", "recovery", 63_000, 108_000)
        # a version B check-in after the recovery, with the pause menu opened during it
        lg.add(108_000, "checkin_shown", at="e01")
        lg.add(110_000, "pause_open")
        lg.add(112_000, "pause_close", pausedMs=2_000)
        lg.add(115_000, "checkin_response", at="e01", worry=2, irritation=1, skipped=False, latencyMs=7_000)
        lg.target(118_000)
        lg.end(130_000, active=125_000)
        ks = cm.KiteSession.build(cm.Session.build("ks1", lg.events()))
        self.assertEqual(ks.clock_ms(10_000, 55_000), 30_000)
        self.assertEqual(ks.clock_ms(108_000, 118_000), 3_000)
        ev = rows(lg)
        self.assertEqual(ev.loc["e01", "baseline_ms"], 30_000)
        self.assertEqual(ev.loc["e01", "recovery_latency_ms"], 45_000 + 3_000)
        self.assertEqual(ev.loc["e01", "worry"], 2)
        self.assertEqual(ev.loc["e01", "irritation"], 1)
        self.assertEqual(ev.loc["e01", "checkin_skipped"], 0)
        self.assertEqual(ev.loc["e01", "checkin_latency_ms"], 7_000)


def cursor_log(consent: bool | None, samples: bool = True, pid: str = "k1") -> KiteLog:
    lg = KiteLog(pid=pid, session=f"s_{pid}", consent=consent)
    lg.add(10_000, "landscape_enter", landscape="meadow")
    lg.nu_su("e01", "NU", "none", 10_000)
    lg.target(11_000, glide=1_000)  # glide ends at 12 s
    lg.target(14_000, glide=1_000)  # baseline movement 12 -> 14 s
    lg.target(65_000, glide=1_000)  # recovery: glide ends at 66 s
    lg.target(68_000, glide=1_000)  # recovery movement 66 -> 68 s
    if consent and samples:
        # baseline: a straight line, 0.3 of the picture in 2 s, never still
        lg.cursor(14_000, [(12_000 + k * 100, 0.2 + k * 0.015, 0.5) for k in range(21)])
        # recovery: out and back (path 0.2, straight 0), standing still for 0.9 s of 2 s
        pts = [(66_000 + k * 100, 0.2 + k * 0.01, 0.5) for k in range(11)]
        pts += [(67_100 + k * 100, 0.3, 0.5) for k in range(10)]
        pts[-1] = (68_000, 0.2, 0.5)
        lg.cursor(68_000, pts)
    lg.end(120_000)
    return lg


class KiteCursorTest(unittest.TestCase):
    def test_matched_window_movements(self):
        ev = rows(cursor_log(True))
        self.assertEqual(ev.loc["e01", "cursor_moves_baseline"], 1)
        self.assertAlmostEqual(ev.loc["e01", "cursor_dist_baseline"], 0.3)
        self.assertAlmostEqual(ev.loc["e01", "cursor_speed_baseline"], 0.15)
        self.assertAlmostEqual(ev.loc["e01", "cursor_eff_baseline"], 1.0)
        self.assertAlmostEqual(ev.loc["e01", "cursor_hes_baseline"], 0.0)
        self.assertEqual(ev.loc["e01", "cursor_moves_recovery"], 1)
        self.assertAlmostEqual(ev.loc["e01", "cursor_dist_recovery"], 0.2)
        self.assertAlmostEqual(ev.loc["e01", "cursor_eff_recovery"], 0.0)
        self.assertAlmostEqual(ev.loc["e01", "cursor_hes_recovery"], 0.9 / 2.0)

    def test_decliners_have_empty_cursor_columns_not_zero(self):
        ev = rows(cursor_log(False))
        for c in [c for c in ev.columns if c.startswith("cursor_")]:
            self.assertTrue(math.isnan(ev.loc["e01", c]), c)
        row = cm.compute_module_metrics(cursor_log(False).events(), "kite").iloc[0]
        for c in [c for c in row.index if c.startswith("cursor_") and c != "cursor_consent"]:
            self.assertTrue(pd.isna(row[c]), c)
        self.assertEqual(row["cursor_consent"], 0)
        self.assertIn(cm.FLAG_CURSOR_DECLINED, row["quality_flags"].split(";"))

    def test_consent_without_samples_counts_zero_movements(self):
        ev = rows(cursor_log(True, samples=False))
        self.assertEqual(ev.loc["e01", "cursor_moves_baseline"], 0)
        self.assertTrue(math.isnan(ev.loc["e01", "cursor_speed_baseline"]))


class KiteParticipantTest(unittest.TestCase):
    def test_summary_by_type_and_contrast(self):
        lg = full_log()
        # checks in the cue window: one per SU event, none in NU events
        for eid_t in (40_000 + 95_000,):  # e02 (SU) cue starts at 10 + 95 + 30 s
            lg.card(eid_t + 1_000, 500)
        row = cm.compute_module_metrics(lg.events(), "kite").iloc[0]
        self.assertEqual(row["nu_events_n"], 4)
        self.assertEqual(row["su_events_n"], 4)
        self.assertEqual(row["bi_events_n"], 2)
        self.assertAlmostEqual(row["su_checks_cue_mean"], 0.25)
        self.assertAlmostEqual(row["nu_checks_cue_mean"], 0.0)
        self.assertAlmostEqual(row["su_minus_nu_checks_cue"], 0.25)
        self.assertEqual(row["windows_completed"], 10)
        self.assertEqual(row["events_completed"], 12)
        self.assertEqual(row["version"], "A")
        self.assertEqual(row["sequence"], "S1")
        self.assertEqual(row["kite_shape"], "delta")
        self.assertEqual(row["design_active_ms"], 3_500)
        self.assertEqual(row["sound_on_start"], 1)
        self.assertEqual(row["quality_flags"], "")
        # version A: no check-in columns
        self.assertTrue(pd.isna(row["checkins_shown"]))
        self.assertTrue(pd.isna(row["su_worry_mean"]))

    def test_flags(self):
        lg = KiteLog(version="B", consent=False, time_scale=4)
        lg.add(10_000, "landscape_enter", landscape="meadow")
        lg.nu_su("e01", "NU", "none", 10_000)
        lg.add(105_000, "checkin_shown", at="e01")
        lg.add(106_000, "checkin_response", at="e01", worry=None, irritation=None, skipped=True, latencyMs=1_000)
        lg.add(107_000, "pause_open")
        lg.end(110_000, reason="stopped", active=60_000)
        row = cm.compute_module_metrics(lg.events(), "kite").iloc[0]
        flags = set(row["quality_flags"].split(";"))
        self.assertEqual(
            flags,
            {cm.FLAG_EVENTS_INCOMPLETE, cm.FLAG_CURSOR_DECLINED, cm.FLAG_CHECKIN_SKIPPED, cm.FLAG_STOPPED, cm.FLAG_TIME_SCALED, cm.FLAG_IDLE},
        )
        self.assertEqual(row["stopped"], 1)
        self.assertEqual(row["pauses_n"], 1)
        self.assertEqual(row["checkins_shown"], 1)
        self.assertEqual(row["checkins_skipped"], 1)

    def test_mode_k_without_module_is_kite(self):
        evs = [e for e in full_log().events() if e["type"] != "session_start"]
        self.assertEqual(set(cm.session_modules(evs).values()), {"kite"})


class KiteConsentComparisonTest(unittest.TestCase):
    def table(self) -> pd.DataFrame:
        evs = []
        for pid, consent, design in (("a", True, 2_000), ("b", True, 4_000), ("c", False, 9_000), ("d", False, 11_000)):
            lg = cursor_log(consent, pid=pid)
            lg.items = [i if i[2] != "kite_design" else (i[0], i[1], i[2], {**i[3], "designActiveMs": design}) for i in lg.items]
            evs += lg.events()
        return cm.compute_module_metrics(evs, "kite")

    def test_compares_every_other_variable(self):
        cmp = cm.kite_consent_comparison(self.table())
        design = cmp[cmp["variable"] == "design_active_ms"].iloc[0]
        self.assertEqual((design["n_opted_in"], design["n_declined"]), (2, 2))
        self.assertEqual(design["mean_opted_in"], 3_000)
        self.assertEqual(design["mean_declined"], 10_000)
        self.assertEqual(design["difference"], -7_000)
        # pooled SD = sqrt(2e6) -> d = -7000 / 1414.2
        self.assertAlmostEqual(design["std_difference"], -7_000 / math.sqrt(2_000_000))
        shape = cmp[(cmp["variable"] == "kite_shape") & (cmp["level"] == "delta")].iloc[0]
        self.assertEqual((shape["mean_opted_in"], shape["mean_declined"]), (1.0, 1.0))
        # the grouping and the cursor columns are not compared, nor the cursor_declined flag
        self.assertFalse(cmp["variable"].str.startswith("cursor_").any())
        self.assertNotIn(cm.FLAG_CURSOR_DECLINED, set(cmp["level"].dropna()))

    def test_cli_writes_events_and_comparison(self):
        with tempfile.TemporaryDirectory() as d:
            log = Path(d) / "k.ndjson"
            evs = cursor_log(True, pid="a").events() + cursor_log(False, pid="b").events()
            log.write_text("".join(json.dumps(e) + "\n" for e in evs))
            out, ev, cmpf = Path(d) / "k.csv", Path(d) / "e.csv", Path(d) / "c.csv"
            with redirect_stderr(io.StringIO()):
                cm.main([str(log), "--module", "kite", "-o", str(out), "--events", str(ev), "--consent-compare", str(cmpf)])
            self.assertEqual(len(pd.read_csv(out)), 2)
            self.assertEqual(len(pd.read_csv(ev)), 2)
            self.assertIn("design_active_ms", set(pd.read_csv(cmpf)["variable"]))
            with redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
                cm.main([str(log), "--module", "festival", "--events", str(ev)])


class PhotoJourneyTest(unittest.TestCase):
    """The photo journey's measures (photo journey spec §7)."""

    def test_target_and_protective_snapping(self):
        lg = KiteLog()
        lg.add(10_000, "landscape_enter", landscape="meadow")
        # e01 (SU): target missing; photographed 5 s into the cue [40, 60)
        lg.nu_su("e01", "SU", "calm", 10_000, target="windmill")
        lg.snap(45_000, "windmill")
        # e02 (NU): target missing; photographed only in its recovery: not protective
        lg.nu_su("e02", "NU", "none", 105_000, target="ponies")
        lg.snap(160_000, "ponies")
        # e03 (SU): the target was already in the album: no protective-snapping value
        lg.nu_su("e03", "SU", "calm", 200_000, target="windmill", photographed=True)
        lg.snap(235_000, "windmill", retake=True)
        lg.end(300_000)
        ev = rows(lg)
        self.assertEqual(ev.loc["e01", "target"], "windmill")
        self.assertEqual(ev.loc["e01", "target_photographed"], 0)
        self.assertEqual(ev.loc["e01", "protective_snap"], 1)
        self.assertEqual(ev.loc["e01", "protective_snap_latency_ms"], 5_000)
        self.assertEqual(ev.loc["e02", "protective_snap"], 0)
        self.assertTrue(math.isnan(ev.loc["e02", "protective_snap_latency_ms"]))
        self.assertEqual(ev.loc["e03", "target_photographed"], 1)
        self.assertTrue(math.isnan(ev.loc["e03", "protective_snap"]))

    def test_after_cue_snapping_is_exploratory_and_separate(self):
        lg = KiteLog()
        lg.add(10_000, "landscape_enter", landscape="meadow")
        # e01 (SU): photographed in the cue: protective, so no after-cue value
        lg.nu_su("e01", "SU", "calm", 10_000, target="windmill")
        lg.snap(45_000, "windmill")
        # e02 (NU): cue [135, 155), recovery [155, 200): photographed 5 s after the cue
        lg.nu_su("e02", "NU", "none", 105_000, target="ponies")
        lg.snap(160_000, "ponies")
        # e03 (SU into an interruption): cue [240, 260), interruption [260, 268), recovery [268, 313);
        # the target only after the recovery window: 0
        lg.nu_su("e03", "SU", "interruption", 210_000, target="lighthouse", interrupt=True)
        lg.snap(320_000, "lighthouse")
        # e04 (NU): already photographed: no value
        lg.nu_su("e04", "NU", "pleasant", 330_000, target="ponies", photographed=True)
        lg.end(420_000)
        ev = rows(lg)
        self.assertTrue(math.isnan(ev.loc["e01", "after_cue_snap"]))
        self.assertEqual(ev.loc["e02", "protective_snap"], 0)
        self.assertEqual(ev.loc["e02", "after_cue_snap"], 1)
        self.assertEqual(ev.loc["e02", "after_cue_snap_latency_ms"], 5_000)
        self.assertEqual(ev.loc["e03", "protective_snap"], 0)
        self.assertEqual(ev.loc["e03", "after_cue_snap"], 0)
        self.assertTrue(math.isnan(ev.loc["e03", "after_cue_snap_latency_ms"]))
        self.assertTrue(math.isnan(ev.loc["e04", "after_cue_snap"]))

    def test_rechecking_in_recovery(self):
        lg = KiteLog()
        lg.add(10_000, "landscape_enter", landscape="meadow")
        lg.nu_su("e01", "SU", "calm", 10_000, target="windmill", photographed=True)  # recovery [60, 105)
        lg.album(30_000, 2_000)  # baseline: not counted
        lg.album(62_000, 3_000)
        lg.album(80_000, 1_000)
        lg.snap(70_000, "windmill", retake=True)
        lg.snap(75_000, "ponies", retake=True)  # not the target
        lg.snap(90_000, "windmill", retake=True)
        lg.end(120_000)
        ev = rows(lg)
        self.assertEqual(ev.loc["e01", "album_opens_recovery"], 2)
        self.assertEqual(ev.loc["e01", "target_retakes_recovery"], 2)

    def test_snap_attempts_during_an_interruption(self):
        lg = KiteLog()
        lg.add(10_000, "landscape_enter", landscape="meadow")
        lg.bi("e01", 10_000, target="ponies")  # interruption [40, 48)
        lg.snap(41_000, "ponies", covered=True)
        lg.snap(42_000, "ponies", covered=True)
        lg.snap(44_000, "windmill")  # another subject can still be photographed
        lg.snap(50_000, "ponies")  # after the mist
        lg.album(45_000, 1_000)
        lg.end(120_000)
        ev = rows(lg)
        self.assertEqual(ev.loc["e01", "target"], "ponies")
        self.assertEqual(ev.loc["e01", "int_snap_attempts"], 3)
        self.assertEqual(ev.loc["e01", "int_covered_snaps"], 2)
        self.assertEqual(ev.loc["e01", "int_switches"], 1)
        self.assertTrue(math.isnan(ev.loc["e01", "protective_snap"]))

    def test_participant_row_album_overtime_and_contrasts(self):
        lg = full_log()
        lg.snap(20_000, "windmill")
        lg.snap(25_000, "windmill", retake=True)
        lg.snap(26_000, "dog", kind="bonus")
        lg.snap(27_000, None)
        lg.album(28_000, 4_000, done=1)
        lg.add(900_000, "landscape_overtime", landscape="meadow", overtimeMs=12_000, missing=1)
        lg.add(950_000, "postcard_shown")
        row = cm.kite_row(lg.events())
        self.assertEqual(row["photo_snap_n"], 4)
        self.assertEqual(row["photos_n"], 3)
        self.assertEqual(row["snaps_empty_n"], 1)
        self.assertEqual(row["retakes_n"], 1)
        self.assertEqual(row["wonders_done"], 1)
        self.assertEqual(row["bonus_done"], 1)
        self.assertEqual(row["album_open_n"], 1)
        self.assertEqual(row["album_open_ms"], 4_000)
        self.assertEqual(row["overtime_ms"], 12_000)
        self.assertEqual(row["overtime_landscapes_n"], 1)
        self.assertEqual(row["wonders_missing_at_time_up"], 1)
        self.assertEqual(row["postcard_shown"], 1)
        for v in ("protective_snap", "album_opens_recovery", "target_retakes_recovery"):
            self.assertIn(f"su_minus_nu_{v}", row)
        self.assertIn("int_all_snap_attempts_mean", row)

    def test_a_snap_press_is_not_a_cursor_movement(self):
        lg = cursor_log(True)
        plain = rows(lg)
        lg.snap(67_000, "windmill")  # inside the recovery movement 66 -> 68 s
        ev = rows(lg)
        self.assertEqual(plain.loc["e01", "cursor_moves_recovery"], 1)
        self.assertEqual(ev.loc["e01", "cursor_moves_recovery"], 0)
        self.assertEqual(ev.loc["e01", "cursor_moves_baseline"], 1)


if __name__ == "__main__":
    unittest.main()
