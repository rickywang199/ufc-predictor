"""Unit tests for assign_styles.py.

Run from the repo root:
    model/.venv/bin/python -m unittest discover -s model/unsupervised -p "test_*.py" -v

Everything runs on made-up fighters and a fake connection. Nothing connects to the database,
imports model/data.py, or writes to model/cache/ or model/artifacts/.
"""
import contextlib
import io
import subprocess
import sys
import tempfile
import types
import unittest
import warnings
from pathlib import Path
from unittest import mock

import joblib
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.exceptions import InconsistentVersionWarning
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sqlalchemy.exc import OperationalError

import assign_styles
import clusters
from test_clusters import make_fighters

STYLED = 180
FEW_FIGHTS, NO_STATS = "few-fights", "no-stats"
FIGHTERS = STYLED + 2


class FakeResult:
    def __init__(self, rows=(), rowcount=-1):
        self.rows, self.rowcount = rows, rowcount

    def mappings(self):
        return self

    def all(self):
        return self.rows


class FakeDatabase:
    """Stands in for the data.py module, its ENGINE and the open connection.

    Applies the UPDATE to a copy of the rows and keeps it only on commit, like a transaction.
    """

    def __init__(self, fighters, per_fight, averages):
        self.fighters, self.per_fight, self.averages = fighters, per_fight, averages
        self.stored = {i: (None, None) for i in fighters["id"]}
        self.statements, self.committed, self.rolled_back = [], False, False
        self.missed_rows = 0
        self.ENGINE = self

    # data.py
    def get_fighters(self, conn):
        return self.fighters.copy()

    def get_per_fight_stats(self, conn):
        return self.per_fight.copy()

    def get_avg_fighter_stats(self, conn):
        return self.averages.copy()

    # engine
    @contextlib.contextmanager
    def begin(self):
        self.pending = dict(self.stored)
        self.committed = self.rolled_back = False
        self.statements = []
        try:
            yield self
        except BaseException:
            self.rolled_back = True
            raise
        self.stored, self.committed = self.pending, True

    # connection
    def execute(self, statement, params=None):
        self.statements.append((str(statement), params))
        if statement is assign_styles.SELECT_CURRENT:
            return FakeResult([{"id": i, "fighterClass": c, "legKickLevel": s}
                               for i, (c, s) in self.pending.items()])
        if statement is assign_styles.UPDATE_STYLES:
            rows = list(zip(params["ids"], params["styles"], params["levels"],
                            params["old_styles"], params["old_levels"]))
            matched = [r for r in rows if self.pending.get(r[0]) == (r[3], r[4])]
            matched = matched[:len(matched) - self.missed_rows]
            self.pending.update({r[0]: (r[1], r[2]) for r in matched})
            return FakeResult(rowcount=len(matched))
        return FakeResult()

    @property
    def updates(self):
        return [params for sql, params in self.statements if "UPDATE" in sql]


def make_database() -> FakeDatabase:
    stats, _ = make_fighters()
    ids = [f"f{i}" for i in range(STYLED)]
    averages = stats.assign(fighterId=ids)
    averages = pd.concat([averages, averages.head(1).assign(fighterId=FEW_FIGHTS)], ignore_index=True)

    all_ids = [*ids, FEW_FIGHTS, NO_STATS]
    fighters = pd.DataFrame({"id": all_ids, "ufcStatsId": [f"ufc-{i}" for i in all_ids]})
    fights = [f"ufc-{i}" for i in ids for _ in range(5)] + [f"ufc-{FEW_FIGHTS}"] * 2
    return FakeDatabase(fighters.sample(frac=1, random_state=3), pd.DataFrame({"ufcStatsId": fights}), averages)


def make_model() -> dict:
    X = clusters.build_features(make_fighters()[0])
    pipeline = clusters.fit_pipeline(X)
    labels = pipeline.predict(X)
    names = clusters.name_clusters(X, labels)
    style = pd.Series(labels, index=X.index).map(names)
    return {
        "pipeline": pipeline,
        "cluster_names": names,
        "leg_kick_cutoffs": clusters.leg_kick_cutoffs(X["leg_share"], style),
        "features": list(X.columns),
    }


