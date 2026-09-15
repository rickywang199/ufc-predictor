import os
from pathlib import Path
from dotenv import load_dotenv
import pandas as pd
import sqlalchemy

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT /".env")

ENGINE = sqlalchemy.create_engine(os.environ["DIRECT_URL"], pool_pre_ping=True)



def get_fighter(conn, ufc_stats_id = None) -> pd.DataFrame:
    sql = ('''
            SELECT "ufcStatsId", "fighterFirstName", "fighterLastName",
                    "fighterHeight", "fighterArmReach", "fighterStance", "fighterDOB"
            FROM "Fighter"
            ''')
    params = {}
    if ufc_stats_id is not None:
        sql += 'WHERE "ufcStatsId" = ANY(:ufcStatsId)'
        params["ufcStatsId"] = list(ufc_stats_id)

    return pd.read_sql(sqlalchemy.text(sql), conn, params, parse_dates=["fighterDOB"])

    
