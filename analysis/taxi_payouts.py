#!/usr/bin/env python3
"""First Shift: the token ledger and the payout CSV (first-shift-big5 PRD sections 4, 7).

    python3 analysis/taxi_payouts.py server/data/<study>/*.ndjson -o payouts.csv --seed 2027 --rate 0.02

For each participant: the tokens on the counter at the end of the shift (`tokens_update`) and the
drawn item of the tip pool (`svo_paid_item`), whose other half goes to another participant. Who
that is, is drawn after data collection exactly as for Lantern Night (festival_payouts.py: a
seeded derangement within each study; nobody is their own recipient). Bonus = own tokens + tip pool
tokens + tokens received, times --rate (config.tokenEuro), rounded to cents.

Only each participant's first session counts; later ones are listed in `flags`. Which sessions
count, the recipient pool and the rate are research decisions: TO VERIFY (OPEN_QUESTIONS.md).
"""

from __future__ import annotations

import argparse
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import compute_metrics as cm  # noqa: E402
import festival_payouts as fp  # noqa: E402

COLUMNS = [
    "study_id",
    "participant_id",
    "session_id",
    "shift_tokens",
    "svo_item",
    "svo_self_tokens",
    "svo_other_tokens",
    "own_tokens",
    "gave_tokens",
    "recipient_id",
    "received_from",
    "received_tokens",
    "total_tokens",
    "bonus",
    "flags",
]


def ledger(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """One entry per participant: the tokens of their first session."""
    by_session: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for e in cm.split_by_module(events).get("taxi", []):
        by_session[e["sessionId"]].append(e)
    by_person: dict[tuple[str, str], list[list[dict[str, Any]]]] = defaultdict(list)
    for evs in by_session.values():
        evs.sort(key=lambda e: e["seq"])
        by_person[(evs[0]["studyId"], evs[0]["participantId"])].append(evs)
    out = []
    for (study, pid), sessions in sorted(by_person.items()):
        sessions.sort(key=lambda evs: (evs[0]["wall"], evs[0]["sessionId"]))
        evs = sessions[0]
        flags = [f"later_session_ignored:{s[0]['sessionId']}" for s in sessions[1:]]
        paid = next((e["payload"] for e in evs if e["type"] == "svo_paid_item"), None)
        if paid is None:
            flags.append("no_paid_item")
        ended = next((e["payload"] for e in evs if e["type"] == "session_end"), None)
        if ended is None or ended["reason"] != "finish":
            flags.append("session_incomplete")
        tokens = [int(e["payload"]["total"]) for e in evs if e["type"] == "tokens_update"]
        shift = tokens[-1] if tokens else 0
        mine = int(paid["self"]) if paid else 0
        theirs = int(paid["other"]) if paid else 0
        out.append(
            {
                "study_id": study,
                "participant_id": pid,
                "session_id": evs[0]["sessionId"],
                "shift_tokens": shift,
                "svo_item": paid["item"] if paid else None,
                "svo_self_tokens": mine,
                "svo_other_tokens": theirs,
                "own_tokens": shift + mine,
                "gave_tokens": theirs,
                "flags": flags,
            }
        )
    return out


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("files", nargs="+", help="NDJSON log files (server/data/<study>/*.ndjson)")
    ap.add_argument("-o", "--output", help="CSV output path (default: stdout)")
    ap.add_argument("--seed", type=int, required=True, help="seed of the recipient draw (record it with the payout)")
    ap.add_argument("--rate", type=float, default=None, help="money per token (config.tokenEuro); omit for tokens only")
    args = ap.parse_args(argv)
    df = fp.payouts(cm.load_events(args.files), args.seed, args.rate, ledger, COLUMNS)
    print(f"{len(df)} participants", file=sys.stderr)
    df.to_csv(args.output or sys.stdout, index=False)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