MODEL = None


def setUpModule():
    global MODEL
    MODEL = make_model()


class AssignTestCase(unittest.TestCase):
    def setUp(self):
        self.db = make_database()
        self.model = dict(MODEL)
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.backups = Path(folder.name)
        patcher = mock.patch.object(assign_styles, "BACKUP_DIR", self.backups)
        patcher.start()
        self.addCleanup(patcher.stop)

    def run_script(self, **options) -> str:
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            assign_styles.run(self.db, self.model, **options)
        return out.getvalue()

    def backup_files(self) -> list[Path]:
        return sorted(self.backups.glob("*.csv"))

    def assert_stops(self, message: str, **options) -> None:
        before = dict(self.db.stored)
        with self.assertRaisesRegex(assign_styles.StopError, message):
            self.run_script(apply=True, **options)
        self.assertEqual(self.db.stored, before)
        self.assertFalse(self.db.committed)

    def assert_stops_before_updating(self, message: str, **options) -> None:
        self.assert_stops(message, **options)
        self.assertEqual(self.db.updates, [])
        self.assertEqual(self.backup_files(), [])


class DryRunTest(AssignTestCase):
    def test_is_the_default_and_writes_nothing(self):
        before = dict(self.db.stored)
        out = self.run_script()
        self.assertEqual(self.db.updates, [])
        self.assertEqual(self.db.stored, before)
        self.assertEqual(self.backup_files(), [])
        self.assertIn("nothing was written", out)

    def test_transaction_is_read_only_from_the_first_statement(self):
        self.run_script()
        self.assertEqual(self.db.statements[0][0], "SET TRANSACTION READ ONLY")

    def test_prints_the_counts(self):
        self.db.stored["f0"] = ("Unknown", "Not rated")
        out = self.run_script()
        self.assertRegex(out, rf"Fighters: +{FIGHTERS}\n")
        self.assertRegex(out, rf"With a style: +{STYLED}\n")
        self.assertRegex(out, r"Already hold a value: +1\n")
        self.assertRegex(out, rf"Rows to change: +{FIGHTERS}\n")
        self.assertRegex(out, r"Unknown +0 +0 +0 +2 +2\n")
        for style in clusters.SIGNATURES:
            self.assertRegex(out, rf"{style} .* 30\n")


