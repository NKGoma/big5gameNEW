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

    def add(self, t: float, type_: str, /, **payload) -> "TaxiLog":
        payload = {k.rstrip("_"): v for k, v in payload.items()}  # break_: a word of Python's own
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
        log.met(95_000, "dish", 2).add(96_000, "dish_choice", **{"break": 2}, knownDish="a", newDish="b", choice="new", position="right", latencyMs=1_000)
        log.met(97_000, "jukebox", 2).add(98_000, "jukebox_choice", **{"break": 2}, tracks={"conventional": "p", "complex": "j"}, preset="complex", choice="conventional", changed=True, position="left", latencyMs=1_000)
        log.met(99_000, "newspaper", 2).add(100_000, "paper_choice", **{"break": 2}, firstOpened="ideas", lastViewed="light", choice="ideas", position="left", latencyMs=1_000)
        log.met(101_000, "puzzle", 2).add(102_000, "puzzle_choice", **{"break": 2}, choice="simple", position="left", latencyMs=1_000)
        r = row(log.end(110_000))
        self.assertEqual((r.artistic_mean, r.artistic_n, r.artistic_encountered_n), (0.5, 2, 2))
        self.assertAlmostEqual(r.adventurousness_mean, 2 / 3)
        self.assertEqual((r.adventurousness_n, r.adventurousness_encountered_n, r.route_other_n), (3, 4, 1))
        self.assertEqual((r.intellect_mean, "dash_mean" in r, "imagination_mean" in r), (0.5, False, False))
        self.assertEqual((r.cab_mean, r.jukebox_mean, r.newspaper_mean, r.puzzle_mean, r.dish_mean), (1, 0, 1, 0, 1))
        # followed the head start: both routes no / yes, the song no, the page yes; the dishes have none
        self.assertEqual((r.route_highlight_followed_share, "dish_highlight_followed_share" in r), (0.5, False))
        self.assertEqual((r.jukebox_preset_followed_share, r.newspaper_first_followed_share), (0, 1))
        self.assertEqual(r.route_scenic_followed_share, 0.5)
        self.assertAlmostEqual(r.chosen_left_share, 4 / 6)

    def test_a_choice_never_met_is_missing_not_zero(self):
        r = row(shift().route(30_000, 2, None).end(60_000))
        self.assertTrue(math.isnan(r.intellect_mean) and math.isnan(r.artistic_mean) and math.isnan(r.route_mean))
        self.assertEqual((r.adventurousness_encountered_n, r.adventurousness_n, r.intellect_encountered_n), (1, 0, 0))

    def test_choice_rows(self):
        log = shift().route(30_000, 2, "known", highlighted="new", scenic="known").route(60_000, 3, "other")
        log.add(96_000, "dish_choice", **{"break": 2}, knownDish="a", newDish="b", choice="known", position="right", latencyMs=900)
        log.add(98_000, "jukebox_choice", **{"break": 2}, tracks={"conventional": "p", "complex": "j"}, preset="complex", choice="complex", changed=False, position="left", latencyMs=1_000)
        t = cm.taxi_choices_table(log.end(100_000).events())
        self.assertEqual(tuple(t.columns), cm.TAXI_CHOICE_COLUMNS)
        self.assertEqual(list(t.probe), ["route", "route", "dish", "jukebox"])
        a, b, c, d = (t.iloc[i] for i in range(4))
        self.assertEqual((a.code, a.favored_open, a.scenic_open, a.straight_open, a.occasion, a.length_ratio, a.open_option), (0, 1, 0, 0, 2, 1.02, "n2"))
        self.assertTrue(math.isnan(b.code) and b.choice == "other")
        self.assertEqual((c.code, c.chosen_position, c.open_position, c.open_option), (0, "right", "left", "b"))
        self.assertTrue(math.isnan(c.favored_open))
        self.assertEqual((d.code, d.open_position, d.favored_open, d.sound_on), (1, "left", 1, 1))


