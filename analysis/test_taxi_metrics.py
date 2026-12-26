"""Tests for the First Shift tables in compute_metrics.py:  python3 -m unittest discover -s analysis"""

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

ON = {"muted": False, "volume": 0.7, "audible": True}


class TaxiLog:
    """One taxi session: events are collected with their time and written in time order."""

    def __init__(self, pid: str = "t1", session: str = "ts1", start: str = "pop", time_scale: float = 1):
        self.pid, self.session = pid, session
        self.items: list[tuple[float, int, str, dict]] = []
        self.add(0, "session_start", module="taxi", seed=7, appVersion="0.1.0", config={"timeScale": time_scale}, startStation=start, sound={"all": True})
        self.add(1, "consent_given", consentVersion="v")

    def add(self, t: float, type_: str, **payload) -> "TaxiLog":
        self.items.append((float(t), len(self.items), type_, payload))
        return self

    def met(self, t: float, kind: str, n: int = 1) -> "TaxiLog":
        return self.add(t, "opportunity_encountered", opportunityId=f"{kind}:{n}", kind=kind, context={})

    def route(self, t: float, fare: int, choice: str | None, highlighted: str = "known", scenic: str = "new", untouched: bool = True) -> "TaxiLog":
        self.met(t, "route", fare)
        self.add(t, "route_offer", fare=fare, knownRouteId=f"k{fare}", newRouteId=f"n{fare}", highlighted=highlighted, scenic=scenic, straightAhead="known", knownLength=1000, newLength=1020, knownDriven=True, newUntouched=untouched)
        return self if choice is None else self.add(t + 4_000, "route_choice", fare=fare, choice=choice, latencyMs=4_000)

    def end(self, t: float) -> "TaxiLog":
        self.add(t, "phase_start", phase="end", index=1)
        return self.add(t, "session_end", totalMs=t, activeMs=t, reason="finish")

    def events(self) -> list[dict]:
        out = []
        for seq, (t, _, type_, payload) in enumerate(sorted(self.items, key=lambda i: (i[0], i[1]))):
            out.append({"v": 1, "studyId": "s", "participantId": self.pid, "sessionId": self.session, "mode": "T", "seq": seq, "t": t, "wall": f"2026-12-25T00:00:{seq % 60:02d}.000Z", "type": type_, "payload": payload})
        return out


def row(log: TaxiLog) -> pd.Series:
    return cm.compute_module_metrics(log.events(), "taxi").iloc[0]


def shift(start: str = "pop", sound: dict | None = None) -> TaxiLog:
    log = TaxiLog(start=start)
    log.add(10_000, "sound_state", **(sound or ON))
    log.add(20_000, "radio_start", station=start)
    return log.add(20_000, "radio_air", on=True, station=start)


