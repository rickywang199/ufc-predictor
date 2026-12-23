"""Give every fighter a style with the saved clustering model and store it in the database.

Run from the repo root:
    npm run styles                # dry run: prints what would change, writes nothing
    npm run styles -- --apply     # backs up the old values, then updates the changed rows

Writes style to Fighter.fighterClass and leg_kick_level to Fighter.legKickLevel.

This only predicts. Refitting can regroup fighters, so it stays a manual step: run clusters.py,
review the result, then copy model/cache/fighter_styles.joblib to model/artifacts/ by hand.
"""
import argparse
import sys
import warnings
from datetime import datetime
from pathlib import Path

import joblib
import pandas as pd
from sklearn.exceptions import InconsistentVersionWarning
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

import clusters

MODEL_DIR = Path(__file__).resolve().parents[1]
ARTIFACT_PATH = MODEL_DIR / "artifacts" / "fighter_styles.joblib"
BACKUP_DIR = MODEL_DIR / "cache"

UNKNOWN = "Unknown"
NOT_RATED = "Not rated"
LEVELS = ["Low", "Medium", "High", NOT_RATED]
MAX_CHANGED_SHARE = 0.20

SELECT_CURRENT = text('SELECT "id", "fighterClass", "legKickLevel" FROM "Fighter"')

# One statement, so its row count covers every fighter. Matching on the old values means a row
# edited since it was read isn't overwritten: the count comes up short and everything rolls back.
UPDATE_STYLES = text('''
    UPDATE "Fighter" AS f
    SET "fighterClass" = v.style, "legKickLevel" = v.level
    FROM unnest(
        CAST(:ids AS text[]), CAST(:styles AS text[]), CAST(:levels AS text[]),
        CAST(:old_styles AS text[]), CAST(:old_levels AS text[])
    ) AS v(id, style, level, old_style, old_level)
    WHERE f."id" = v.id
      AND f."fighterClass" IS NOT DISTINCT FROM v.old_style
      AND f."legKickLevel" IS NOT DISTINCT FROM v.old_level
''')


class StopError(Exception):
    """Something looks wrong, so nothing is written."""


def load_model(path: Path) -> dict:
    with warnings.catch_warnings():
        warnings.simplefilter("error", InconsistentVersionWarning)
        try:
            return joblib.load(path)
        except InconsistentVersionWarning as warning:
            raise StopError(f"The model was saved with a different scikit-learn version: {warning}") from warning


def check_ids(ids: pd.Series, label: str) -> None:
    if ids.isna().any() or (ids == "").any():
        raise StopError(f"{label} has missing IDs")
    if ids.duplicated().any():
        raise StopError(f"{label} has duplicate IDs")


def assign_styles(fighters: pd.DataFrame, per_fight: pd.DataFrame, averages: pd.DataFrame, model: dict) -> pd.DataFrame:
    """id, ufcStatsId, style and level for every fighter, including those with no stats."""
    if fighters.empty:
        raise StopError("The fighter list is empty")
    check_ids(fighters["id"], "Fighter.id")
    check_ids(fighters["ufcStatsId"], "Fighter.ufcStatsId")
    check_ids(averages["fighterId"], "AvgFighterStats.fighterId")

    names = model["cluster_names"]
    if set(names.values()) != set(clusters.SIGNATURES):
        raise StopError(f"Unexpected style names in the saved model: {sorted(names.values())}")

    stats = clusters.build_stats(fighters, per_fight, averages).set_index("fighterId")
    X = clusters.build_features(stats[clusters.has_enough_data(stats)])
    if list(X.columns) != list(model["features"]):
        raise StopError("The features differ from the ones the model was trained on")
    if X.empty:
        raise StopError("No fighter has enough data for a style")

    style = pd.Series(model["pipeline"].predict(X), index=X.index).map(names)
    if style.isna().any():
        raise StopError("The model predicted a cluster that has no name")
    level = clusters.leg_kick_level(X["leg_share"], style, model["leg_kick_cutoffs"])
    if not level.isin(LEVELS).all():
        raise StopError(f"Unexpected leg kick levels: {sorted(set(level) - set(LEVELS))}")

    return fighters[["id", "ufcStatsId"]].assign(
        style=fighters["id"].map(style).fillna(UNKNOWN),
        level=fighters["id"].map(level).fillna(NOT_RATED),
    )


def add_current(assigned: pd.DataFrame, current: pd.DataFrame) -> pd.DataFrame:
    """Put the values now in the database next to the new ones, and flag the rows that differ."""
    if set(current["id"]) != set(assigned["id"]):
        raise StopError("The fighter list changed while it was being read. Run this again")
    current = current.rename(columns={"fighterClass": "old_style", "legKickLevel": "old_level"})
    plan = assigned.merge(current, on="id", validate="one_to_one")
    plan["changed"] = (plan["style"] != plan["old_style"]) | (plan["level"] != plan["old_level"])
    return plan


