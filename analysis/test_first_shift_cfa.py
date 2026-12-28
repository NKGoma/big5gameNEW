"""first_shift_cfa.R on simulated participants. Needs R with lavaan; without it these tests do not run."""

from __future__ import annotations

import csv
import math
import random
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

import pandas as pd

SCRIPT = Path(__file__).resolve().parent / "r" / "first_shift_cfa.R"
INDICATORS = {
    "O": ["artistic_mean", "radio_complex_share", "adventurousness_mean", "intellect_mean"],
    "C": ["self_discipline_mean", "orderliness_mean", "dutifulness_mean", "deliberation_mean", "traffic_rules_mean"],
    "E": ["shared_ride_mean", "diner_seat_mean", "channel_share", "channel_replies_mean", "small_talk_mean", "harbor_mean"],
    "A": ["svo_angle", "stranded_mean", "short_of_money_mean", "voucher_mean", "cut_off_mean"],
    "N": ["map_checking", "setback_presses_per_s", "setback_recovery_ms", "busy_calm_wall_bounces_per_min", "busy_calm_hard_brakes_per_min", "busy_calm_reversals_per_10s"],
}


def has_lavaan() -> bool:
    return shutil.which("Rscript") is not None and subprocess.run(["Rscript", "-e", "library(lavaan)"], capture_output=True).returncode == 0


FIRST_FARE = ["first_wall_bounces_per_min", "first_hard_brakes_per_min", "first_reversals_per_10s"]


def simulate(folder: Path, n: int, seed: int = 4, hours: bool = False) -> None:
    """Every indicator loads 0.65 on its own trait; 5% missing; ten route choices for the split halves.
    The tutorial fare's driving and the gaming hours reflect skill, which also makes busy fares easier."""
    rng = random.Random(seed)
    columns = [(t, c) for t, cs in INDICATORS.items() for c in cs]
    with open(folder / "m.csv", "w", newline="") as fm, open(folder / "c.csv", "w", newline="") as fc:
        m, c = csv.writer(fm), csv.writer(fc)
        m.writerow(["participant_id"] + [name for _, name in columns] + FIRST_FARE + ["gaming_hours"] * hours)
        c.writerow(["participant_id", "choice_index", "trait", "probe", "facet", "occasion", "code"])
        for i in range(n):
            f = {t: rng.gauss(0, 1) for t in INDICATORS}
            skill = rng.gauss(0, 1)
            row: list[object] = [f"p{i}"]
            for t, name in columns:
                x = 0.65 * f[t] + 0.76 * rng.gauss(0, 1)
                if name.startswith("busy_calm"):
                    x -= 0.4 * skill
                elif name == "setback_recovery_ms":
                    x = 800 * math.exp(x / 2)
                elif name == "setback_presses_per_s":
                    x = math.exp(x / 2)
                row.append("" if rng.random() < 0.05 else x)
            row += [0.7 * rng.gauss(0, 1) - 0.7 * skill for _ in FIRST_FARE]
            row += [5 + 3 * skill + 3 * rng.gauss(0, 1)] * hours
            m.writerow(row)
            for k in range(10):
                c.writerow([f"p{i}", k, "O", "route", "adventurousness", k, int(rng.random() < 1 / (1 + math.exp(-1.5 * f["O"])))])


@unittest.skipUnless(has_lavaan(), "R with lavaan is not installed")
class Models(unittest.TestCase):
    def run_script(self, n: int, hours: bool = False) -> dict[str, pd.DataFrame]:
        with tempfile.TemporaryDirectory() as d:
            simulate(Path(d), n, hours=hours)
            r = subprocess.run(["Rscript", str(SCRIPT), f"{d}/m.csv", f"{d}/c.csv", f"{d}/out"], capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)
            return {k: pd.read_csv(Path(d, "out", f"first_shift_{k}.csv")) for k in ("cfa_fit", "cfa_loadings", "split_half", "exploratory_driving")}

    def test_finds_the_loadings_that_were_put_in(self):
        out = self.run_script(400)
        fit = out["cfa_fit"].set_index("model")
        self.assertEqual(list(fit.index), ["O", "C", "E", "A", "N", "C_without_rules", "E_without_small_talk"])
        self.assertEqual(set(fit.status), {"ok"})
        self.assertEqual(dict(fit.indicators), {"O": 3, "C": 5, "E": 6, "A": 5, "N": 3, "C_without_rules": 4, "E_without_small_talk": 5})
        # saturated; five free; the residual covariance of the two channel indicators takes one degree of freedom
        self.assertEqual((fit.df["O"], fit.df["C"], fit.df["E"], fit.df["N"]), (0, 5, 8, 0))
        self.assertTrue(math.isnan(fit.cfi["O"]) and fit.cfi["C"] > 0.95)
        loadings = out["cfa_loadings"]
        plain = loadings[loadings.model.isin(["C", "E", "A"])]
        self.assertTrue(((plain.loading - 0.65).abs() < 0.2).all(), plain)
        self.assertTrue(((fit.omega > 0.6) & (fit.omega < 0.9)).all())
        half = out["split_half"].iloc[0]
        self.assertEqual((half.facet, half.choices), ("adventurousness", 10))
        self.assertAlmostEqual(half.spearman_brown, 2 * half.r_halves / (1 + half.r_halves), 2)

    def test_driving_has_its_own_exploratory_model_with_skill_controls(self):
        for hours, controls in ((False, "first_fare"), (True, "first_fare;gaming_hours")):
            out = self.run_script(400, hours)
            self.assertFalse((out["cfa_loadings"].indicator == "n_driving").any())
            t = out["exploratory_driving"].set_index("predictor")
            self.assertEqual(list(t.index), ["N", *controls.split(";")])
            self.assertEqual((set(t.status), set(t.controls)), ({"ok"}, {controls}))
            self.assertTrue(0.6 < t.estimate["N"] < 0.95, t)
            self.assertGreater(t.estimate["first_fare"], 0.1)  # worse driving from the start, worse on busy fares

    def test_few_participants_give_a_status_not_a_crash(self):
        out = self.run_script(5)
        self.assertEqual(len(out["cfa_fit"]), 7)
        self.assertTrue((out["cfa_fit"].status != "ok").any())
        self.assertGreaterEqual(len(out["exploratory_driving"]), 1)


if __name__ == "__main__":
    unittest.main()