class Facets(unittest.TestCase):
    def test_codes_one_for_the_open_option_and_keeps_facets_apart(self):
        log = shift()
        log.met(1_000, "cab").add(2_000, "cab_choice", choice="mural", position="left", latencyMs=1_000)
        log.met(2_000, "dash").add(3_000, "dash_choice", choice="dice", position="right", latencyMs=1_000)
        log.route(30_000, 2, "new").route(60_000, 3, "known").route(90_000, 4, "other")
        log.met(95_000, "dish", 2).add(96_000, "dish_choice", **{"break": 2}, knownDish="a", newDish="b", highlighted="new", choice="new", position="right", latencyMs=1_000)
        log.met(97_000, "jukebox", 2).add(98_000, "jukebox_choice", **{"break": 2}, tracks={"conventional": "p", "complex": "j"}, preset="complex", choice="conventional", changed=True, position="left", latencyMs=1_000)
        log.met(99_000, "newspaper", 2).add(100_000, "paper_choice", **{"break": 2}, firstOpened="ideas", lastViewed="light", choice="ideas", position="left", latencyMs=1_000)
        log.met(101_000, "puzzle", 2).add(102_000, "puzzle_choice", **{"break": 2}, choice="simple", position="left", latencyMs=1_000)
        r = row(log.end(110_000))
        self.assertEqual((r.artistic_mean, r.artistic_n, r.artistic_encountered_n), (0.5, 2, 2))
        self.assertAlmostEqual(r.adventurousness_mean, 2 / 3)
        self.assertEqual((r.adventurousness_n, r.adventurousness_encountered_n, r.route_other_n), (3, 4, 1))
        self.assertEqual((r.intellect_mean, "dash_mean" in r, "imagination_mean" in r), (0.5, False, False))
        self.assertEqual((r.cab_mean, r.jukebox_mean, r.newspaper_mean, r.puzzle_mean, r.dish_mean), (1, 0, 1, 0, 1))
        # followed the head start: both routes no / yes, the dish yes, the song no, the page yes
        self.assertEqual((r.route_highlight_followed_share, r.dish_highlight_followed_share), (0.5, 1))
        self.assertEqual((r.jukebox_preset_followed_share, r.newspaper_first_followed_share), (0, 1))
        self.assertEqual(r.route_scenic_followed_share, 0.5)
        self.assertAlmostEqual(r.chosen_left_share, 4 / 6)

    def test_a_choice_never_met_is_missing_not_zero(self):
        r = row(shift().route(30_000, 2, None).end(60_000))
        self.assertTrue(math.isnan(r.intellect_mean) and math.isnan(r.artistic_mean) and math.isnan(r.route_mean))
        self.assertEqual((r.adventurousness_encountered_n, r.adventurousness_n, r.intellect_encountered_n), (1, 0, 0))

    def test_choice_rows(self):
        log = shift().route(30_000, 2, "known", highlighted="new", scenic="known").route(60_000, 3, "other")
        log.add(96_000, "dish_choice", **{"break": 2}, knownDish="a", newDish="b", highlighted="known", choice="known", position="right", latencyMs=900)
        log.add(98_000, "jukebox_choice", **{"break": 2}, tracks={"conventional": "p", "complex": "j"}, preset="complex", choice="complex", changed=False, position="left", latencyMs=1_000)
        t = cm.taxi_choices_table(log.end(100_000).events())
        self.assertEqual(tuple(t.columns), cm.TAXI_CHOICE_COLUMNS)
        self.assertEqual(list(t.probe), ["route", "route", "dish", "jukebox"])
        a, b, c, d = (t.iloc[i] for i in range(4))
        self.assertEqual((a.code, a.favored_open, a.scenic_open, a.straight_open, a.occasion, a.length_ratio, a.open_option), (0, 1, 0, 0, 2, 1.02, "n2"))
        self.assertTrue(math.isnan(b.code) and b.choice == "other")
        self.assertEqual((c.code, c.chosen_position, c.open_position, c.favored_open), (0, "right", "left", 0))
        self.assertEqual((d.code, d.open_position, d.favored_open, d.sound_on), (1, "left", 1, 1))