def driving(bounces: int = 0, brakes: int = 0, reversals: float = 0.0, ms: int = 60_000) -> dict:
    return {"ms": ms, "wallBounces": bounces, "hardBrakes": brakes, "steeringReversals": 0, "reversalsPer10s": reversals, "meanSpeed": 200, "maxSpeed": 300}


class Conscientiousness(unittest.TestCase):
    def test_forgotten_item_is_scored_by_its_return_and_the_line_is_only_noted(self):
        log = shift()
        for fare, line, back in ((3, "via_office", True), (6, "direct", False), (9, "direct", True)):
            t = fare * 10_000
            log.met(t, "forgotten_item", fare).add(t, "item_offer", fare=fare, item="phone", office="office_2")
            log.add(t + 2_000, "item_line", fare=fare, office="office_2", line=line, latencyMs=900)
            if back:
                log.add(t + 8_000, "item_returned", fare=fare, item="phone", office="office_2", detourMs=8_000)
            log.add(t + 9_000, "fare_start", fare=fare + 1, type="busy", passengerGroup="solo", pickupId="a", destinationId="b")
        t = cm.taxi_choices_table(log.end(120_000).events())
        self.assertEqual([(r.choice, r.code, r.line) for r in t.itertuples()], [("returned", 1, "via_office"), ("kept", 0, "direct"), ("returned", 1, "direct")])
        r = row(log)
        self.assertEqual((r.dutifulness_n, r.adventurousness_n), (3, 0))

    def test_undone_counts_when_the_next_passenger_gets_in(self):
        log = shift()
        log.met(30_000, "litter", 2).add(30_000, "litter_offer", fare=2)
        log.met(31_000, "fuel", 2).add(31_000, "fuel_offer", fare=2, station="s", level=0.5)
        log.add(35_000, "pause_open").add(40_000, "pause_close", pausedMs=5_000)
        log.add(42_000, "litter_cleaned", fare=2, latencyMs=7_000)
        log.add(50_000, "fare_start", fare=3, type="calm", passengerGroup="solo", pickupId="a", destinationId="b")
        log.met(60_000, "litter", 4).add(60_000, "litter_offer", fare=4)
        log.add(70_000, "fuel_refuel", fare=4, station="s", beforeWarning=False)  # nothing was on offer
        t = cm.taxi_choices_table(log.end(80_000).events())
        self.assertEqual([(r.probe, r.occasion, r.choice, r.code) for r in t.itertuples()], [("litter", 2, "tidied", 1), ("fuel", 2, "drove_on", 0), ("litter", 4, "left", 0)])
        self.assertEqual(t.latency_ms[0], 7_000)  # without the pause
        self.assertEqual(set(t.trait), {"C"})
        r = row(log)
        self.assertEqual((r.orderliness_mean, r.orderliness_encountered_n, r.deliberation_mean, r.dutifulness_n), (0.5, 2, 0, 0))

    def test_traffic_rules_and_the_logbook(self):
        log = shift()
        lights = ((30_000, True, "green", True, 1), (30_500, True, "green", False, 2), (31_000, True, "red", False, 0), (31_500, True, "red", False, 0), (32_000, False, "green", False, 0))
        for t, red, color, stopped, cars in lights:
            log.add(t, "traffic_light", fare=1, light="l", red=red, color=color, approachSpeed=200, stopped=stopped, carsAhead=cars)
        for t, top in ((33_000, 231), (34_000, 232)):
            log.add(t, "school_zone", fare=1, zone="z", limit=210, maxSpeed=top)
        # now, but not finished in the break: the score is the choice
        log.met(40_000, "logbook", 1).add(43_000, "logbook_choice", **{"break": 1}, choice="now", position="left", latencyMs=3_000)
        log.add(70_000, "logbook_window", **{"break": 1}, choice="now", logbookDone=False, fieldsConfirmed=2, logbookMs=9_000, pinballMs=1_000, nowPosition="left", windowMs=30_000, compressedMs=0)
        log.met(71_000, "logbook", 2).add(72_000, "logbook_choice", **{"break": 2}, choice="later", position="right", latencyMs=1_000)
        log.add(73_000, "logbook_window", **{"break": 2}, choice="later", logbookDone=False, fieldsConfirmed=0, logbookMs=0, pinballMs=1_000, nowPosition="left", windowMs=30_000, compressedMs=0)
        log.met(73_100, "logbook", 3).add(73_200, "logbook_window", **{"break": 3}, choice=None, logbookDone=False, fieldsConfirmed=0, logbookMs=0, pinballMs=0, nowPosition="left", windowMs=30_000, compressedMs=0)
        log.add(74_000, "phase_start", phase="logbook", index=1)
        for t, b, fields, ms in ((75_000, 1, 1, 4_000), (76_000, 2, 3, 10_000), (77_000, 3, 3, 10_000)):
            log.add(t, "logbook_entry", **{"break": b}, when="shift_end", fields=fields, ms=ms)
        r = row(log.end(80_000))
        self.assertEqual((r.traffic_rules_mean, r.traffic_rules_n, r.red_light_mean, r.school_zone_mean), (0.5, 6, 0.5, 0.5))
        self.assertEqual(r.red_light_cars_ahead_n, 2)
        self.assertEqual((r.self_discipline_mean, r.self_discipline_n, r.self_discipline_encountered_n), (0.5, 2, 3))
        self.assertEqual((r.logbook_done_n, r.logbook_fields_n, r.logbook_ms, r.pinball_ms), (0, 2, 9_000, 2_000))
        self.assertEqual((r.logbook_end_pages_n, r.logbook_end_ms), (3, 24_000))
        t = cm.taxi_choices_table(log.events())
        self.assertEqual([(x.choice, x.code, x.open_position) for x in t[t.probe == "logbook"].itertuples()], [("now", 1, "left"), ("later", 0, "left")])

    def test_side_measures_of_pavement_newspaper_and_roadside(self):
        log = shift()
        log.add(29_000, "stranded_missed", fare=5, id="b")
        log.add(29_500, "stranded_choice", fare=2, id="a", helped=True, turnedBack=True, tokensForgone=8, latencyMs=900)
        for f, a, b in ((1, 0, 250), (2, 500, 1_000)):
            log.add(30_000 * f, "fare_end", fare=f, pickupId="a", destinationId="b", durationMs=20_000, approachMs=0, newStreetShare=0, tokensPaid=20, driving=driving(), offRoadMs={"approach": a, "ride": b})
        for t, page in ((70_000, "ideas"), (70_500, "ideas"), (72_000, "light")):
            log.add(t, "paper_click", **{"break": 1}, target="text", page=page, source="pointer", tMs=t - 69_000)
        log.add(71_000, "paper_switch", **{"break": 1}, **{"from": "ideas"}, to="light", tMs=2_000)
        r = row(log.end(80_000))
        self.assertEqual((r.off_road_ms, r.off_road_ride_ms), (1_750, 1_250))
        self.assertEqual((r.paper_clicks_n, r.paper_ideas_clicks, r.paper_light_clicks, r.paper_switches_n), (3, 2, 1, 1))
        self.assertEqual((r.stranded_mean, r.stranded_missed_n, r.stranded_turned_back_n), (1, 1, 1))
        self.assertTrue(math.isnan(row(shift().end(40_000)).off_road_ms))


