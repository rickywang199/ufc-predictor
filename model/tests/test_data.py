"""Tests for the model/data.py cache. No database needed.

Run from the repo root: model/.venv/bin/python -m unittest discover -s model/tests
"""
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import pandas as pd

# data.py builds its engine on import: give it a dummy URL and keep it away from .env.
with mock.patch.dict(os.environ, {"DIRECT_URL": "postgresql://u:p@localhost:1/none"}), \
        mock.patch("dotenv.load_dotenv"):
    from model import data

TABLES = ["fighters", "fight_results", "per_fight_stats", "avg_fighter_stats"]


class LoadRawTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.cache = Path(tmp.name) / "cache"
        self.db_value = "first"

        patches = [mock.patch.object(data, "CACHE", self.cache),
                   mock.patch.object(data, "ENGINE", mock.MagicMock())]
        for name in TABLES:
            patches.append(mock.patch.object(
                data, f"get_{name}",
                lambda conn, name=name: pd.DataFrame({"table": [name], "value": [self.db_value]})))
        for p in patches:
            p.start()
            self.addCleanup(p.stop)

    def values(self, raw):
        return {name: df["value"].iloc[0] for name, df in raw.items()}

    def test_first_load_returns_and_caches_each_table_under_its_own_name(self):
        raw = data.load_raw()
        self.assertEqual({n: df["table"].iloc[0] for n, df in raw.items()}, {n: n for n in TABLES})
        self.assertEqual({p.stem for p in self.cache.glob("*.parquet")}, set(TABLES))

    def test_second_load_uses_the_cache(self):
        data.load_raw()
        self.db_value = "second"
        self.assertEqual(self.values(data.load_raw()), dict.fromkeys(TABLES, "first"))

    def test_refresh_replaces_the_cache(self):
        data.load_raw()
        self.db_value = "second"
        data.load_raw(refresh=True)
        self.assertEqual(self.values(data.load_raw()), dict.fromkeys(TABLES, "second"))

    def test_one_missing_file_reloads_every_table_so_they_stay_in_step(self):
        data.load_raw()
        self.db_value = "second"
        (self.cache / "fighters.parquet").unlink()
        self.assertEqual(self.values(data.load_raw()), dict.fromkeys(TABLES, "second"))


class FightersQueryTest(unittest.TestCase):
    def sql(self, **kwargs):
        with mock.patch.object(data.pd, "read_sql") as read_sql:
            data.get_fighters(None, **kwargs)
        return str(read_sql.call_args.args[0])

    def test_current_elo_is_left_out_by_default_because_it_leaks_results(self):
        self.assertNotIn("Elo", self.sql())

    def test_current_elo_is_included_on_request(self):
        self.assertIn('"totalElo"', self.sql(include_current_elo=True))


if __name__ == "__main__":
    unittest.main()
