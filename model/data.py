import os
from pathlib import Path
from dotenv import load_dotenv
import pandas as pd
import sqlalchemy

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")

ENGINE = sqlalchemy.create_engine(os.environ["DIRECT_URL"], pool_pre_ping=True)

CACHE = Path(__file__).resolve().parent / "cache"


def load_raw(refresh: bool = False) -> dict[str, pd.DataFrame]:
    """Pull all three tables, caching them as parquet under model/cache/.

    Pass refresh=True after a scraper run to rebuild the cache.
    """
    CACHE.mkdir(exist_ok=True)

    getters = {
        "fighters": get_fighters,
        "fight_results": get_fight_results,
        "per_fight_stats": get_per_fight_stats,
    "avg_fighter_stats": get_avg_fighter_stats,
    }
    paths = {name: CACHE / f"{name}.parquet" for name in getters}

    if not refresh and all(p.exists() for p in paths.values()):
        return {name: pd.read_parquet(p) for name, p in paths.items()}

    with ENGINE.connect() as conn:
        raw = {name: fn(conn) for name, fn in getters.items()}

    for name, df in raw.items():
        df.to_parquet(paths[name], index=False)

    return raw


def get_fighters(conn, ufc_stats_ids=None, include_current_elo=False) -> pd.DataFrame:
    """Fighter bio. Current Elo is serve-time only - it leaks in training."""
    cols = ''' "id", "ufcStatsId", "fighterFirstName", "fighterLastName",
              "fighterHeight", "fighterArmReach", "fighterStance", "fighterDOB"'''
    if include_current_elo:
        cols += ', "totalElo", "strikingElo", "grapplingElo"'

    sql = f'SELECT {cols}\nFROM "Fighter"\n'
    params = {}
    if ufc_stats_ids is not None:
        sql += 'WHERE "ufcStatsId" = ANY(:ids)'
        params["ids"] = list(ufc_stats_ids)

    return pd.read_sql(sqlalchemy.text(sql), conn, params=params,
                       parse_dates=["fighterDOB"])


def get_fight_results(conn, ufc_stats_ids=None) -> pd.DataFrame:
    sql = '''
            SELECT "ufcFightId", "ufcStatsId1", "ufcStatsId2", "fightDate", "fighterStatus1", "fighterStatus2",
                    "fighter1PreElo", "fighter1PreGrapplingElo", "fighter1PreStrikingElo", "fighter2PreElo",
                    "fighter2PreGrapplingElo", "fighter2PreStrikingElo", "roundsLasted", "roundsScheduled", "fightDetails",
                    "fightWeightClass", "methodOfVictory", "eventLocation"
            FROM "FightResults"
            '''
    params = {}
    if ufc_stats_ids is not None:
        sql += 'WHERE "ufcStatsId1" = ANY(:ids) OR "ufcStatsId2" = ANY(:ids)'
        params["ids"] = list(ufc_stats_ids)

    return pd.read_sql(sqlalchemy.text(sql), conn, params=params,
                       parse_dates=["fightDate"])


def get_per_fight_stats(conn, ufc_stats_ids=None) -> pd.DataFrame:
    sql = '''
            SELECT p."ufcStatsId", p."ufcFightId",s."kd", s."sigStr", s."sigStrPct", s."totalStr",
                    s."headStr", s."bodyStr", s."legStr", s."distanceStr", s."clinchStr", s."groundStr",
                    s."sigStrAbsorbedPct", s."sigStrAbs", s."headAbs", s."bodyAbs", s."legAbs", s."kdReceived",
                    g."td", g."tdPct", g."subAtt", g."reversals", g."controlTimeSec", g."tdAbsorbed", g."tdDefPct", g."subAttReceived",
                    g."reversalsGiven", g."timeControlled"
            FROM "PerFightStats" p
            JOIN "PerStrikingStats"  s ON s."id" = p."perStrikingStatsId"
            JOIN "PerGrapplingStats" g ON g."id" = p."perGrapplingStatsId"
            '''
    params = {}
    if ufc_stats_ids is not None:
        sql += 'WHERE p."ufcStatsId" = ANY(:ids)'
        params["ids"] = list(ufc_stats_ids)

    return pd.read_sql(sqlalchemy.text(sql), conn, params=params)

def get_avg_fighter_stats(conn, ufc_stats_ids=None) -> pd.DataFrame:
    sql = '''
            SELECT a."fighterId", s."avgKd", s."avgSigStr", s."avgSigStrPct", s."avgTotalStr", s."avgHeadStr", s."avgBodyStr", s."avgLegStr", s."avgDistanceStr", s."avgClinchStr", s."avgGroundStr",
                   s."avgSigStrAbsorbedPct", s."avgSigStrAbs", s."avgHeadAbs", s."avgBodyAbs", s."avgLegAbs", s."avgKdReceived",
                   g."avgTd", g."avgTdPct", g."avgSubAtt", g."avgReversals", g."avgControlTimeSec", g."avgTdAbsorbed", g."avgTdDefPct", g."avgSubAttReceived",
                   g."avgReversalsGiven", g."avgTimeControlled"
            FROM "AvgFighterStats" a
            JOIN "AvgStrikingStats"  s ON s."id" = a."avgStrikingStatsId"
            JOIN "AvgGrapplingStats" g ON g."id" = a."avgGrapplingStatsId"
            '''
    params = {}
    if ufc_stats_ids is not None:
        sql += 'WHERE a."fighterId" = ANY(:ids)'
        params["ids"] = list(ufc_stats_ids)

    return pd.read_sql(sqlalchemy.text(sql), conn, params=params)


def main(refresh=False):
    raw = load_raw(refresh=refresh)

    fighters = raw["fighters"]
    fights = raw["fight_results"]
    per_fight_stats = raw["per_fight_stats"]
    avg_fighter_stats = raw["avg_fighter_stats"]

    for name, df in raw.items():
        print(f"{name:16} {df.shape}")

    print()
    print("stats rows per fight :", len(per_fight_stats) / len(fights))
    print("avg fighter stats rows per fighter :", len(avg_fighter_stats) / len(fighters))
    print("null pre-Elo         :", fights["fighter1PreElo"].isna().mean())
    print("null DOB             :", fighters["fighterDOB"].isna().mean())
    print("null reach           :", fighters["fighterArmReach"].isna().mean())
    print("date range           :", fights["fightDate"].min(), "->", fights["fightDate"].max())
    print()
    print(fights["fighterStatus1"].value_counts())
    appearances = pd.concat([fights["ufcStatsId1"], fights["ufcStatsId2"]]).value_counts()
    fighters["n_fights"] = fighters["ufcStatsId"].map(appearances).fillna(0)
    print(f"%Fighters with zero fights: {(fighters['n_fights'] == 0).mean()}")

if __name__ == "__main__":
    main(refresh=True)