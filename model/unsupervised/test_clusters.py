"""Unit tests for clusters.py, covering PLAN.md steps 1-6 and 9.

Run from the repo root:
    model/.venv/bin/python -m unittest discover -s model/unsupervised -p "test_*.py" -v

Everything runs on made-up fighters in temporary folders. Nothing reads or writes model/cache/.
"""
import contextlib
import io
import runpy
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import joblib
import numpy as np
import pandas as pd
from pandas.testing import assert_frame_equal, assert_series_equal
from sklearn.cluster import KMeans
from sklearn.impute import SimpleImputer
from sklearn.metrics import adjusted_rand_score
from sklearn.preprocessing import StandardScaler

import clusters

PLAN_FEATURES = [
    "avgSigStr", "avgSigStrPct", "body_share", "leg_share", "clinch_share", "ground_share",
    "avgKd", "avgTd", "avgTdPct", "avgControlTimeSec", "avgSubAtt",
]
SHARE_SOURCES = {
    "body_share": "avgBodyStr",
    "leg_share": "avgLegStr",
    "clinch_share": "avgClinchStr",
    "ground_share": "avgGroundStr",
}

# The typical fighter of each made-up style, in PLAN_FEATURES order. Each one leads on its signature.
STYLE_PROFILES = {
    #                    sig   pct   body  leg   clinch ground kd    td   tdPct ctrl  sub
    "Power striker":    [30.0, 0.50, 0.15, 0.12, 0.08,  0.15,  1.20, 0.5, 0.40, 60,   0.1],
    "Volume striker":   [90.0, 0.48, 0.20, 0.14, 0.08,  0.05,  0.20, 0.6, 0.35, 70,   0.1],
    "Clinch fighter":   [35.0, 0.55, 0.22, 0.11, 0.45,  0.10,  0.15, 1.0, 0.38, 150,  0.2],
    "Outside striker":  [32.0, 0.36, 0.14, 0.38, 0.05,  0.04,  0.15, 0.3, 0.25, 30,   0.1],
    "Grappler":         [18.0, 0.52, 0.10, 0.08, 0.10,  0.40,  0.15, 1.5, 0.35, 180,  1.8],
    "Control wrestler": [28.0, 0.50, 0.12, 0.09, 0.12,  0.25,  0.15, 4.5, 0.50, 420,  0.3],
}
PER_STYLE = 30


def make_fighters(seed: int = 7) -> tuple[pd.DataFrame, pd.Series]:
    """180 fighters' career averages in shuffled order, and the style each was made from."""
    rng = np.random.default_rng(seed)
    centres = np.repeat(np.array(list(STYLE_PROFILES.values())), PER_STYLE, axis=0)
    values = pd.DataFrame(centres * rng.normal(1, 0.06, centres.shape), columns=PLAN_FEATURES)

    stats = values.drop(columns=list(SHARE_SOURCES))
    for share, source in SHARE_SOURCES.items():
        stats[source] = values[share] * values["avgSigStr"]
    # Some fighters never attempted a takedown, so have no accuracy.
    stats.loc[rng.choice(len(stats), 10, replace=False), "avgTdPct"] = np.nan

    truth = pd.Series(np.repeat(list(STYLE_PROFILES), PER_STYLE), name="style")
    order = rng.permutation(len(stats))
    return stats.iloc[order], truth.iloc[order]


def write_tables(folder: Path, stats: pd.DataFrame, fights: dict[str, int], ufc_ids: dict[str, str]) -> None:
    """Write the three cached tables. stats needs a fighterId column; each table is in its own order."""
    fighters = pd.DataFrame({"id": list(ufc_ids), "ufcStatsId": list(ufc_ids.values())})
    per_fight = pd.DataFrame({"ufcStatsId": [ufc_ids[f] for f, n in fights.items() for _ in range(n)]})
    fighters.sample(frac=1, random_state=1).to_parquet(folder / "fighters.parquet", index=False)
    per_fight.sample(frac=1, random_state=2).to_parquet(folder / "per_fight_stats.parquet", index=False)
    stats.to_parquet(folder / "avg_fighter_stats.parquet", index=False)


class TempCacheTestCase(unittest.TestCase):
    """Points clusters.py at a fresh temporary folder for each test."""

    def setUp(self):
        self.cache = use_temp_cache(self.addCleanup)


