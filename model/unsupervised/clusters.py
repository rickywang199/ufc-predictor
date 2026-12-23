"""Group fighters into styles and save the result. See PLAN.md for the reasoning.

Run:  python model/unsupervised/clusters.py

Reads the tables cached by model/data.py and writes to model/cache/:
    fighter_styles.parquet  ufcStatsId, style, leg_kick_level for every fighter
    fighter_styles.joblib   the fitted pipeline with the names and cut-offs that go with it

For exploring and displaying styles only. Do not feed these into the win/loss classifier: career
averages include fights that happened after the one being predicted.
"""
from pathlib import Path

import joblib
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline, make_pipeline
from sklearn.preprocessing import StandardScaler

CACHE = Path(__file__).resolve().parents[1] / "cache"
STYLES_PATH = CACHE / "fighter_styles.parquet"
MODEL_PATH = CACHE / "fighter_styles.joblib"

MIN_FIGHTS = 3
MIN_TOTAL_SIG_STR = 30

# Each style is the cluster with the highest median of its signature feature, so the names survive
# KMeans renumbering clusters on a refit.
SIGNATURES = {
    "Power striker": "avgKd",
    "Volume striker": "avgSigStr",
    "Clinch fighter": "clinch_share",
    "Outside striker": "leg_share",
    "Grappler": "avgSubAtt",
    "Control wrestler": "avgTd",
}
STAND_UP = ["Power striker", "Volume striker", "Outside striker"]


def build_stats(fighters: pd.DataFrame, per_fight: pd.DataFrame, averages: pd.DataFrame) -> pd.DataFrame:
    """Career averages for every fighter, with their ufcStatsId and fight count."""
    stats = averages.copy()
    stats["ufcStatsId"] = stats["fighterId"].map(fighters.set_index("id")["ufcStatsId"])
    stats["n_times"] = stats["ufcStatsId"].map(per_fight.groupby("ufcStatsId").size())
    return stats


def load_stats() -> pd.DataFrame:
    """build_stats() on the tables cached by model/data.py."""
    return build_stats(
        fighters=pd.read_parquet(CACHE / "fighters.parquet"),
        per_fight=pd.read_parquet(CACHE / "per_fight_stats.parquet"),
        averages=pd.read_parquet(CACHE / "avg_fighter_stats.parquet"),
    )


def has_enough_data(stats: pd.DataFrame) -> pd.Series:
    """Shares mean little when a fighter has landed only a handful of strikes."""
    # avgSigStr is per fight; round() undoes its 3-decimal rounding.
    total_sig_str = (stats["avgSigStr"] * stats["n_times"]).round()
    return (stats["n_times"] >= MIN_FIGHTS) & (total_sig_str >= MIN_TOTAL_SIG_STR)


def build_features(stats: pd.DataFrame) -> pd.DataFrame:
    """Offence-only style features in raw units, with the same index as stats."""
    sig_str = stats["avgSigStr"]
    return pd.DataFrame({
        "avgSigStr": sig_str,                               # volume
        "avgSigStrPct": stats["avgSigStrPct"],              # accuracy
        "body_share": stats["avgBodyStr"] / sig_str,        # target
        "leg_share": stats["avgLegStr"] / sig_str,
        "clinch_share": stats["avgClinchStr"] / sig_str,    # position
        "ground_share": stats["avgGroundStr"] / sig_str,
        "avgKd": stats["avgKd"],                            # power
        "avgTd": stats["avgTd"],                            # wrestling
        "avgTdPct": stats["avgTdPct"],
        "avgControlTimeSec": stats["avgControlTimeSec"],
        "avgSubAtt": stats["avgSubAtt"],                    # submissions
    }).replace([float("inf"), float("-inf")], float("nan"))


def fit_pipeline(X: pd.DataFrame) -> Pipeline:
    return make_pipeline(
        SimpleImputer(strategy="median"),  # only avgTdPct has NaNs (fighters who never shot)
        StandardScaler(),                  # stops avgControlTimeSec dominating the distances
        KMeans(n_clusters=len(SIGNATURES), n_init=200, random_state=42),  # 20 restarts was unstable
    ).fit(X)


def name_clusters(X: pd.DataFrame, labels) -> dict[int, str]:
    medians = X.groupby(labels).median()
    names = {int(medians[feature].idxmax()): style for style, feature in SIGNATURES.items()}
    if len(names) != len(medians):
        raise ValueError("One cluster matched two names: review the profiles in clusters.ipynb")
    return names


def leg_kick_cutoffs(leg_share: pd.Series, style: pd.Series) -> tuple[float, float]:
    """Thirds of leg_share within the stand-up styles, so levels are relative to them."""
    low, high = leg_share[style.isin(STAND_UP)].quantile([1 / 3, 2 / 3])
    return float(low), float(high)


def leg_kick_level(leg_share: pd.Series, style: pd.Series, cutoffs: tuple[float, float]) -> pd.Series:
    """High / Medium / Low leg striking. Head and body kicks aren't captured in the stats."""
    levels = pd.cut(leg_share, [float("-inf"), *cutoffs, float("inf")], labels=["Low", "Medium", "High"])
    return levels.astype(str).where(style.isin(STAND_UP), "Not rated")


def main() -> None:
    stats = load_stats()
    keep = has_enough_data(stats)
    X = build_features(stats[keep])

    pipeline = fit_pipeline(X)
    labels = pipeline.predict(X)
    names = name_clusters(X, labels)
    style = pd.Series(labels, index=X.index).map(names)
    cutoffs = leg_kick_cutoffs(X["leg_share"], style)

    # Fighters without enough data are kept in the file, marked Unknown.
    styles = stats[["ufcStatsId"]].assign(
        style=style.reindex(stats.index).fillna("Unknown"),
        leg_kick_level=leg_kick_level(X["leg_share"], style, cutoffs).reindex(stats.index).fillna("Not rated"),
    )
    if styles["ufcStatsId"].isna().any() or styles["ufcStatsId"].duplicated().any():
        raise ValueError("Every fighter needs exactly one ufcStatsId")

    # The names only make sense with the exact model they came from, so save them together.
    joblib.dump({
        "pipeline": pipeline,
        "cluster_names": names,
        "leg_kick_cutoffs": cutoffs,
        "features": list(X.columns),
    }, MODEL_PATH)
    styles.to_parquet(STYLES_PATH, index=False)

    print(styles["style"].value_counts().to_string())
    print(f"\nSaved {len(styles)} fighters to {STYLES_PATH.name} and the model to {MODEL_PATH.name}")


if __name__ == "__main__":
    main()