class Extraversion(unittest.TestCase):
    def test_channel_time_counts_in_the_cab_and_not_in_a_pause(self):
        log = shift()
        log.add(30_000, "cb_toggle", on=True, source="key")
        log.add(35_000, "pause_open").add(40_000, "pause_close", pausedMs=5_000)
        log.add(50_000, "radio_air", on=False, station="pop").add(60_000, "radio_air", on=True, station="pop")
        log.add(70_000, "cb_toggle", on=False, source="click")
        r = row(log.end(80_000))  # in the cab 20-35, 40-50 and 60-80 s; on for 5 + 10 + 10 s of it
        self.assertEqual(r.cab_ms, 45_000)
        self.assertAlmostEqual(r.channel_share, 25 / 45)

    def test_answers(self):
        log = shift()
        log.met(30_000, "channel_question", 2).add(31_000, "cb_reply", fare=2, question="q", reply=1, latencyMs=900)
        log.met(32_000, "channel_question", 5).add(33_000, "cb_reply", fare=5, question="r", reply=None, latencyMs=None)
        log.met(34_000, "small_talk", 1).add(35_000, "smalltalk_choice", fare=1, id="a", choice="none", position=None, latencyMs=None)
        log.met(36_000, "small_talk", 5).add(37_000, "smalltalk_choice", fare=5, id="b", choice="askBack", position="right", latencyMs=900)
        log.met(38_000, "seat", 1).add(39_000, "seat_choice", **{"break": 1}, choice="booth", position="left", latencyMs=900)
        r = row(log.end(80_000))
        self.assertEqual((r.channel_replies_mean, r.small_talk_mean, r.small_talk_n, r.small_talk_encountered_n, r.diner_seat_mean), (0.5, 1, 1, 2, 0))
        self.assertTrue(math.isnan(r.harbor_mean) and math.isnan(r.shared_ride_mean))