class ApplyTest(AssignTestCase):
    def test_every_fighter_gets_the_style_the_model_predicts(self):
        self.run_script(apply=True)
        stats = clusters.build_stats(self.db.fighters, self.db.per_fight, self.db.averages).set_index("fighterId")
        X = clusters.build_features(stats[clusters.has_enough_data(stats)])
        expected = pd.Series(self.model["pipeline"].predict(X), index=X.index).map(self.model["cluster_names"])
        levels = clusters.leg_kick_level(X["leg_share"], expected, self.model["leg_kick_cutoffs"])

        self.assertEqual(len(expected), STYLED)
        self.assertEqual({i: self.db.stored[i] for i in X.index},
                         {i: (expected[i], levels[i]) for i in X.index})
        self.assertTrue(self.db.committed)

    def test_fighters_without_enough_data_or_stats_are_unknown(self):
        self.run_script(apply=True)
        self.assertEqual(self.db.stored[FEW_FIGHTS], ("Unknown", "Not rated"))
        self.assertEqual(self.db.stored[NO_STATS], ("Unknown", "Not rated"))

    def test_second_run_changes_nothing(self):
        self.run_script(apply=True)
        self.assertRegex(self.run_script(), r"Rows to change: +0\n")
        self.assertIn("Nothing to update", self.run_script(apply=True))
        self.assertEqual(self.db.updates, [])
        self.assertEqual(len(self.backup_files()), 1)

    def test_unchanged_rows_are_skipped(self):
        self.run_script(apply=True)
        self.db.stored["f0"] = (None, None)
        self.db.stored[NO_STATS] = ("Unknown", None)
        self.run_script(apply=True)
        self.assertCountEqual(self.db.updates[0]["ids"], ["f0", NO_STATS])

    def test_one_update_with_bound_parameters(self):
        self.run_script(apply=True)
        self.assertEqual(len(self.db.updates), 1)
        sql = next(sql for sql, _ in self.db.statements if "UPDATE" in sql)
        self.assertIn(":ids", sql)
        self.assertNotIn("f0", sql)

    def test_backup_holds_the_old_values_of_changed_rows(self):
        self.run_script(apply=True)
        style, level = self.db.stored["f1"]
        self.db.stored["f0"] = ("Old class", "Old sub")
        self.run_script(apply=True)
        backup = pd.read_csv(self.backup_files()[-1])
        self.assertEqual(backup.values.tolist(), [["f0", "ufc-f0", "Old class", "Old sub"]])
        self.assertEqual(list(backup.columns), ["id", "ufcStatsId", "fighterClass", "legKickLevel"])
        self.assertEqual(self.db.stored["f1"], (style, level))

    def test_backup_is_saved_before_the_update(self):
        with mock.patch.object(assign_styles, "save_backup", side_effect=OSError("disk full")):
            with self.assertRaises(OSError):
                self.run_script(apply=True)
        self.assertEqual(self.db.updates, [])
        self.assertTrue(self.db.rolled_back)

    def test_rolls_back_if_the_row_count_is_wrong(self):
        self.db.missed_rows = 1
        self.assert_stops(f"Expected to update {FIGHTERS} rows but matched {FIGHTERS - 1}")
        self.assertEqual(len(self.db.updates), 1)
        self.assertTrue(self.db.rolled_back)

    def test_never_fits_anything(self):
        fail = AssertionError("fit was called")
        with contextlib.ExitStack() as stack:
            for cls in (Pipeline, KMeans, SimpleImputer, StandardScaler):
                for method in ("fit", "fit_transform", "fit_predict"):
                    if hasattr(cls, method):
                        stack.enter_context(mock.patch.object(cls, method, side_effect=fail))
            stack.enter_context(mock.patch.object(clusters, "fit_pipeline", side_effect=fail))
            self.run_script(apply=True)
        self.assertTrue(self.db.committed)


class StopTest(AssignTestCase):
    def test_empty_fighter_list(self):
        self.db.fighters = self.db.fighters.head(0)
        self.assert_stops_before_updating("fighter list is empty")

    def test_missing_or_duplicate_ids(self):
        for table, column in (("fighters", "id"), ("fighters", "ufcStatsId"), ("averages", "fighterId")):
            for problem in ("missing", "duplicate"):
                with self.subTest(table=table, column=column, problem=problem):
                    self.db = make_database()
                    frame = getattr(self.db, table)
                    row, other = frame.index[:2]
                    frame.loc[row, column] = None if problem == "missing" else frame.loc[other, column]
                    self.assert_stops_before_updating(f"{column} has {problem} IDs")

    def test_unexpected_style_name(self):
        names = dict(self.model["cluster_names"])
        names[0] = "Boxer"
        self.model["cluster_names"] = names
        self.assert_stops_before_updating("Unexpected style names")

    def test_cluster_without_a_name(self):
        names = dict(self.model["cluster_names"])
        names[99] = names.pop(0)
        self.model["cluster_names"] = names
        self.assert_stops_before_updating("cluster that has no name")

    def test_different_features(self):
        features = self.model["features"]
        for label, saved in {"missing": features[:-1], "reordered": features[::-1]}.items():
            with self.subTest(label):
                self.model["features"] = saved
                self.assert_stops_before_updating("features differ")

    def test_no_fighter_has_enough_data(self):
        self.db.per_fight = self.db.per_fight.head(0)
        self.assert_stops_before_updating("No fighter has enough data")

    def test_fighter_added_while_reading(self):
        self.db.stored["new"] = (None, None)
        self.assert_stops_before_updating("changed while it was being read")


