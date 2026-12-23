"""Checks clusters.ipynb against the real cached data, covering PLAN.md steps 2, 7 and 8, and that
the notebook, clusters.py and the saved files all agree.

Run from the repo root:
    model/.venv/bin/python -m unittest discover -s model/unsupervised -p "test_*.py" -v

The notebook's own cells are run, not copied, so these tests follow any edit to it. model/cache/ is
only read. Without the cached tables (in CI, say) everything here is skipped.
"""
import contextlib
import io
import json
import os
import re
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import joblib
import numpy as np
import pandas as pd
import plotly.graph_objects as go
from scipy.spatial import cKDTree
from scipy.stats.contingency import association
from sklearn.base import clone
from sklearn.metrics import adjusted_rand_score

import clusters

# For you to fill in: name -> the style you'd expect, e.g. "First Last": "Grappler".
KNOWN_FIGHTERS: dict[str, str] = {}

HERE = Path(__file__).resolve().parent
CACHE = HERE.parent / "cache"
TABLES = ["fighters", "per_fight_stats", "avg_fighter_stats", "fight_results"]

RERUN = "The saved files are out of date: rerun `python model/unsupervised/clusters.py`."


def setUpModule():
    missing = [name for name in TABLES if not (CACHE / f"{name}.parquet").exists()]
    if missing:
        raise unittest.SkipTest(f"model/cache/ has no {', '.join(missing)}: run model/data.py first")


@contextlib.contextmanager
def notebook_environment():
    """Run from the notebook's folder, with no plot windows and no parquet writes."""
    previous = os.getcwd()
    no_writes = AssertionError("the notebook tried to write a parquet file")
    os.chdir(HERE)
    try:
        with (mock.patch.dict(os.environ, MPLBACKEND="Agg"),
              mock.patch.object(go.Figure, "show"),
              mock.patch.object(pd.DataFrame, "to_parquet", side_effect=no_writes)):
            yield
    finally:
        os.chdir(previous)


def run_cell(source: str, namespace: dict, name: str = "cell") -> str:
    """Run one cell and return what it printed."""
    printed = io.StringIO()
    with contextlib.redirect_stdout(printed):
        exec(compile(source, f"clusters.ipynb {name}", "exec"), namespace)
    return printed.getvalue()


def snapshot(namespace: dict) -> dict:
    """The namespace with its tables and arrays copied, so later cells can't change them."""
    return {k: v.copy() if isinstance(v, (pd.DataFrame, pd.Series, np.ndarray)) else v
            for k, v in namespace.items()}


class Notebook:
    """The notebook run once, top to bottom, with a copy of its variables kept around key cells."""

    def __init__(self):
        cells = json.loads((HERE / "clusters.ipynb").read_text())["cells"]
        sources = ["".join(c["source"]) for c in cells if c["cell_type"] == "code"]
        self.variables = {"__name__": "__main__"}

        with notebook_environment():
            for i, source in enumerate(sources):
                before = snapshot(self.variables)
                printed = run_cell(source, self.variables, f"code cell {i}")
                # Find the cells by the variable they introduce, so moving cells around is fine.
                new = self.variables.keys() - before.keys()
                if "stats" in new:
                    self.filter_source, self.filter_printed = source, printed
                    self.after_filter = snapshot(self.variables)
                if "pca" in new:
                    self.plot_printed, self.before_plot = printed, before

    def __getitem__(self, name):
        return self.variables[name]


class NotebookTestCase(unittest.TestCase):
    _notebook = None

    @classmethod
    def setUpClass(cls):
        if NotebookTestCase._notebook is None:  # shared by every class below
            NotebookTestCase._notebook = Notebook()
        cls.nb = NotebookTestCase._notebook
        cls.result = cls.nb["result"]


class FilterTest(NotebookTestCase):
    """Step 2."""

    def setUp(self):
        self.loaded = pd.read_parquet(CACHE / "avg_fighter_stats.parquet")

    def test_loaded_averages_are_unchanged_by_the_filter_cell(self):
        pd.testing.assert_frame_equal(self.nb.after_filter["avg_fighter_stat_data"], self.loaded)

    def test_filter_cell_can_run_twice(self):
        variables = snapshot(self.nb.after_filter)
        with notebook_environment():
            printed = run_cell(self.nb.filter_source, variables)
        self.assertEqual(printed, self.nb.filter_printed)
        pd.testing.assert_frame_equal(variables["stats"], self.nb.after_filter["stats"])
        pd.testing.assert_frame_equal(variables["avg_fighter_stat_data"], self.loaded)

    def test_printed_removed_number_is_before_minus_after(self):
        printed = re.search(r"removed[^:\n]*:\s*(\d+)", self.nb.filter_printed)
        self.assertIsNotNone(printed, "the filter cell no longer prints how many were removed")
        self.assertEqual(int(printed[1]), len(self.loaded) - len(self.nb.after_filter["stats"]))