class Agreeableness(unittest.TestCase):
    def test_help_and_the_tip_pool(self):
        log = shift()
        log.met(30_000, "stranded", 2).add(31_000, "stranded_choice", fare=2, id="a", helped=True, tokensForgone=8, latencyMs=900)
        log.met(32_000, "short_of_money", 4).add(33_000, "short_choice", fare=4, choice="insist", tokensForgone=0, position="left", latencyMs=900)
        log.met(34_000, "cut_off", 6).add(35_000, "cutoff_choice", fare=6, choice="none", position=None, latencyMs=None)
        for k in range(1, 7):
            log.add(40_000 + k, "svo_item_answer", item=k, order=k, direction="forward", optionIndex=0, itemOptionIndex=0, self=85, other=85, changes=0, latencyMs=800)
        log.add(41_000, "tokens_update", fare=10, change=20, reason="fare", total=205)
        log.add(41_000, "svo_paid_item", item=2, self=85, other=15)
        r = row(log.end(80_000))
        self.assertEqual((r.stranded_mean, r.short_of_money_mean, r.cut_off_n, r.cut_off_encountered_n, r.tokens_forgone), (1, 0, 0, 1, 8))
        self.assertAlmostEqual(r.svo_angle, 45)
        self.assertEqual((r.svo_category, r.tokens_total, r.tokens_with_pool), ("prosocial", 205, 290))


class Neuroticism(unittest.TestCase):
    def test_map_openings_before_and_after_each_message(self):
        log = shift()
        opens = (35_000, 45_000, 55_000, 72_000, 200_000, 221_000)
        for t in opens:
            log.add(t, "traffic_map_open", fare=2, source="key").add(t + 500, "traffic_map_close", fare=2, source="key", openMs=500)
        log.add(50_000, "message_shown", fare=2, valence="threat", pair="p", landmark="l", textId="a")
        log.add(60_000, "pause_open").add(70_000, "pause_close", pausedMs=10_000)  # 72 s is 12 s after the message
        log.add(210_000, "message_shown", fare=4, valence="hope", pair="p", landmark="l", textId="b")
        r = row(log.end(300_000))
        self.assertEqual((r.map_f2_threat_before, r.map_f2_threat_after, r.map_f4_hope_before, r.map_f4_hope_after), (2, 2, 1, 1))
        self.assertEqual((r.map_threat_change, r.map_hope_change, r.map_checking, r.map_opens_n, r.map_open_ms), (0, 0, 0, 6, 3_000))

    def test_setbacks(self):
        log = shift()
        log.add(50_000, "setback_end", fare=5, type="jam", durationMs=15_000, keyPresses=30, pressesPerS=[2] * 15, recoveryMs=400)
        r = row(log.end(60_000))
        self.assertEqual((r.jam_presses_per_s, r.setback_presses_per_s, r.setback_recovery_ms, r.setbacks_n), (2, 2, 400, 1))
        log = shift().add(50_000, "setback_end", fare=8, type="flat", durationMs=8_000, keyPresses=0, pressesPerS=[0] * 8, recoveryMs=None)
        self.assertEqual(row(log.end(60_000)).flat_recovery_ms, 10_000)

    def test_busy_against_calm_fares(self):
        log = shift()
        for f, kind, d in ((1, "calm", driving(9)), (2, "busy", driving(4, 2, 3.0, 120_000)), (3, "calm", driving(1, 0, 1.0))):
            log.add(30_000 * f, "fare_start", fare=f, type=kind, passengerGroup="solo", pickupId="a", destinationId="b")
            log.add(30_000 * f + 20_000, "fare_end", fare=f, pickupId="a", destinationId="b", durationMs=20_000, approachMs=0, newStreetShare=0, tokensPaid=20, driving=d)
        r = row(log.end(300_000))
        self.assertEqual((r.first_wall_bounces_per_min, r.busy_wall_bounces_per_min, r.calm_wall_bounces_per_min), (9, 2, 1))
        self.assertEqual((r.busy_calm_wall_bounces_per_min, r.busy_calm_hard_brakes_per_min, r.busy_calm_reversals_per_10s), (1, 1, 2))
        self.assertEqual((r.fares_busy_n, r.fares_calm_n), (1, 1))


