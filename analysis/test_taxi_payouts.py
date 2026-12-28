"""First Shift payouts: python3 -m unittest discover -s analysis"""

from __future__ import annotations

import sys
import unittest
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import festival_payouts as fp  # noqa: E402
import taxi_payouts as tp  # noqa: E402


def session(pid: str, total: int, paid: tuple[int, int] | None, sid: str = "a", wall: str = "2026-12-01T10:00:00.000Z"):
    rows: list[tuple[str, dict[str, Any]]] = [
        ("session_start", {"module": "taxi"}),
        ("tokens_update", {"fare": 1, "change": 20, "reason": "fare", "total": 20}),
        ("tokens_update", {"fare": 10, "change": 20, "reason": "fare", "total": total}),
    ]
    if paid:
        rows.append(("svo_paid_item", {"item": 3, "self": paid[0], "other": paid[1]}))
        rows.append(("session_end", {"reason": "finish"}))
    return [
        {
            "type": t,
            "payload": p,
            "seq": i,
            "t": i * 1000,
            "wall": wall,
            "studyId": "s",
            "participantId": pid,
            "sessionId": f"{pid}_{sid}",
        }
        for i, (t, p) in enumerate(rows)
    ]


class TaxiPayouts(unittest.TestCase):
    def setUp(self) -> None:
        self.events = session("p1", 200, (85, 15)) + session("p2", 191, (70, 70)) + session("p3", 234, (50, 100))
        self.df = tp.fp.payouts(self.events, 7, 0.02, tp.ledger, tp.COLUMNS).set_index("participant_id")

    def test_everyone_receives_from_exactly_one_other_person(self) -> None:
        self.assertEqual(sorted(self.df["recipient_id"]), ["p1", "p2", "p3"])
        self.assertTrue((self.df["recipient_id"] != self.df.index).all())

    def test_the_sums(self) -> None:
        gave = {"p1": 15, "p2": 70, "p3": 100}
        own = {"p1": 285, "p2": 261, "p3": 284}
        for pid, row in self.df.iterrows():
            self.assertEqual(row["own_tokens"], own[pid])
            self.assertEqual(row["received_tokens"], gave[row["received_from"]])
            self.assertEqual(row["total_tokens"], own[pid] + gave[row["received_from"]])
            self.assertEqual(row["bonus"], round(row["total_tokens"] * 0.02, 2))
            self.assertEqual(row["flags"], "")

    def test_first_session_counts_and_unfinished_ones_are_flagged(self) -> None:
        later = session("p1", 100, None, "b", "2026-12-02T10:00:00.000Z")
        df = fp.payouts(later + self.events + session("p4", 40, None), 7, None, tp.ledger, tp.COLUMNS)
        df = df.set_index("participant_id")
        self.assertEqual(df.loc["p1", "shift_tokens"], 200)
        self.assertEqual(df.loc["p1", "flags"], "later_session_ignored:p1_b")
        self.assertEqual(df.loc["p4", "flags"], "no_paid_item;session_incomplete")
        self.assertEqual(df.loc["p4", "own_tokens"], 40)


if __name__ == "__main__":
    unittest.main()
