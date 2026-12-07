"""Tests for analysis/festival_payouts.py: python3 -m unittest discover -s analysis"""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

import json

import pandas as pd

import festival_payouts as fp
from test_compute_metrics import SVO_PUBLISHED, festival_day1_log, festival_day2_log

# item 6 is paid in the test logs: option 0 is (100, 50), option 8 is (85, 85)
KEEP = {k: 0 for k in range(1, 7)}
GIVE = {**KEEP, 6: 8}


def keep_log(pid: str, session: str = "s", wall: str = "2026-01-01T10:00:00.000Z"):
    # every crate for "you": menu 1 near (5), menu 2 canal (12)
    return festival_day2_log(pid=pid, session=f"{session}-{pid}", picks=KEEP, deliveries=["near", "canal"], wall=wall)


def give_log(pid: str):
    # every crate for "another participant": menu 1 far (12), menu 2 near (8)
    return festival_day2_log(pid=pid, session=f"s-{pid}", picks=GIVE, deliveries=["far", "near"])


class PayoutTest(unittest.TestCase):
    def test_keep_and_give_bonuses(self):
        events = keep_log("keeper").events + give_log("giver").events
        df = fp.payouts(events, seed=1, rate=0.01).set_index("participant_id")
        k, g = df.loc["keeper"], df.loc["giver"]
        self.assertEqual(k["svo_self_tokens"], SVO_PUBLISHED[6][0][0])
        self.assertEqual(k["own_tokens"], 100 + 5 + 12)
        self.assertEqual(k["gave_tokens"], 50)
        self.assertEqual(g["own_tokens"], 85)
        self.assertEqual(g["gave_tokens"], 85 + 12 + 8)
        # two participants: each is the other's recipient
        self.assertEqual(k["recipient_id"], "giver")
        self.assertEqual(g["recipient_id"], "keeper")
        self.assertEqual(k["received_tokens"], 105)
        self.assertEqual(g["received_tokens"], 50)
        self.assertEqual(k["total_tokens"], 117 + 105)
        self.assertEqual(g["total_tokens"], 85 + 50)
        self.assertAlmostEqual(k["bonus"], 2.22)
        self.assertEqual(k["flags"], "")

    def test_derangement_never_self_and_seeded(self):
        ids = [f"p{i:02d}" for i in range(12)]
        for seed in range(50):
            to = fp.derangement(ids, seed)
            self.assertTrue(all(a != r for a, r in to.items()))
            self.assertEqual(sorted(to.values()), sorted(ids))  # everyone receives exactly once
        self.assertEqual(fp.derangement(ids, 3), fp.derangement(list(reversed(ids)), 3))
        self.assertNotEqual(fp.derangement(ids, 3), fp.derangement(ids, 4))

    def test_total_tokens_given_equal_total_received(self):
        events = []
        for i in range(7):
            events += (keep_log if i % 2 else give_log)(f"p{i}").events
        df = fp.payouts(events, seed=9)
        self.assertEqual(df["gave_tokens"].sum(), df["received_tokens"].sum())
        self.assertTrue(df["bonus"].isna().all())

    def test_day1_only_and_alone_and_later_sessions(self):
        events = festival_day1_log(pid="d1").events + keep_log("solo").events
        df = fp.payouts(events, seed=1)
        self.assertEqual(list(df["participant_id"]), ["solo"])
        self.assertEqual(df.iloc[0]["flags"], "no_other_participant")
        self.assertEqual(df.iloc[0]["received_tokens"], 0)
        # a second day 2 session of the same participant is not paid again
        later = keep_log("solo", session="t", wall="2026-01-02T10:00:00.000Z")
        df = fp.payouts(events + later.events + give_log("other").events, seed=1).set_index("participant_id")
        self.assertEqual(df.loc["solo", "own_tokens"], 117)
        self.assertIn("later_session_ignored:t-solo", df.loc["solo", "flags"])

    def test_cli(self):
        with tempfile.TemporaryDirectory() as d:
            log = Path(d) / "log.ndjson"
            log.write_text("\n".join(json.dumps(e) for e in keep_log("a").events + give_log("b").events) + "\n")
            out = Path(d) / "payouts.csv"
            self.assertEqual(fp.main([str(log), "-o", str(out), "--seed", "5", "--rate", "0.02"]), 0)
            df = pd.read_csv(out)
            self.assertEqual(list(df.columns), fp.COLUMNS)
            self.assertEqual(len(df), 2)


if __name__ == "__main__":
    unittest.main()