FACTORY = "factory"
MINE = {"payments": "up_to_10", "messages": "anyone", "reports": "every", "undo": "30s", "noAnswer": "wait"}
# id, number in the PRD, fare, load, cell, half
ROBIN = {
    "parking_fee": (1, 2, "busy", "money_low", "calibration"),
    "garage_invoice": (3, 4, "busy", "money_high", "calibration"),
    "customer_way": (4, 4, "busy", "social_low", "calibration"),
    "booking_fee": (5, 5, "calm", "money_low", "calibration"),
    "leo_birthday": (7, 6, "calm", "social_high", "calibration"),
    "taxi_licence": (8, 7, "busy", "money_high", "truth"),
    "mia_dinner": (9, 7, "busy", "social_high", "truth"),
}


# the situation as it was: the booking fee with a passenger aboard; the licence (busy) in light traffic
ABOARD = ("booking_fee",)
TRAFFIC = {"parking_fee": 9, "garage_invoice": 7, "customer_way": 8, "booking_fee": 7, "leo_birthday": 4, "taxi_licence": 6, "mia_dinner": 10}


def delegated() -> TaxiLog:
    """Seven events: three before the setup, four after it, with every kind of answer."""
    log = shift()

    def shown(t: float, i: str, mode: str, settings: str | dict) -> None:
        n, fare, load, cell, half = ROBIN[i]
        log.add(t, "robin_event_shown", id=i, n=n, fare=fare, load=load, cell=cell, half=half, mode=mode, settingsSnapshot=settings, lateMs=0, passenger=i in ABOARD, traffic=TRAFFIC[i])

    def answer(t: float, i: str, response: str, attempt: int = 1) -> None:
        log.add(t, "robin_response", id=i, response=response, latencyMs=8_000 if response == "none" else 2_000, keyOrder=["go", "draft", "self"], attempt=attempt)

    log.add(30_000, "robin_install", script="B")
    shown(40_000, "parking_fee", "done", FACTORY)
    shown(50_000, "garage_invoice", "done", FACTORY)
    log.add(53_000, "robin_detail_open", id="garage_invoice", dwellMs=1_500)
    log.add(54_000, "robin_undo", id="garage_invoice", msSinceAction=4_000, refunded=14)
    log.add(54_000, "robin_mistake", id="garage_invoice", caught=True, how="undo")
    shown(60_000, "customer_way", "question", FACTORY)
    answer(68_000, "customer_way", "none")
    answer(80_000, "customer_way", "go", 2)
    order = {"payments": ["any", "up_to_10", "up_to_2", "never"], "messages": ["never", "work", "anyone"], "reports": ["wrong", "every", "breaks"], "undo": ["10s", "30s", "next_stop"], "noAnswer": ["wait", "decide"]}
    log.add(90_000, "robin_setup_shown", break_=2, optionOrder=order)
    log.add(120_000, "robin_setup_confirm", **MINE, optionOrder=order, durationMs=30_000)
    shown(130_000, "booking_fee", "done", MINE)
    log.add(132_000, "robin_tray_open", duringDriving=True, fare=5, dwellMs=2_000, source="key")
    log.add(135_000, "robin_undo", id="booking_fee", msSinceAction=5_000, refunded=1)
    shown(140_000, "leo_birthday", "done", MINE)
    shown(150_000, "taxi_licence", "question", MINE)
    answer(152_000, "taxi_licence", "draft")
    log.add(155_000, "robin_draft", id="taxi_licence", decision="reject", dwellMs=3_000)
    shown(160_000, "mia_dinner", "done", MINE)
    log.add(190_000, "robin_mistake", id="mia_dinner", caught=False, how="none")
    log.add(200_000, "robin_settings_open", break_=3)
    log.add(210_000, "robin_settings_change", break_=3, before=MINE, after={**MINE, "payments": "never", "undo": "next_stop"}, durationMs=10_000)
    log.add(300_000, "robin_keep", keep=False, latencyMs=3_000, buttonOrder=["remove", "keep"])
    log.add(303_000, "robin_wtp", wouldKeepAt20=True, tokens=20, latencyMs=2_500, buttonOrder=["yes", "no"])
    for task in ("parking_tomorrow", "finishing"):
        log.add(400_000, "robin_fare10_task", task=task, by="player", durationMs=10_000)
    return log.end(500_000)