class RadioTime(unittest.TestCase):
    def test_shares_of_music_time(self):
        log = shift("pop")  # pop 20-50 s, jazz 50-80 s, talk 80-100 s, off 100-110 s, rock 110-140 s
        for t, a, b in ((50_000, "pop", "jazz"), (80_000, "jazz", "talk"), (100_000, "talk", "off"), (110_000, "off", "rock")):
            log.add(t, "radio_change", **{"from": a, "to": b, "source": "key"})
        r = row(log.end(140_000))
        self.assertAlmostEqual(r.radio_complex_share, 1 / 3)
        self.assertAlmostEqual(r.radio_rock_share, 1 / 3)
        self.assertAlmostEqual(r.radio_talk_share, 20 / 110)
        self.assertEqual((r.radio_stations_n, r.radio_changes_n, r.radio_off_ms, r.radio_music_ms), (4, 4, 10_000, 90_000))
        self.assertEqual((r.start_station, r.start_station_complex), ("pop", 0))

    def test_only_on_the_air_with_the_sound_on_and_the_player_there(self):
        log = shift("jazz")
        log.add(40_000, "sound_state", muted=True, volume=0.7, audible=True)
        log.add(60_000, "sound_state", **ON)
        log.add(70_000, "radio_air", on=False, station="jazz")  # in the diner
        log.add(90_000, "radio_air", on=True, station="jazz")
        log.add(95_000, "idle_start").add(100_000, "idle_end")
        log.add(110_000, "radio_change", **{"from": "jazz", "to": "pop", "source": "click"})
        r = row(log.end(130_000))
        self.assertEqual((r.radio_jazz_ms, r.radio_pop_ms), (20_000 + 10_000 + 15_000, 20_000))
        self.assertAlmostEqual(r.shift_sound_on_share, 85 / 105)

    def test_muted_all_the_time_is_missing_and_flagged(self):
        for sound in ({"muted": True, "volume": 0.7, "audible": True}, {"muted": False, "volume": 0, "audible": True}, {"muted": False, "volume": 1, "audible": False}):
            r = row(shift("folk", sound).end(60_000))
            self.assertTrue(math.isnan(r.radio_complex_share) and math.isnan(r.radio_talk_share))
            self.assertEqual((r.radio_low_quality, r.jukebox_low_quality), (1, 1))
            self.assertIn("sound_low", r.quality_flags.split(";"))
        r = row(shift("folk", {"muted": False, "volume": 1, "audible": None}).end(60_000))
        self.assertEqual((r.radio_complex_share, r.radio_low_quality), (1, 0))


class Quality(unittest.TestCase):
    def test_a_complete_shift_has_no_flags(self):
        log = shift()
        for f in range(2, 11):
            log.route(30_000 * f, f, "known")
            log.add(30_000 * f + 20_000, "fare_end", fare=f, pickupId="p", destinationId="d", durationMs=20_000, approachMs=3_000, newStreetShare=0.0)
        log.add(200_000, "wall_bounce", fare=5).add(330_000, "tokens_update", fare=10, change=20, reason="fare", total=200)
        log.add(100_000, "perf_sample", medianFps=60, frames=600, windowMs=10_000)
        r = row(log.end(340_000))
        self.assertEqual(r.quality_flags, "")
        self.assertEqual((r.route_n, r.fares_completed, r.fare_ms_mean, r.wall_bounces_n, r.tokens_total, r.low_fps), (9, 9, 20_000, 1, 200, 0))

    def test_flags(self):
        log = TaxiLog(time_scale=4)
        log.add(10_000, "sound_state", **ON).add(20_000, "radio_start", station="pop").add(20_000, "radio_air", on=True, station="pop")
        for f in range(2, 7):
            log.route(20_000 + 5_000 * f, f, "known", untouched=f != 4)
        log.add(100_000, "idle_start").add(200_000, "idle_end")
        r = row(log)
        self.assertEqual(set(r.quality_flags.split(";")), {"mostly_idle", "missing_session_end", "routes_missing", "route_untouched_missing", "time_scaled"})

    def test_command_line(self):
        with tempfile.TemporaryDirectory() as d, redirect_stderr(io.StringIO()):
            src, out, ch = Path(d, "a.ndjson"), Path(d, "m.csv"), Path(d, "c.csv")
            src.write_text("\n".join(json.dumps(e) for e in shift().route(30_000, 2, "new").end(60_000).events()))
            self.assertEqual(cm.main([str(src), "--module", "taxi", "-o", str(out), "--choices", str(ch)]), 0)
            self.assertEqual((len(pd.read_csv(out)), len(pd.read_csv(ch))), (1, 1))
            with self.assertRaises(SystemExit):
                cm.main([str(src), "--module", "kite", "--choices", str(ch)])


if __name__ == "__main__":
    unittest.main()
