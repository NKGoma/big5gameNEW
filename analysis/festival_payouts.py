#!/usr/bin/env python3
"""Lantern Night: the token ledger and the payout CSV (festival PRD sections 6.2, 10; redesign spec §5).

    python3 analysis/festival_payouts.py server/data/<study>/*.ndjson -o payouts.csv --seed 2027 --rate 0.01

The ledger is derived from the logs, not written separately: for each participant, the paid SVO
item (`svo_paid_item`) and every crate delivered (`delivery_complete`, sunset deliveries
included). Tokens for "you" are the participant's own; tokens for "another participant" go to a
recipient drawn after data collection: a seeded random derangement within each study (Sattolo's
algorithm: one cycle, so nobody is their own recipient and everybody receives from exactly one
allocator). Each bonus = own tokens + tokens received (+ compensation effects when that module
exists, F9). With --rate, the bonus in money is tokens x rate, rounded to cents.

Only each participant's first session counts (a reload starts the session again; later sessions
are listed in `flags`; of logs from the old two-day festival, only day 2 sessions pay). Which sessions count, the recipient pool and the rate are
research decisions: TO VERIFY (OPEN_QUESTIONS.md).
"""

from __future__ import annotations

import argparse
import random
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any, Callable

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import compute_metrics as cm  # noqa: E402

COLUMNS = [
    "study_id",
    "participant_id",
    "session_id",
    "svo_self_tokens",
    "svo_other_tokens",
    "delivery_self_tokens",
    "delivery_other_tokens",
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
    """One entry per participant with a paying session: the tokens their choices decided."""
    festival = cm.split_by_module(events).get("festival", [])
    by_session: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for e in festival:
        by_session[e["sessionId"]].append(e)
    day2: dict[tuple[str, str], list[list[dict[str, Any]]]] = defaultdict(list)
    for evs in by_session.values():
        evs.sort(key=lambda e: e["seq"])
        start = next((e for e in evs if e["type"] == "session_start"), None)
        # Lantern Night sessions carry no day (one session); of the old two-day logs only day 2 pays
        if start is None or start["payload"].get("day", 2) != 2:
            continue
        day2[(evs[0]["studyId"], evs[0]["participantId"])].append(evs)
    out = []
    for (study, pid), sessions in sorted(day2.items()):
        sessions.sort(key=lambda evs: (evs[0]["wall"], evs[0]["sessionId"]))
        evs = sessions[0]
        flags = [f"later_session_ignored:{s[0]['sessionId']}" for s in sessions[1:]]
        paid = [e["payload"] for e in evs if e["type"] == "svo_paid_item"]
        done = [e["payload"] for e in evs if e["type"] == "delivery_complete"]
        if not paid:
            flags.append("no_paid_item")
        if not any(e["type"] == "bonus_summary" for e in evs):
            flags.append("session_incomplete")
        svo_self = int(paid[0]["self"]) if paid else 0
        svo_other = int(paid[0]["other"]) if paid else 0
        d_self = sum(int(p["tokens"]) for p in done if p["beneficiary"] == "self")
        d_other = sum(int(p["tokens"]) for p in done if p["beneficiary"] == "other")
        out.append(
            {
                "study_id": study,
                "participant_id": pid,
                "session_id": evs[0]["sessionId"],
                "svo_self_tokens": svo_self,
                "svo_other_tokens": svo_other,
                "delivery_self_tokens": d_self,
                "delivery_other_tokens": d_other,
                "own_tokens": svo_self + d_self,
                "gave_tokens": svo_other + d_other,
                "flags": flags,
            }
        )
    return out


def derangement(ids: list[str], seed: int) -> dict[str, str]:
    """Allocator -> recipient: a seeded single cycle over the sorted ids (never self). Needs 2+."""
    order = sorted(ids)
    if len(order) < 2:
        return {}
    rng = random.Random(seed)
    perm = list(range(len(order)))
    # Sattolo's algorithm: a uniformly random cyclic permutation
    for i in range(len(perm) - 1, 0, -1):
        j = rng.randrange(i)
        perm[i], perm[j] = perm[j], perm[i]
    return {order[i]: order[perm[i]] for i in range(len(order))}


def payouts(
    events: list[dict[str, Any]],
    seed: int,
    rate: float | None = None,
    ledger_of: Callable[[list[dict[str, Any]]], list[dict[str, Any]]] = ledger,
    columns: list[str] = COLUMNS,
) -> pd.DataFrame:
    """`ledger_of` and `columns`: the ledger of another location (taxi_payouts.py)."""
    entries = ledger_of(events)
    by_study: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for e in entries:
        by_study[e["study_id"]].append(e)
    rows = []
    for study, es in sorted(by_study.items()):
        # one draw per study, seeded by the seed and the study id (stable across runs)
        to = derangement([e["participant_id"] for e in es], hash_seed(seed, study))
        given = {e["participant_id"]: e["gave_tokens"] for e in es}
        received_from = {r: a for a, r in to.items()}
        for e in es:
            pid = e["participant_id"]
            flags = list(e["flags"])
            if not to:
                flags.append("no_other_participant")
            frm = received_from.get(pid)
            received = given[frm] if frm else 0
            total = e["own_tokens"] + received
            rows.append(
                {
                    **{k: v for k, v in e.items() if k != "flags"},
                    "recipient_id": to.get(pid),
                    "received_from": frm,
                    "received_tokens": received,
                    "total_tokens": total,
                    "bonus": round(total * rate, 2) if rate is not None else None,
                    "flags": ";".join(flags),
                }
            )
    return pd.DataFrame(rows, columns=columns)


def hash_seed(seed: int, study: str) -> int:
    """A stable integer from the seed and the study id (Python's own hash() is salted per run)."""
    h = 0x811C9DC5
    for ch in f"{seed}:{study}":
        h ^= ord(ch)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("files", nargs="+", help="NDJSON log files (server/data/<study>/*.ndjson)")
    ap.add_argument("-o", "--output", help="CSV output path (default: stdout)")
    ap.add_argument("--seed", type=int, required=True, help="seed of the recipient draw (record it with the payout)")
    ap.add_argument("--rate", type=float, default=None, help="money per token (config.tokenRate); omit for tokens only")
    args = ap.parse_args(argv)
    events = cm.load_events(args.files)
    df = payouts(events, args.seed, args.rate)
    print(f"{len(df)} participants with a paying session", file=sys.stderr)
    if args.output:
        df.to_csv(args.output, index=False)
    else:
        df.to_csv(sys.stdout, index=False)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