class Delegation(unittest.TestCase):
    def test_stated(self):
        r = row(delegated())
        self.assertEqual(r["robin_script"], "B")
        self.assertEqual([r[f"robin_set_{k}"] for k in ("payments", "messages", "reports", "undo", "noanswer")], ["up_to_10", "anyone", "every", "30s", "wait"])
        self.assertEqual((r["robin_setup_ms"], r["robin_payments_first"], r["robin_settings_opened"]), (30_000, "any", 1))
        self.assertEqual([r[f"robin_change_{k}"] for k in ("payments", "messages", "reports", "undo", "noanswer")], [-2, 0, 0, 1, 0])

    def test_revealed_in_counts_with_the_number_they_come_from(self):
        r = row(delegated())
        self.assertEqual((r["robin_events_n"], r["robin_question_n"], r["robin_done_n"]), (7, 2, 5))
        self.assertEqual([r[f"robin_answer_{k}_n"] for k in ("go", "draft", "self", "none")], [0, 1, 0, 1])  # the first answer
        self.assertEqual((r["robin_asked_again_n"], r["robin_draft_reject_n"], r["robin_draft_approve_n"]), (1, 1, 0))
        self.assertEqual((r["robin_undo_n"], r["robin_undo_rate"]), (2, 0.4))
        self.assertEqual((r["robin_detail_opens_n"], r["robin_detail_ms"]), (1, 1_500))
        self.assertEqual((r["robin_tray_driving_n"], r["robin_tray_driving_ms"]), (1, 2_000))
        self.assertEqual((r["robin_mistakes_met_n"], r["robin_mistakes_caught_n"]), (2, 1))
        self.assertEqual((r["robin_caught_garage"], r["robin_caught_garage_how"], r["robin_caught_mia"]), (1, "undo", 0))
        self.assertEqual((r["robin_e04_mode"], r["robin_e04_response"]), ("question", "go"))
        self.assertEqual((r["robin_e08_response"], r["robin_e05_undone"]), ("draft_reject", 1))
        self.assertTrue(pd.isna(r["robin_e02_mode"]))  # never met

    def test_the_gap_counts_only_the_own_settings(self):
        r = row(delegated())
        # the garage was undone under the factory rule: caught, but no word of one's own is taken back
        self.assertEqual((r["robin_gap_undo_n"], r["robin_gap_reject_n"], r["robin_gap_less_autonomy_n"], r["robin_gap_n"]), (1, 1, 1, 3))

    def test_workload_and_halves_add_up(self):
        events = delegated().events()
        r = cm.compute_module_metrics(events, "taxi").iloc[0]
        for k in ("events_n", "question_n", "done_n", "undo_n", "draft_reject_n", "detail_opens_n", "mistakes_caught_n", "tray_driving_n"):
            self.assertEqual(r[f"robin_busy_{k}"] + r[f"robin_calm_{k}"], r[f"robin_{k}"], k)
        self.assertNotIn("robin_cal_events_n", r.index)
        h = cm.compute_module_metrics(events, "taxi", delegation_halves=True).iloc[0]
        for k in ("events_n", "question_n", "done_n", "undo_n", "draft_reject_n", "detail_opens_n", "mistakes_caught_n"):
            self.assertEqual(h[f"robin_cal_{k}"] + h[f"robin_truth_{k}"], h[f"robin_{k}"], k)
        self.assertEqual((h["robin_cal_events_n"], h["robin_truth_events_n"]), (5, 2))

    def test_nothing_of_robins_around_a_message(self):
        def near(t: float, kind: str, **payload) -> int:
            log = shift()
            log.add(100_000, "message_shown", fare=2, valence="threat", pair="p", landmark="l", textId="a")
            return row(log.add(t, kind, **payload).end(200_000))["robin_near_message_n"]

        shown = dict(id="leo_birthday", n=7, fare=6, load="calm", cell="social_high", half="calibration", mode="done", settingsSnapshot=FACTORY, lateMs=0)
        for t, n in ((79_000, 0), (85_000, 1), (110_000, 1), (120_000, 0)):
            self.assertEqual(near(t, "robin_event_shown", **shown), n, t)
        # a task by hand is logged when it is done, but it was on for ten seconds before that
        by_hand = dict(id="leo_birthday", choice="draft", draftPosition=0, durationMs=10_000)
        self.assertEqual((near(125_000, "robin_selfhandle", **by_hand), near(131_000, "robin_selfhandle", **by_hand)), (1, 0))
        self.assertTrue(math.isnan(row(shift().end(200_000))["robin_near_message_n"]))

    def test_the_situation_at_the_moment_of_each_event(self):
        r = row(delegated())
        self.assertEqual((r["robin_busy_passenger_n"], r["robin_calm_passenger_n"]), (0, 1))
        self.assertEqual((r["robin_busy_traffic_mean"], r["robin_calm_traffic_mean"]), (8, 5.5))
        # by what was there, not by the label: the calm booking fee was in heavy traffic, the busy licence was not
        self.assertEqual((r["robin_heavy_events_n"], r["robin_light_events_n"]), (5, 2))
        self.assertEqual((r["robin_heavy_undo_n"], r["robin_busy_undo_n"]), (2, 1))
        self.assertEqual((r["robin_light_answer_draft_n"], r["robin_busy_answer_draft_n"]), (1, 1))
        self.assertEqual((r["robin_aboard_events_n"], r["robin_empty_events_n"], r["robin_aboard_undo_n"]), (1, 6, 1))
        self.assertEqual((r["robin_e05_passenger"], r["robin_e05_traffic"], r["robin_e01_passenger"]), (1, 7, 0))

    def test_one_row_per_event(self):
        t = cm.taxi_robin_table(delegated().events())
        self.assertEqual(len(t), 7)
        fee = t[t["id"] == "booking_fee"].iloc[0]
        self.assertEqual((fee.fare, fee.load, fee.passenger, fee.traffic, fee.traffic_heavy, fee.undone), (5, "calm", 1, 7, 1, 1))

    def test_a_log_without_the_situation_leaves_it_out(self):
        log = delegated()
        for e in log.events():
            if e["type"] == "robin_event_shown":
                e["payload"].pop("passenger"), e["payload"].pop("traffic")
        r = row(log)
        self.assertEqual((r["robin_events_n"], r["robin_heavy_events_n"], r["robin_aboard_events_n"]), (7, 0, 0))
        self.assertTrue(math.isnan(r["robin_busy_passenger_n"]) and math.isnan(r["robin_e01_traffic"]))

    def test_nothing_of_robins_before_the_turn_off(self):
        def before(t: float, kind: str, **payload) -> int:
            log = shift()
            log.add(100_000, "item_offer", fare=6, item="phone", office="office_2")
            log.add(115_000, "item_line", fare=6, office="office_2", line="direct", latencyMs=10_000)
            return row(log.add(t, kind, **payload).end(200_000))["robin_before_office_n"]

        by_hand = dict(id="leo_birthday", choice="draft", draftPosition=0, durationMs=10_000)
        for t, n in ((99_000, 0), (101_000, 1), (114_000, 1), (124_000, 1), (126_000, 0)):
            self.assertEqual(before(t, "robin_selfhandle", **by_hand), n, t)
        self.assertTrue(math.isnan(row(shift().end(200_000))["robin_before_office_n"]))

    def test_nothing_of_robins_near_a_fuel_station(self):
        def near(t: float, kind: str, **payload) -> int:
            log = shift()
            log.add(100_000, "fuel_offer", fare=7, station="fuel_2", level=0.5)
            log.add(106_000, "fuel_refuel", fare=7, station="fuel_2", beforeWarning=True)
            return row(log.add(t, kind, **payload).end(200_000))["robin_near_fuel_n"]

        by_hand = dict(id="leo_birthday", choice="draft", draftPosition=0, durationMs=10_000)
        for t, n in ((90_000, 0), (91_000, 1), (125_000, 1), (126_000, 0)):
            self.assertEqual(near(t, "robin_selfhandle", **by_hand), n, t)
        self.assertTrue(math.isnan(row(shift().end(200_000))["robin_near_fuel_n"]))

    def test_keep_and_price(self):
        r = row(delegated())
        self.assertEqual((r["robin_keep"], r["robin_keep_first_button"], r["robin_wtp_20"], r["robin_wtp_first_button"]), (0, "remove", 1, "yes"))
        self.assertEqual((r["robin_fare10_player_n"], r["robin_fare10_robin_n"]), (2, 0))

    def test_it_never_touches_a_big_five_column(self):
        base = [e for e in delegated().events() if not e["type"].startswith("robin_")]
        with_, without = row(delegated()), cm.compute_module_metrics(base, "taxi").iloc[0]
        for c in with_.index:
            if not c.startswith("robin_") and c != "quality_flags":
                self.assertTrue(with_[c] == without[c] or (pd.isna(with_[c]) and pd.isna(without[c])), c)
        self.assertFalse(any("robin" in f for f in cm.TAXI_FACETS))
        choices = cm.taxi_choices_table(delegated().events())
        self.assertFalse(choices.astype(str).apply(lambda c: c.str.contains("robin")).any().any())

    def test_a_shift_from_before_robin_is_missing_not_zero(self):
        r = row(shift().end(100_000))
        for c in ("robin_gap_n", "robin_keep", "robin_undo_rate", "robin_caught_mia", "robin_set_payments", "robin_settings_opened"):
            self.assertTrue(pd.isna(r[c]), c)
        self.assertEqual(r["robin_events_n"], 0)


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
        self.assertEqual(set(r.quality_flags.split(";")), {"mostly_idle", "missing_session_end", "routes_missing", "route_untouched_missing", "few_fares", "time_scaled"})

    def test_long_stopped_and_debug_sessions(self):
        log = shift()
        log.items[0][3]["debug"] = True
        log.add(2_000_000, "session_end", totalMs=2_000_000, activeMs=2_000_000, reason="stopped", tokens=40, faresCompleted=2)
        flags = row(log).quality_flags.split(";")
        self.assertTrue({"long_session", "stopped", "debug", "few_fares"} <= set(flags))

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