def print_summary(plan: pd.DataFrame) -> None:
    order = [*clusters.SIGNATURES, UNKNOWN]
    counts = pd.crosstab(plan["style"], plan["level"]).reindex(index=order, columns=LEVELS, fill_value=0)
    counts["Total"] = counts.sum(axis=1)
    print(counts.rename_axis(index=None, columns=None).to_string())

    has_value = plan["old_style"].notna() | plan["old_level"].notna()
    print(f"\nFighters:             {len(plan)}")
    print(f"With a style:         {(plan['style'] != UNKNOWN).sum()}")
    print(f"Already hold a value: {has_value.sum()}")
    print(f"Rows to change:       {plan['changed'].sum()}")


def check_change_size(plan: pd.DataFrame, allow_large_change: bool) -> None:
    styled = plan["old_style"].notna() & (plan["old_style"] != UNKNOWN)
    if not styled.any():
        return
    changed, total = int(plan.loc[styled, "changed"].sum()), int(styled.sum())
    print(f"Existing styles that change: {changed} of {total} ({changed / total:.1%})")
    if changed / total > MAX_CHANGED_SHARE and not allow_large_change:
        raise StopError(
            f"Over {MAX_CHANGED_SHARE:.0%} of fighters who already have a style would change. "
            "If that is expected, add --allow-large-change"
        )


def save_backup(changes: pd.DataFrame) -> Path:
    path = BACKUP_DIR / f"fighter_styles_backup_{datetime.now():%Y%m%d_%H%M%S_%f}.csv"
    path.parent.mkdir(exist_ok=True)
    backup = changes[["id", "ufcStatsId", "old_style", "old_level"]]
    backup.columns = ["id", "ufcStatsId", "fighterClass", "legKickLevel"]
    backup.to_csv(path, index=False, mode="x")
    return path


def update_fighters(conn, changes: pd.DataFrame) -> None:
    def values(column: str) -> list:
        return [None if pd.isna(value) else value for value in changes[column]]

    updated = conn.execute(UPDATE_STYLES, {
        "ids": values("id"),
        "styles": values("style"),
        "levels": values("level"),
        "old_styles": values("old_style"),
        "old_levels": values("old_level"),
    }).rowcount
    if updated != len(changes):
        raise StopError(f"Expected to update {len(changes)} rows but matched {updated}. Rolled back")


def run(data, model: dict, apply: bool = False, allow_large_change: bool = False) -> None:
    """data is the model/data.py module: its ENGINE and get_* functions."""
    # begin() commits if the block finishes and rolls back if anything in it raises.
    with data.ENGINE.begin() as conn:
        if not apply:
            conn.execute(text("SET TRANSACTION READ ONLY"))  # the database itself refuses writes

        assigned = assign_styles(
            fighters=data.get_fighters(conn),
            per_fight=data.get_per_fight_stats(conn),
            averages=data.get_avg_fighter_stats(conn),
            model=model,
        )
        current = pd.DataFrame(conn.execute(SELECT_CURRENT).mappings().all(),
                               columns=["id", "fighterClass", "legKickLevel"])
        plan = add_current(assigned, current)
        print_summary(plan)
        check_change_size(plan, allow_large_change)

        changes = plan[plan["changed"]]
        if apply and not changes.empty:
            print(f"\nOld values saved to {save_backup(changes)}")
            update_fighters(conn, changes)

    if not apply:
        print("\nDry run: nothing was written. Add --apply to update the database.")
    elif changes.empty:
        print("\nNothing to update.")
    else:
        print(f"Updated {len(changes)} fighters.")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Store each fighter's style in the database.")
    parser.add_argument("--apply", action="store_true", help="write the changes (default: dry run)")
    parser.add_argument("--allow-large-change", action="store_true",
                        help=f"skip the check that stops if over {MAX_CHANGED_SHARE:.0%} of existing styles change")
    args = parser.parse_args(argv)

    try:
        model = load_model(ARTIFACT_PATH)
        # Imported here because it connects using environment variables at import.
        sys.path.insert(0, str(MODEL_DIR))
        import data

        run(data, model, apply=args.apply, allow_large_change=args.allow_large_change)
    except StopError as error:
        print(f"\nStopped, nothing written: {error}", file=sys.stderr)
        return 1
    except SQLAlchemyError as error:
        # The message can include connection details, so only show what kind of error it was.
        cause = type(getattr(error, "orig", None) or error).__name__
        print(f"\nDatabase error: {type(error).__name__} ({cause}). Do a dry run to see what is stored now.",
              file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