class LargeChangeTest(AssignTestCase):
    def setUp(self):
        super().setUp()
        self.run_script(apply=True)
        for path in self.backup_files():
            path.unlink()

    def restyle(self, count: int) -> None:
        for i in range(count):
            style, level = self.db.stored[f"f{i}"]
            other = "Grappler" if style != "Grappler" else "Power striker"
            self.db.stored[f"f{i}"] = (other, level)

    def test_exactly_20_percent_is_allowed(self):
        self.restyle(36)
        self.run_script(apply=True)
        self.assertEqual(len(self.db.updates[0]["ids"]), 36)

    def test_over_20_percent_stops(self):
        self.restyle(37)
        self.assert_stops_before_updating("Over 20%")

    def test_a_dry_run_stops_too_after_printing_the_counts(self):
        self.restyle(37)
        out = io.StringIO()
        with contextlib.redirect_stdout(out), self.assertRaisesRegex(assign_styles.StopError, "Over 20%"):
            assign_styles.run(self.db, self.model)
        self.assertRegex(out.getvalue(), r"Rows to change: +37\n")

    def test_allow_large_change_skips_this_check(self):
        self.restyle(37)
        self.run_script(apply=True, allow_large_change=True)
        self.assertEqual(len(self.db.updates[0]["ids"]), 37)

    def test_allow_large_change_skips_only_this_check(self):
        self.restyle(37)
        self.db.missed_rows = 1
        self.assert_stops("Expected to update", allow_large_change=True)
        self.db.fighters = self.db.fighters.head(0)
        self.assert_stops("fighter list is empty", allow_large_change=True)

    def test_unknown_and_empty_values_do_not_count(self):
        for i in range(100):
            self.db.stored[f"f{i}"] = (None, None) if i % 2 else ("Unknown", "Not rated")
        self.run_script(apply=True)
        self.assertEqual(len(self.db.updates[0]["ids"]), 100)


class LoadModelTest(unittest.TestCase):
    def test_version_warning_stops(self):
        def load(path):
            warnings.warn(InconsistentVersionWarning(
                estimator_name="KMeans", current_sklearn_version="2", original_sklearn_version="1"))

        with mock.patch.object(joblib, "load", load):
            with self.assertRaisesRegex(assign_styles.StopError, "different scikit-learn version"):
                assign_styles.load_model(Path("model.joblib"))

    def test_promoted_model_loads_and_has_the_expected_styles(self):
        model = assign_styles.load_model(assign_styles.ARTIFACT_PATH)
        self.assertEqual(set(model["cluster_names"].values()), set(clusters.SIGNATURES))


class MainTest(unittest.TestCase):
    def run_main(self, argv, **run_options):
        err = io.StringIO()
        fake_data = types.ModuleType("data")
        with mock.patch.dict(sys.modules, {"data": fake_data}), \
                mock.patch.object(sys, "path", list(sys.path)), \
                mock.patch.object(assign_styles, "load_model", return_value={}), \
                mock.patch.object(assign_styles, "run", **run_options) as run, \
                contextlib.redirect_stderr(err):
            code = assign_styles.main(argv)
        return code, run, err.getvalue()

    def test_flags_are_off_by_default(self):
        code, run, _ = self.run_main([])
        self.assertEqual(code, 0)
        self.assertEqual(run.call_args.kwargs, {"apply": False, "allow_large_change": False})

    def test_flags_are_passed_on(self):
        _, run, _ = self.run_main(["--apply", "--allow-large-change"])
        self.assertEqual(run.call_args.kwargs, {"apply": True, "allow_large_change": True})

    def test_a_stop_exits_with_an_error(self):
        code, _, err = self.run_main([], side_effect=assign_styles.StopError("reason"))
        self.assertEqual(code, 1)
        self.assertIn("reason", err)

    def test_database_errors_do_not_show_connection_details(self):
        error = OperationalError("SELECT 1", {}, Exception("connection to db.example.com failed"))
        code, _, err = self.run_main([], side_effect=error)
        self.assertEqual(code, 1)
        self.assertIn("OperationalError", err)
        self.assertNotIn("db.example.com", err)

    def test_importing_does_not_import_data(self):
        code = "import sys, assign_styles; sys.exit('data' in sys.modules)"
        result = subprocess.run([sys.executable, "-c", code], cwd=Path(__file__).parent, capture_output=True)
        self.assertEqual(result.returncode, 0, result.stderr)


if __name__ == "__main__":
    unittest.main()