def use_temp_cache(add_cleanup) -> Path:
    tmp = tempfile.TemporaryDirectory()
    add_cleanup(tmp.cleanup)
    folder = Path(tmp.name)
    # The output paths are set at import, so patching CACHE alone would overwrite the real files.
    patcher = mock.patch.multiple(
        clusters,
        CACHE=folder,
        STYLES_PATH=folder / "fighter_styles.parquet",
        MODEL_PATH=folder / "fighter_styles.joblib",
    )
    patcher.start()
    add_cleanup(patcher.stop)
    return folder


def run_main() -> None:
    with contextlib.redirect_stdout(io.StringIO()):
        clusters.main()


class LoadStatsTest(TempCacheTestCase):
    def setUp(self):
        super().setUp()
        stats = pd.DataFrame({"fighterId": ["c", "a", "d", "b"], "avgSigStr": [3.0, 1.0, 4.0, 2.0]})
        write_tables(
            self.cache, stats,
            fights={"a": 1, "b": 5, "c": 3, "d": 0},
            ufc_ids={"a": "ufc-a", "b": "ufc-b", "c": "ufc-c", "d": "ufc-d"},
        )
        self.loaded = clusters.load_stats().set_index("fighterId")

    def test_ids_map_correctly_when_tables_are_in_different_orders(self):
        self.assertEqual(
            self.loaded["ufcStatsId"].to_dict(),
            {"a": "ufc-a", "b": "ufc-b", "c": "ufc-c", "d": "ufc-d"},
        )
        self.assertEqual(self.loaded["avgSigStr"].to_dict(), {"a": 1.0, "b": 2.0, "c": 3.0, "d": 4.0})

    def test_n_times_is_the_per_fight_row_count(self):
        self.assertEqual(self.loaded["n_times"].drop("d").to_dict(), {"a": 1, "b": 5, "c": 3})

    def test_n_times_is_nan_with_no_fights(self):
        self.assertTrue(np.isnan(self.loaded.loc["d", "n_times"]))


class HasEnoughDataTest(unittest.TestCase):
    def check(self, avg_sig_str, n_times, expected):
        stats = pd.DataFrame({"avgSigStr": [avg_sig_str], "n_times": [n_times]})
        self.assertEqual(clusters.has_enough_data(stats).tolist(), [expected])

    def test_three_fights_is_kept(self):
        self.check(50.0, 3, True)

    def test_two_fights_is_dropped(self):
        self.check(50.0, 2, False)

    def test_nan_fights_is_dropped(self):
        self.check(50.0, np.nan, False)

    def test_thirty_total_strikes_is_kept(self):
        self.check(10.0, 3, True)

    def test_twenty_nine_total_strikes_is_dropped(self):
        self.check(7.25, 4, False)

    def test_thirty_strikes_survives_the_averages_rounding(self):
        self.check(3.333, 9, True)  # 29.997: really 30 strikes over 9 fights


class BuildFeaturesTest(unittest.TestCase):
    def setUp(self):
        self.stats = make_fighters()[0].assign(ufcStatsId="x", avgHeadStr=1.0)

    def test_exactly_the_plans_11_features(self):
        self.assertCountEqual(clusters.build_features(self.stats).columns, PLAN_FEATURES)

    def test_index_is_kept(self):
        self.assertFalse(self.stats.index.is_monotonic_increasing)
        pd.testing.assert_index_equal(clusters.build_features(self.stats).index, self.stats.index)

    def test_input_is_not_mutated(self):
        before = self.stats.copy(deep=True)
        clusters.build_features(self.stats)
        assert_frame_equal(self.stats, before)

    def test_each_share_is_its_source_over_sig_strikes(self):
        X = clusters.build_features(self.stats)
        for share, source in SHARE_SOURCES.items():
            with self.subTest(share):
                expected = self.stats[source] / self.stats["avgSigStr"]
                assert_series_equal(X[share], expected, check_names=False)

    def test_other_features_are_copied_unchanged(self):
        X = clusters.build_features(self.stats)
        raw = [f for f in PLAN_FEATURES if f not in SHARE_SOURCES]
        assert_frame_equal(X[raw], self.stats[raw])

    def test_dividing_by_zero_strikes_gives_nan(self):
        for label, landed in {"0/0": 0.0, "x/0": 2.0}.items():
            stats = self.stats.head(1).assign(avgSigStr=0.0, **{s: landed for s in SHARE_SOURCES.values()})
            X = clusters.build_features(stats)
            for share in SHARE_SOURCES:
                with self.subTest(label, share=share):
                    self.assertTrue(np.isnan(X[share].iloc[0]))


class FitPipelineTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        stats, cls.truth = make_fighters()
        cls.X = clusters.build_features(stats)
        cls.pipeline = clusters.fit_pipeline(cls.X)

    def test_steps_and_settings(self):
        imputer, scaler, kmeans = (step for _, step in self.pipeline.steps)
        self.assertIsInstance(imputer, SimpleImputer)
        self.assertEqual(imputer.strategy, "median")
        self.assertIsInstance(scaler, StandardScaler)
        self.assertIsInstance(kmeans, KMeans)
        self.assertEqual((kmeans.n_clusters, kmeans.n_init, kmeans.random_state), (6, 200, 42))

    def test_missing_takedown_accuracy_is_filled_with_the_median(self):
        missing = self.X["avgTdPct"].isna()
        median, mean = self.X["avgTdPct"].median(), self.X["avgTdPct"].mean()
        self.assertTrue(missing.any())
        self.assertGreater(abs(median - mean), 1e-3)  # otherwise this couldn't tell them apart

        filled = pd.DataFrame(self.pipeline[0].transform(self.X), index=self.X.index, columns=self.X.columns)
        np.testing.assert_allclose(filled.loc[missing, "avgTdPct"], median)
        assert_frame_equal(filled[~missing], self.X[~missing])

    def test_scaled_data_has_mean_0_and_std_1(self):
        scaled = self.pipeline[:-1].transform(self.X)
        np.testing.assert_allclose(scaled.mean(axis=0), 0, atol=1e-9)
        np.testing.assert_allclose(scaled.std(axis=0), 1)

    def test_kmeans_is_fitted_on_all_11_features(self):
        self.assertEqual(self.pipeline[-1].cluster_centers_.shape, (6, 11))
        self.assertCountEqual(self.pipeline.feature_names_in_, PLAN_FEATURES)

    def test_recovers_the_synthetic_styles(self):
        self.assertGreater(adjusted_rand_score(self.truth, self.pipeline.predict(self.X)), 0.95)

    def test_two_fits_give_identical_labels(self):
        again = clusters.fit_pipeline(self.X)
        np.testing.assert_array_equal(again.predict(self.X), self.pipeline.predict(self.X))


class NameClustersTest(unittest.TestCase):
    """Hand-made clusters: three fighters each, where cluster i leads on the i-th signature."""

    SIGNATURES = [
        ("Power striker", "avgKd"),
        ("Volume striker", "avgSigStr"),
        ("Clinch fighter", "clinch_share"),
        ("Outside striker", "leg_share"),
        ("Grappler", "avgSubAtt"),
        ("Control wrestler", "avgTd"),
    ]

    def setUp(self):
        self.labels = np.repeat(np.arange(6), 3)
        self.X = pd.DataFrame(0.1, index=np.arange(18)[::-1], columns=PLAN_FEATURES)
        for cluster, (_, feature) in enumerate(self.SIGNATURES):
            self.X.loc[self.labels == cluster, feature] = [0.8, 0.9, 1.0]

    def test_each_style_goes_to_the_cluster_leading_its_signature_feature(self):
        names = clusters.name_clusters(self.X, self.labels)
        self.assertEqual(names, {i: style for i, (style, _) in enumerate(self.SIGNATURES)})

    def test_names_follow_the_fighters_when_clusters_are_renumbered(self):
        def styles(labels):
            return pd.Series(labels).map(clusters.name_clusters(self.X, labels)).tolist()

        renumbered = np.array([3, 5, 0, 4, 1, 2])[self.labels]
        self.assertEqual(styles(renumbered), styles(self.labels))

    def test_uses_medians_not_means(self):
        # One wild fighter gives the volume strikers the highest mean avgKd, but not the highest median.
        volume = self.labels == 1
        self.X.loc[volume, "avgKd"] = [0.1, 0.1, 50.0]
        self.assertEqual(self.X.groupby(self.labels)["avgKd"].mean().idxmax(), 1)

        names = clusters.name_clusters(self.X, self.labels)
        self.assertEqual((names[0], names[1]), ("Power striker", "Volume striker"))

    def test_one_cluster_matching_two_names_raises(self):
        self.X.loc[self.labels == 0, "avgTd"] = 5.0  # the power strikers now lead on takedowns too
        with self.assertRaises(ValueError):
            clusters.name_clusters(self.X, self.labels)