class PlotTest(NotebookTestCase):
    """Step 7."""

    # Hover label -> the column it should show.
    HOVER_STATS = {
        "Sig. strikes": "avgSigStr",
        "Takedowns": "avgTd",
        "Sub attempts": "avgSubAtt",
        "Knockdowns": "avgKd",
    }

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        nb, cls.traces = cls.nb, cls.nb["fig"].data

        # Work out who is at each point from its position alone, by projecting every fighter again.
        X = nb["X_model"]
        positions = nb["pca"].transform(nb["pipeline"][:-1].transform(X))
        cls.tree, cls.ids = cKDTree(positions), nb["stats"].loc[X.index, "ufcStatsId"].to_numpy()
        cls.fighter_at = [cls.identify(trace) for trace in cls.traces]

        fighters = pd.read_parquet(CACHE / "fighters.parquet")
        names = fighters[["fighterFirstName", "fighterLastName"]].fillna("").agg(" ".join, axis=1).str.strip()
        averages = pd.read_parquet(CACHE / "avg_fighter_stats.parquet")
        averages["ufcStatsId"] = averages["fighterId"].map(fighters.set_index("id")["ufcStatsId"])
        cls.expected = averages.set_index("ufcStatsId")[list(cls.HOVER_STATS.values())].assign(
            name=names.set_axis(fighters["ufcStatsId"]),
            leg_kick_level=cls.result.set_index("ufcStatsId")["leg_kick_level"],
        )

    @classmethod
    def identify(cls, trace):
        distance, nearest = cls.tree.query(np.column_stack([trace.x, trace.y]))
        if distance.max() > 1e-6:
            raise AssertionError(f"{trace.name}: a point is not at any fighter's position")
        return cls.ids[nearest]

    def assert_hover_shows(self, before: str, column: str):
        """The hover value printed straight after `before` is the fighter's own `column`."""
        for trace, ids in zip(self.traces, self.fighter_at):
            with self.subTest(trace.name):
                slot = re.search(re.escape(before) + r"\s*%\{customdata\[(\d+)\]", trace.hovertemplate)
                self.assertIsNotNone(slot, f"no {before!r} in the hover text")
                shown = [row[int(slot[1])] for row in trace.customdata]
                self.assertEqual(shown, self.expected.loc[ids, column].tolist())

    def test_every_fighter_is_plotted_once(self):
        self.assertCountEqual(np.concatenate(self.fighter_at), self.result["ufcStatsId"])

    def test_hover_name_belongs_to_the_fighter_at_that_point(self):
        self.assert_hover_shows("<b>", "name")

    def test_hover_stats_belong_to_the_fighter_at_that_point(self):
        for label, column in self.HOVER_STATS.items():
            with self.subTest(label):
                self.assert_hover_shows(label, column)

    def test_hover_leg_kick_level_belongs_to_the_fighter_at_that_point(self):
        self.assert_hover_shows("Leg kick level:", "leg_kick_level")

    def test_each_style_has_its_own_colour_and_marker(self):
        self.assertEqual(len(self.traces), 6)
        self.assertEqual(len({t.marker.color for t in self.traces}), 6)
        self.assertEqual(len({t.marker.symbol for t in self.traces}), 6)

    def test_legend_and_hover_name_the_style_of_the_points(self):
        styles = self.result.set_index("ufcStatsId")["style"]
        for trace, ids in zip(self.traces, self.fighter_at):
            with self.subTest(trace.name):
                style, = styles[ids].unique()  # one style per legend entry
                self.assertEqual(trace.name, f"{style} ({len(ids)})")
                self.assertIn(f"<br>{style}<br>", trace.hovertemplate)

    def test_pca_loadings_cover_all_11_features(self):
        loadings = self.nb["pca"].components_
        self.assertEqual(loadings.shape, (2, 11))

        features = list(self.nb["pipeline"].feature_names_in_)
        printed = {row[0]: row[1:] for row in map(str.split, self.nb.plot_printed.splitlines()) if len(row) == 3}
        self.assertCountEqual(printed, features)
        for feature, expected in zip(features, loadings.T):
            with self.subTest(feature):
                np.testing.assert_allclose([float(v) for v in printed[feature]], expected, atol=0.0051)

    def test_plotting_does_not_change_the_clusters(self):
        np.testing.assert_array_equal(self.nb["labels"], self.nb.before_plot["labels"])
        pd.testing.assert_series_equal(self.result["cluster"], self.nb.before_plot["result"]["cluster"])