class LegKickCutoffsTest(unittest.TestCase):
    def setUp(self):
        self.style = pd.Series(
            ["Power striker", "Volume striker", "Outside striker"] * 2 + ["Power striker"]
            + ["Clinch fighter", "Grappler", "Control wrestler"]
        )
        self.leg_share = pd.Series([0.0, 0.3, 0.6, 0.1, 0.4, 0.5, 0.2] + [0.9, 0.8, 0.7])

    def test_cutoffs_are_thirds_of_the_stand_up_styles(self):
        # The seven stand-up shares are 0.0 to 0.6 in steps of 0.1.
        np.testing.assert_allclose(clusters.leg_kick_cutoffs(self.leg_share, self.style), (0.2, 0.4))

    def test_other_styles_have_no_effect(self):
        before = clusters.leg_kick_cutoffs(self.leg_share, self.style)
        self.leg_share[7:] = [0.0, 0.01, 0.25]
        self.assertEqual(clusters.leg_kick_cutoffs(self.leg_share, self.style), before)


class LegKickLevelTest(unittest.TestCase):
    CUTOFFS = (0.2, 0.4)

    def level(self, share, style="Power striker"):
        return clusters.leg_kick_level(pd.Series([share]), pd.Series([style]), self.CUTOFFS).iloc[0]

    def test_levels_either_side_of_the_cutoffs(self):
        self.assertEqual([self.level(s) for s in (0.0, 0.3, 0.9)], ["Low", "Medium", "High"])

    def test_a_value_on_a_cutoff_gets_the_lower_level(self):
        self.assertEqual(self.level(0.2), "Low")
        self.assertEqual(self.level(0.4), "Medium")

    def test_every_stand_up_style_is_rated(self):
        for style in ("Power striker", "Volume striker", "Outside striker"):
            with self.subTest(style):
                self.assertEqual(self.level(0.9, style), "High")

    def test_other_styles_are_not_rated(self):
        for style in ("Clinch fighter", "Grappler", "Control wrestler"):
            for share in (0.0, 0.3, 0.9):
                with self.subTest(style, share=share):
                    self.assertEqual(self.level(share, style), "Not rated")


def make_tables() -> tuple[pd.DataFrame, dict[str, int], dict[str, str], pd.Series]:
    """The 180 fighters plus four without enough data, as (stats, fights, ufc_ids, true style)."""
    stats, truth = make_fighters()
    ids = [f"f{i}" for i in stats.index]
    truth = truth.set_axis([f"ufc-{f}" for f in ids])
    fights = {f: 3 + i % 8 for i, f in enumerate(ids)}

    thin = stats.head(4).copy()
    thin.loc[thin.index[2], "avgSigStr"] = 7.25  # 29 strikes over 4 fights
    thin.loc[thin.index[3], ["avgSigStr", *SHARE_SOURCES.values()]] = 0.0
    thin_fights = {"two-fights": 2, "no-fights": 0, "29-strikes": 4, "no-strikes": 5}

    stats = pd.concat([thin.assign(fighterId=list(thin_fights)), stats.assign(fighterId=ids)])
    fights |= thin_fights
    return stats, fights, {f: f"ufc-{f}" for f in fights}, truth


class MainTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cache = use_temp_cache(cls.addClassCleanup)
        cls.stats, cls.fights, cls.ufc_ids, cls.truth = make_tables()
        write_tables(cls.cache, cls.stats, cls.fights, cls.ufc_ids)
        run_main()
        cls.saved = pd.read_parquet(cls.cache / "fighter_styles.parquet")
        cls.by_id = cls.saved.set_index("ufcStatsId")
        cls.bundle = joblib.load(cls.cache / "fighter_styles.joblib")

    def test_parquet_columns(self):
        self.assertEqual(list(self.saved.columns), ["ufcStatsId", "style", "leg_kick_level"])

    def test_one_row_per_input_fighter_with_no_gaps(self):
        self.assertCountEqual(self.saved["ufcStatsId"], self.ufc_ids.values())
        self.assertTrue(self.saved["ufcStatsId"].is_unique)
        self.assertFalse(self.saved.isna().any().any())

    def test_fighters_get_the_style_they_were_made_from(self):
        match = self.by_id.loc[self.truth.index, "style"] == self.truth
        self.assertGreater(match.mean(), 0.95)

    def test_only_stand_up_fighters_get_a_level(self):
        rated = self.by_id["leg_kick_level"] != "Not rated"
        stand_up = self.by_id["style"].isin(["Power striker", "Volume striker", "Outside striker"])
        assert_series_equal(rated, stand_up, check_names=False)
        self.assertEqual(set(self.by_id.loc[rated, "leg_kick_level"]), {"Low", "Medium", "High"})

    def test_fighters_without_enough_data_are_unknown(self):
        for fighter in ("two-fights", "no-fights", "29-strikes", "no-strikes"):
            with self.subTest(fighter):
                self.assertEqual(self.by_id.loc[f"ufc-{fighter}"].tolist(), ["Unknown", "Not rated"])
        self.assertEqual((self.by_id["style"] == "Unknown").sum(), 4)

    def test_joblib_contents(self):
        self.assertEqual(set(self.bundle), {"pipeline", "cluster_names", "leg_kick_cutoffs", "features"})
        self.assertCountEqual(self.bundle["features"], PLAN_FEATURES)
        self.assertCountEqual(self.bundle["cluster_names"].values(), STYLE_PROFILES)

    def test_reloaded_model_reproduces_every_saved_style_and_level(self):
        stats = clusters.load_stats().set_index("ufcStatsId")
        X = clusters.build_features(stats[clusters.has_enough_data(stats)])[self.bundle["features"]]
        style = pd.Series(self.bundle["pipeline"].predict(X), index=X.index).map(self.bundle["cluster_names"])
        level = clusters.leg_kick_level(X["leg_share"], style, self.bundle["leg_kick_cutoffs"])

        rebuilt = pd.DataFrame({"style": style, "leg_kick_level": level}).reindex(self.by_id.index)
        rebuilt = rebuilt.fillna({"style": "Unknown", "leg_kick_level": "Not rated"})
        self.assertEqual(rebuilt.to_dict(), self.by_id.to_dict())


class MainBadIdsTest(TempCacheTestCase):
    def assert_rejected(self, ufc_ids_change):
        stats, fights, ufc_ids, _ = make_tables()
        write_tables(self.cache, stats, fights, ufc_ids | ufc_ids_change)
        with self.assertRaisesRegex(ValueError, "ufcStatsId"):
            run_main()
        self.assertFalse((self.cache / "fighter_styles.parquet").exists())
        self.assertFalse((self.cache / "fighter_styles.joblib").exists())

    def test_missing_id_raises_and_writes_nothing(self):
        self.assert_rejected({"f0": None})

    def test_duplicate_id_raises_and_writes_nothing(self):
        self.assert_rejected({"f0": "ufc-f1"})


class ImportTest(unittest.TestCase):
    def test_importing_fits_nothing_and_writes_nothing(self):
        # Import a copy whose cache is a temporary folder holding valid tables, so that a stray
        # main() call would really run, and would show up here instead of in model/cache/.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "cache").mkdir()
            (root / "unsupervised").mkdir()
            script = shutil.copy(clusters.__file__, root / "unsupervised" / "clusters.py")
            write_tables(root / "cache", *make_tables()[:3])
            before = {p: p.stat().st_mtime_ns for p in root.rglob("*")}

            with mock.patch.object(KMeans, "fit") as fit:
                module = runpy.run_path(script, run_name="clusters_copy")

            self.assertEqual(module["CACHE"], root.resolve() / "cache")
            fit.assert_not_called()
            self.assertEqual({p: p.stat().st_mtime_ns for p in root.rglob("*")}, before)


if __name__ == "__main__":
    unittest.main()