class ResultTest(NotebookTestCase):
    """Step 8."""

    def test_style_sizes_match_the_plan(self):
        table = re.findall(r"^\|\s*\**([A-Z][a-z ]+?)\**\s*\|\s*\**([\d,]+)\**\s*\|$",
                           (HERE / "PLAN.md").read_text(), re.MULTILINE)
        planned = {style: int(count.replace(",", "")) for style, count in table}
        actual = self.result["style"].value_counts().to_dict() | {"Total": len(self.result)}
        self.assertEqual(actual, planned, "\nIf model/cache/ was refreshed, the clusters may be fine and the "
                                          "table at the top of PLAN.md may just need updating.")

    def test_other_seeds_give_nearly_the_same_groups(self):
        X, pipeline = self.nb["X_model"], self.nb["pipeline"]
        kmeans = pipeline.steps[-1][0]
        self.assertEqual(pipeline[-1].random_state, 42)
        for seed in (0, 1, 7):
            with self.subTest(seed=seed):
                refit = clone(pipeline).set_params(**{f"{kmeans}__random_state": seed}).fit_predict(X)
                self.assertGreaterEqual(adjusted_rand_score(self.nb["labels"], refit), 0.85)

    def test_styles_are_not_just_weight_classes(self):
        fights = pd.read_parquet(CACHE / "fight_results.parquet")
        bouts = pd.concat([
            fights[[column, "fightWeightClass"]].set_axis(["ufcStatsId", "weight"], axis=1)
            for column in ("ufcStatsId1", "ufcStatsId2")
        ])
        most_common = bouts.groupby("ufcStatsId")["weight"].agg(lambda w: w.mode().iloc[0])  # ties: A-Z
        weight = self.result["ufcStatsId"].map(most_common)
        self.assertFalse(weight.isna().any())

        cramers_v = association(pd.crosstab(self.result["style"], weight), method="cramer")
        self.assertLess(cramers_v, 0.25, "the clusters may be measuring size rather than style")

    @unittest.skipUnless(KNOWN_FIGHTERS, "KNOWN_FIGHTERS is empty: add fighters you know well")
    def test_known_fighters_land_where_expected(self):
        for name, expected in KNOWN_FIGHTERS.items():
            with self.subTest(name):
                found = self.result.loc[self.result["name"] == name, "style"].tolist()
                self.assertEqual(len(found), 1, f"{len(found)} clustered fighters are called {name}")
                self.assertEqual(found[0], expected)


class AgreementTest(NotebookTestCase):
    """The notebook, clusters.py and the files clusters.py saved."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        # Run the real main() on the real tables, sending what it saves to a temporary folder.
        with tempfile.TemporaryDirectory() as tmp:
            paths = {"STYLES_PATH": Path(tmp) / "styles.parquet", "MODEL_PATH": Path(tmp) / "styles.joblib"}
            with mock.patch.multiple(clusters, **paths), contextlib.redirect_stdout(io.StringIO()):
                clusters.main()
            cls.fresh = pd.read_parquet(paths["STYLES_PATH"]).set_index("ufcStatsId").sort_index()
            cls.fresh_model = joblib.load(paths["MODEL_PATH"])

    def saved(self, path: Path) -> Path:
        if not path.exists():
            self.skipTest(f"{path.name} has not been saved yet: run clusters.py")
        return path

    def test_notebook_and_script_give_the_same_labels(self):
        notebook = self.result.set_index("ufcStatsId")[["style", "leg_kick_level"]].sort_index()
        script = self.fresh[self.fresh["style"] != "Unknown"]
        self.assertCountEqual(notebook.index, script.index)
        differ = notebook.compare(script, result_names=("notebook", "clusters.py"))
        self.assertTrue(differ.empty, f"{len(differ)} fighters differ, for example:\n{differ.head()}")

    def test_saved_parquet_matches_a_fresh_run(self):
        saved = pd.read_parquet(self.saved(clusters.STYLES_PATH)).set_index("ufcStatsId")
        # assertTrue, because a full diff of 2,778 fighters would bury the message.
        self.assertTrue(saved.sort_index().equals(self.fresh), RERUN)

    def test_saved_model_matches_a_fresh_run(self):
        saved, fresh = joblib.load(self.saved(clusters.MODEL_PATH)), self.fresh_model
        self.assertEqual(saved["features"], fresh["features"], RERUN)
        np.testing.assert_allclose(saved["leg_kick_cutoffs"], fresh["leg_kick_cutoffs"], err_msg=RERUN)

        def centres(model):
            """Each style's centre in raw units, which depends on every step of the pipeline."""
            raw = model["pipeline"][1].inverse_transform(model["pipeline"][-1].cluster_centers_)
            return pd.DataFrame(raw).rename(index=model["cluster_names"]).sort_index()

        self.assertEqual(list(centres(saved).index), list(centres(fresh).index), RERUN)
        np.testing.assert_allclose(centres(saved), centres(fresh), atol=1e-9, err_msg=RERUN)

        X = self.nb["X_model"][fresh["features"]]
        for step in (0, 1):  # the imputer's medians and the scaler's means and spreads
            np.testing.assert_allclose(saved["pipeline"][:step + 1].transform(X),
                                       fresh["pipeline"][:step + 1].transform(X), err_msg=RERUN)


if __name__ == "__main__":
    unittest.main()
